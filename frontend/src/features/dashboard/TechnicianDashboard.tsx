import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WorkOrder, Equipment, EvidenceSource, EvidenceStage, WorkOrderEvidence } from '../../types/domain';
import { workOrdersApi } from '../../lib/api/services';
import { useApiErrorToast } from '../../lib/api/apiErrors';
import { useToast } from '../../app/providers/ToastProvider';
import {
  Wrench,
  PlayCircle,
  CheckCircle2,
  Camera,
  PenTool,
  AlertTriangle,
  Calendar,
  Clock,
  ChevronRight,
  ListTodo,
  CheckSquare,
  Square
} from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { SignaturePad } from '../../components/forms/SignaturePad';
import { CameraEvidenceCapture } from '../maintenance/components/CameraEvidenceCapture';
import { EvidenceGallery } from '../maintenance/components/EvidenceGallery';
import { evidenceCounts, hasStartAndEndPhotos } from '../maintenance/evidenceCounts';
import { useDirty } from '../../lib/ui/useDirty';
import { enumLabel } from '../../lib/utils/formatters';

interface TechnicianDashboardProps {
  workOrders: WorkOrder[];
  equipments: Equipment[];
  currentUserId?: number;
  onRefresh: () => void;
  onNavigate: (path: string) => void;
}

export const TechnicianDashboard: React.FC<TechnicianDashboardProps> = ({
  workOrders,
  equipments,
  currentUserId,
  onRefresh,
  onNavigate,
}) => {
  const { t } = useTranslation();
  const showApiError = useApiErrorToast();
  const { success } = useToast();
  const [activeTab, setActiveTab] = useState<'today' | 'upcoming' | 'overdue' | 'completed'>('today');

  // Execution Modal State
  const [execModalOpen, setExecModalOpen] = useState(false);
  const [selectedWo, setSelectedWo] = useState<WorkOrder | null>(null);
  // Default safety checklist; each text is technician.checklist.<key>.
  const [checklist, setChecklist] = useState<Array<{ id: number; key: string; done: boolean }>>([
    { id: 1, key: 'loto', done: false },
    { id: 2, key: 'inspection', done: false },
    { id: 3, key: 'consumables', done: false },
    { id: 4, key: 'test', done: false },
  ]);
  const [evidences, setEvidences] = useState<WorkOrderEvidence[]>([]);
  const [lastRejection, setLastRejection] = useState<string | null>(null);
  const [isUploadingEvidence, setIsUploadingEvidence] = useState(false);
  const [finalState, setFinalState] = useState<'ACTIVE' | 'MAINTENANCE' | 'OUT_OF_SERVICE'>('ACTIVE');
  const [signatureData, setSignatureData] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Only the orders assigned to this technician: camera and signature work on those alone (C-30).
  const myOrders = workOrders.filter(o => currentUserId != null && o.technician_id === currentUserId);

  const todayOrders = myOrders.filter(o => o.status === 'ASSIGNED' || o.status === 'IN_PROGRESS' || o.status === 'OPEN');
  const completedOrders = myOrders.filter(o => o.status === 'COMPLETED');
  const inReviewOrders = myOrders.filter(o => o.status === 'IN_REVIEW');

  const displayedOrders =
    activeTab === 'today' ? todayOrders :
    activeTab === 'completed' ? completedOrders :
    activeTab === 'upcoming' ? myOrders.filter(o => o.status === 'ASSIGNED') :
    myOrders.filter(o => o.priority === 'CRITICAL' || o.priority === 'HIGH');

  // Opens the execution modal with the photos already uploaded (C-15).
  // The order whose execution modal is open: late answers for another one are dropped.
  const openOrderId = useRef<number | null>(null);
  const savedSignature = useRef<string | null>(null);
  const openExecution = (wo: WorkOrder) => {
    openOrderId.current = wo.id;
    setSelectedWo(wo);
    setEvidences([]);
    setExecModalOpen(true);
    setLastRejection(null);
    workOrdersApi
      .getEvidences(wo.id)
      .then((list) => {
        if (openOrderId.current === wo.id) setEvidences(list);
      })
      .catch((err) => {
        if (openOrderId.current === wo.id) showApiError(err);
      });
    // A rejected order shows why it came back (C-27).
    workOrdersApi
      .getReviews(wo.id)
      .then((list) => {
        const last = list[list.length - 1];
        if (openOrderId.current === wo.id && last?.decision === 'REJECTED') setLastRejection(last.reason ?? '');
      })
      .catch(() => undefined);
  };

  const closeExecution = () => {
    openOrderId.current = null;
    setExecModalOpen(false);
  };

  const handleUploadEvidences = async (stage: EvidenceStage, files: Blob[], source: EvidenceSource) => {
    if (!selectedWo) return;
    const orderId = selectedWo.id;
    setIsUploadingEvidence(true);
    try {
      const fresh = await workOrdersApi.uploadEvidences(orderId, stage, files, source);
      if (openOrderId.current === orderId) setEvidences((prev) => [...prev, ...fresh]);
    } catch (err) {
      showApiError(err);
      throw err; // keep the queued photos for a retry
    } finally {
      setIsUploadingEvidence(false);
    }
  };

  const canFinish = hasStartAndEndPhotos(evidences);

  const handleStartOrder = async (wo: WorkOrder) => {
    try {
      await workOrdersApi.update(wo.id, {
        status: 'IN_PROGRESS',
        start_date: new Date().toISOString(),
      });
      onRefresh();
      openExecution({ ...wo, status: 'IN_PROGRESS' });
    } catch (err) {
      showApiError(err);
    }
  };

  const handleToggleChecklist = (id: number) => {
    setChecklist(prev =>
      prev.map(item => (item.id === id ? { ...item, done: !item.done } : item))
    );
  };

  const handleCompleteOrder = async () => {
    if (!selectedWo || !canFinish) return;
    setIsSubmitting(true);
    try {
      // 1. If a signature was drawn, attach it once: a retry after a failed review
      //    request must not store the same signature again.
      const signatureKey = `${selectedWo.id}:${signatureData}`;
      if (signatureData && savedSignature.current !== signatureKey) {
        await workOrdersApi.addSignature(selectedWo.id, {
          type: 'TECHNICIAN',
          signature: signatureData,
        });
        savedSignature.current = signatureKey;
      }
      // 2. Closure notes, then the review request (C-27: only /submit reaches IN_REVIEW;
      //    the closure date is set by the reviewer's approval).
      if (notes.trim()) {
        await workOrdersApi.update(selectedWo.id, { notes: notes.trim() });
      }
      await workOrdersApi.submit(selectedWo.id);
      success(t('review.submitted'));
      setIsSubmitting(false);
      closeExecution();
      onRefresh();
    } catch (err) {
      showApiError(err);
      setIsSubmitting(false);
    }
  };

  // Closing a form with unsaved changes asks first (C-23).
  const execDirty = useDirty({ checklist, finalState, signatureData, notes }, execModalOpen);

  return (
    <div className="space-y-6" data-testid="technician-dashboard">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-blue-700 via-indigo-700 to-slate-800 text-bone p-6 shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/20 text-white text-xs font-semibold uppercase tracking-wider mb-2 border border-white/30">
              <Wrench className="w-3.5 h-3.5" />
              {t('roles.technician')}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{t('technician.title')}</h1>
            <p className="text-blue-100 text-sm mt-1">{t('technician.subtitle')}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => onNavigate('/incidents')}
              className="px-4 py-2 bg-red-500 hover:bg-red-400 rounded-xl text-sm font-semibold shadow-sm transition flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4" />
              {t('common.reportAnomaly')}
            </button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 gap-2">
        <button
          onClick={() => setActiveTab('today')}
          className={`pb-3 px-4 text-sm font-semibold border-b-2 transition flex items-center gap-2 ${
            activeTab === 'today'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-slate-500 dark:text-bone-400 hover:text-slate-700 dark:hover:text-bone-300'
          }`}
        >
          {t('common.today')} ({todayOrders.length})
        </button>
        <button
          onClick={() => setActiveTab('upcoming')}
          className={`pb-3 px-4 text-sm font-semibold border-b-2 transition flex items-center gap-2 ${
            activeTab === 'upcoming'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-slate-500 dark:text-bone-400 hover:text-slate-700 dark:hover:text-bone-300'
          }`}
        >
          {t('common.upcoming')}
        </button>
        <button
          onClick={() => setActiveTab('completed')}
          className={`pb-3 px-4 text-sm font-semibold border-b-2 transition flex items-center gap-2 ${
            activeTab === 'completed'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-slate-500 dark:text-bone-400 hover:text-slate-700 dark:hover:text-bone-300'
          }`}
        >
          {t('common.completed')} ({completedOrders.length})
        </button>
      </div>

      {/* Orders List */}
      <div className="space-y-3" data-testid="technician-orders-list">
        {displayedOrders.length === 0 ? (
          <div className="p-8 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
            <p className="text-slate-500 dark:text-bone-400 text-sm">{t('common.noData')}</p>
          </div>
        ) : (
          displayedOrders.map(wo => {
            const eq = equipments.find(e => e.id === wo.equipment_id);
            const isInProgress = wo.status === 'IN_PROGRESS';

            return (
              <div
                key={wo.id}
                className={`p-5 rounded-2xl border transition shadow-sm bg-white dark:bg-slate-900 ${
                  isInProgress
                    ? 'border-emerald-300 dark:border-emerald-700 ring-1 ring-emerald-400/30'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <div className={`p-3 rounded-xl mt-0.5 ${
                      isInProgress ? 'bg-emerald-100 text-emerald-700 dark:text-emerald-300 dark:bg-emerald-950/50' :
                      wo.priority === 'CRITICAL' ? 'bg-red-100 text-red-700 dark:text-red-300 dark:bg-red-950/50' :
                      'bg-blue-50 text-blue-600 dark:text-blue-300 dark:bg-blue-950/50'
                    }`}>
                      <Wrench className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-base text-slate-900 dark:text-bone">OT #{wo.id}</span>
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          isInProgress ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300' :
                          wo.status === 'COMPLETED' ? 'bg-slate-100 text-slate-800 dark:text-bone-200 dark:bg-slate-800' :
                          'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                        }`}>
                          {enumLabel(wo.status)}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-bone-400 font-medium">
                          {t('technician.priorityLabel', { priority: enumLabel(wo.priority) })}
                        </span>
                      </div>
                      <h3 className="font-semibold text-slate-800 dark:text-bone-200 text-sm mt-1">
                        {eq ? `${eq.code} - ${eq.name}` : t('workOrders.equipmentNumber', { id: wo.equipment_id })}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-bone-400 mt-1">
                        {wo.description || t('dashboard.noDescription')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 self-end md:self-center">
                    {wo.status === 'ASSIGNED' || wo.status === 'OPEN' ? (
                      <button
                        onClick={() => handleStartOrder(wo)}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-sm"
                        data-testid={`start-wo-${wo.id}`}
                      >
                        <PlayCircle className="w-4 h-4" />
                        {t('technician.startOrder')}
                      </button>
                    ) : isInProgress ? (
                      <button
                        onClick={() => openExecution(wo)}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-sm"
                        data-testid={`resume-wo-${wo.id}`}
                      >
                        <ListTodo className="w-4 h-4" />
                        {t('technician.resumeOrder')}
                      </button>
                    ) : (
                      <button
                        onClick={() => onNavigate(`/work-orders?id=${wo.id}`)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {t('common.viewDetails')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Technician Execution Modal */}
      {execModalOpen && selectedWo && (
        <Modal
          isOpen={execModalOpen}
          dirty={execDirty}
          onClose={() => closeExecution()}
          title={t('technician.executionTitle', { id: selectedWo.id })}
          size="lg"
        >
          <div className="space-y-6">
            {/* Step 1: Checklist */}
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-bone flex items-center gap-2 mb-3">
                <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-300" />
                {t('technician.checklistProgress')}
              </h4>
              <div className="space-y-2">
                {checklist.map(item => (
                  <div
                    key={item.id}
                    onClick={() => handleToggleChecklist(item.id)}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer flex items-center gap-3 transition"
                  >
                    {item.done ? (
                      <CheckSquare className="w-5 h-5 text-emerald-600 dark:text-emerald-300 flex-shrink-0" />
                    ) : (
                      <Square className="w-5 h-5 text-slate-400 flex-shrink-0" />
                    )}
                    <span className={`text-xs ${item.done ? 'line-through text-slate-400 font-normal' : 'text-slate-800 dark:text-bone-200 font-medium'}`}>
                      {t(`technician.checklist.${item.key}`)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Step 2: Evidence Attachment */}
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-bone flex items-center gap-2 mb-2">
                <Camera className="w-4 h-4 text-indigo-600 dark:text-indigo-300" />
                {t('technician.addEvidence')}
              </h4>
              <div className="space-y-3">
                <CameraEvidenceCapture
                  counts={evidenceCounts(evidences)}
                  onUpload={handleUploadEvidences}
                  isLoading={isUploadingEvidence}
                />
                <EvidenceGallery evidences={evidences} />
              </div>
            </div>

            {/* Step 3: Final Equipment State & Notes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-bone-300 block mb-1">
                  {t('technician.finalEquipmentState')}
                </label>
                <select
                  value={finalState}
                  onChange={e => setFinalState(e.target.value as 'ACTIVE' | 'MAINTENANCE' | 'OUT_OF_SERVICE')}
                  className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2.5"
                >
                  <option value="ACTIVE">{t('common.status.ACTIVE')}</option>
                  <option value="MAINTENANCE">{t('common.status.MAINTENANCE')}</option>
                  <option value="OUT_OF_SERVICE">{t('common.status.OUT_OF_SERVICE')}</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-bone-300 block mb-1">
                  {t('technician.resolutionNotes')}
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder={t('technician.resolutionPlaceholder')}
                  className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2.5"
                />
              </div>
            </div>

            {/* Step 4: Signature Capture */}
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-bone flex items-center gap-2 mb-2">
                <PenTool className="w-4 h-4 text-blue-600 dark:text-blue-300" />
                {t('technician.technicianSignature')}
              </h4>
              <SignaturePad
                onSave={data => setSignatureData(data)}
                onCancel={() => setSignatureData('')}
              />
            </div>

            {lastRejection !== null && (
              <div
                role="status"
                className="text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-xl p-3"
                data-testid="last-rejection-reason"
              >
                <strong className="block">{t('review.lastRejection')}</strong>
                {lastRejection}
              </div>
            )}
            {/* Modal Actions */}
            {!canFinish && (
              <p
                id="evidence-requirement-hint"
                className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl p-3"
                data-testid="evidence-requirement-hint"
              >
                {t('evidences.requirement')}
              </p>
            )}
            <div className="flex justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <Button variant="outline" onClick={() => closeExecution()}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="primary"
                onClick={handleCompleteOrder}
                isLoading={isSubmitting}
                disabled={!canFinish}
                aria-describedby={canFinish ? undefined : 'evidence-requirement-hint'}
                data-testid="confirm-complete-wo-btn"
              >
                {t('review.submitAction')}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
