import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { workOrdersApi, equipmentApi, usersApi, maintenanceApi } from '../../lib/api/services';
import {
  WorkOrder,
  Equipment,
  User,
  Priority,
  WorkOrderStatus,
  MaintenanceType,
  WorkOrderActivity,
  WorkOrderEvidence,
  WorkOrderReview,
  EvidenceStage,
  WorkOrderSignature,
  SignatureType,
  WorkOrderCreatePayload,
  WorkOrderUpdatePayload,
} from '../../types/domain';
import {
  Filter,
  Download,
  Plus,
  Eye,
  Edit,
  Archive,
  ListTodo,
  Camera,
  PenTool,
  CheckCircle2,
  Circle,
  FileText,
  Trash2,
  Kanban,
  List,
  RefreshCw,
} from 'lucide-react';
import { Spinner, ErrorState } from '../../components/ui/FeedbackStates';
import { firstRejection, isForbidden, useApiErrorToast } from '../../lib/api/apiErrors';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { SignaturePad } from '../../components/forms/SignaturePad';
import { usePermissions } from '../../lib/auth/usePermissions';
import { CameraEvidenceCapture } from './components/CameraEvidenceCapture';
import { EvidenceGallery } from './components/EvidenceGallery';
import { evidenceCounts } from './evidenceCounts';
import { useAuth } from '../../app/providers/AuthProvider';
import { useToast } from '../../app/providers/ToastProvider';
import { ReviewWorkOrderModal } from './components/ReviewWorkOrderModal';
import { ClosureSummary } from './components/ClosureSummary';
import { canCloseByException, canReviewOrder, isAssignedTechnician } from './reviewRules';
import { formatDate, enumLabel } from '../../lib/utils/formatters';
import { useDirty } from '../../lib/ui/useDirty';
import { useRowGuard, useSubmitGuard } from '../../lib/ui/useSubmitGuard';
import { Pagination } from '../../components/ui/Pagination';
import { usePagination } from '../../lib/ui/usePagination';

const priorityColors: Record<string, string> = {
  CRITICAL: 'bg-red-100 dark:bg-red-950/40 text-red-900 dark:text-red-300',
  Critical: 'bg-red-100 dark:bg-red-950/40 text-red-900 dark:text-red-300',
  HIGH:     'bg-orange-100 dark:bg-orange-950/40 text-orange-900 dark:text-orange-300',
  High:     'bg-orange-100 dark:bg-orange-950/40 text-orange-900 dark:text-orange-300',
  MEDIUM:   'bg-surface-container-high text-on-surface',
  Medium:   'bg-surface-container-high text-on-surface',
  LOW:      'bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-bone-200',
  Low:      'bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-bone-200',
};

const statusColors: Record<string, string> = {
  IN_PROGRESS: 'bg-green-100 dark:bg-green-950/40 text-green-800 dark:text-green-300',
  'In Progress': 'bg-green-100 dark:bg-green-950/40 text-green-800 dark:text-green-300',
  ASSIGNED: 'bg-yellow-100 dark:bg-yellow-950/40 text-yellow-800 dark:text-yellow-300',
  Assigned: 'bg-yellow-100 dark:bg-yellow-950/40 text-yellow-800 dark:text-yellow-300',
  OPEN: 'bg-blue-100 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300',
  Open: 'bg-blue-100 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300',
  Pending: 'bg-blue-100 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300',
  COMPLETED: 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300',
  Completed: 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300',
  CANCELLED: 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-bone-300',
  Cancelled: 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-bone-300',
};

const isMaintenanceTechnician = (user: User): boolean => {
  if (!user.active || user.is_owner) return false;
  if (user.roles && user.roles.length > 0) {
    return user.roles.some((r) =>
      ['FIELD_TECHNICIAN', 'TECH', 'WORKSHOP_MANAGER', 'SUPERVISOR'].includes(r.code) ||
      r.code.toUpperCase().includes('TECH') ||
      r.name.toLowerCase().includes('técnico') ||
      r.name.toLowerCase().includes('tecnico') ||
      r.name.toLowerCase().includes('mantenimiento')
    );
  }
  return !user.is_owner;
};

export const WorkOrdersPage: React.FC = () => {
  const { t } = useTranslation();
  // One request at a time: double clicks and repeated Enter are ignored (C-23).
  const { busy, guard } = useSubmitGuard();
  const rowGuard = useRowGuard<number>();
  const { canWrite, canDelete, canApprove, canRead, hasRole, canViewAudit } = usePermissions();
  const { user } = useAuth();
  const { success } = useToast();
  const canEdit = canWrite('WORK_ORDERS');
  // Evidence and signatures belong to the SIGNATURES module on the server (C-07).
  const canSeeEvidence = canRead('SIGNATURES');
  const canAddEvidence = canWrite('SIGNATURES');

  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [equipmentList, setEquipmentList] = useState<Equipment[]>([]);
  const [usersList, setUsersList] = useState<User[]>([]);
  const [technicians, setTechnicians] = useState<User[]>([]);
  const [maintTypes, setMaintTypes] = useState<MaintenanceType[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const showApiError = useApiErrorToast();
  // Id of the order whose details were requested last (guards against out-of-order responses).
  const viewRequestRef = useRef<number | null>(null);

  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');

  // Modal & Tab States
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'view'>('create');
  const [selectedWo, setSelectedWo] = useState<WorkOrder | null>(null);
  // The order shown in the detail modal, for answers that arrive after it changed.
  const selectedOrderId = useRef<number | null>(null);
  useEffect(() => {
    selectedOrderId.current = selectedWo?.id ?? null;
  }, [selectedWo]);
  const [viewTab, setViewTab] = useState<'details' | 'activities' | 'evidences' | 'signatures'>('details');

  // Checklist / Activities
  const [activities, setActivities] = useState<WorkOrderActivity[]>([]);
  const [newActivityDesc, setNewActivityDesc] = useState('');

  // Evidences
  const [evidences, setEvidences] = useState<WorkOrderEvidence[]>([]);

  // Signatures
  const [signatures, setSignatures] = useState<WorkOrderSignature[]>([]);
  const [isSigning, setIsSigning] = useState(false);
  const [reviews, setReviews] = useState<WorkOrderReview[]>([]);
  // C-27: the closure review opened from the Kanban.
  const [reviewTarget, setReviewTarget] = useState<WorkOrder | null>(null);

  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list');

  // Reschedule state (HU-019)
  const [rescheduleModalOpen, setRescheduleModalOpen] = useState(false);
  const [rescheduleTarget, setRescheduleTarget] = useState<WorkOrder | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTechId, setRescheduleTechId] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');

  const [woForm, setWoForm] = useState({
    equipment_id: '',
    maintenance_type_id: '',
    technician_id: '',
    priority: 'MEDIUM' as Priority,
    status: 'OPEN' as WorkOrderStatus,
    description: '',
    notes: '',
    estimated_hours: '',
    scheduled_date: '',
  });

  // No invented data (C-05): real lists, empty states or an error with retry.
  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(false);
    const [woRes, eqRes, techRes, mtRes] = await Promise.allSettled([
      workOrdersApi.getAll(),
      equipmentApi.getAll(),
      usersApi.getAll(),
      maintenanceApi.getTypes(),
    ]);

    if (woRes.status === 'fulfilled') setWorkOrders(woRes.value);
    else setLoadError(true);
    if (eqRes.status === 'fulfilled') setEquipmentList(eqRes.value);
    if (techRes.status === 'fulfilled') {
      setUsersList(techRes.value);
      // Business rule: only maintenance technicians/supervisors are assignable (never all users).
      setTechnicians(techRes.value.filter(isMaintenanceTechnician));
    }
    if (mtRes.status === 'fulfilled') setMaintTypes(mtRes.value);

    // The user list is optional: roles without USERS:read get 403 -> treat as empty, no toast.
    const failures = [woRes, eqRes, mtRes, ...(techRes.status === 'rejected' && isForbidden(techRes.reason) ? [] : [techRes])];
    const failure = firstRejection(failures);
    if (failure) showApiError(failure); // one outage -> one toast
    setIsLoading(false);
  }, [showApiError]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // A search result links to /work-orders?id=N (C-16): open that order once it is loaded,
  // then drop the parameter so closing the modal does not reopen it.
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedId = Number(searchParams.get('id')) || null;
  useEffect(() => {
    if (!linkedId || isLoading) return;
    const linked = workOrders.find((w) => w.id === linkedId);
    const next = new URLSearchParams(searchParams);
    next.delete('id');
    setSearchParams(next, { replace: true });
    if (linked) void openViewModal(linked);
    // openViewModal is recreated every render; the effect only reacts to the link and the load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedId, isLoading, workOrders]);

  const filtered = workOrders.filter((wo) => {
    if (statusFilter && wo.status !== statusFilter) return false;
    if (priorityFilter && wo.priority !== priorityFilter) return false;
    return true;
  });
  // 25 rows per page in the list view (C-24); the board shows every column.
  const { page, pages, pageItems, setPage } = usePagination(filtered);

  const openCreateModal = () => {
    setModalMode('create');
    setSelectedWo(null);
    setWoForm({
      equipment_id: equipmentList[0]?.id ? String(equipmentList[0].id) : '',
      maintenance_type_id: maintTypes[0]?.id ? String(maintTypes[0].id) : '',
      technician_id: '',
      priority: 'MEDIUM',
      status: 'OPEN',
      description: '',
      notes: '',
      estimated_hours: '',
      scheduled_date: new Date().toISOString().split('T')[0],
    });
    setIsModalOpen(true);
  };

  const openViewModal = async (wo: WorkOrder) => {
    setModalMode('view');
    setSelectedWo(wo);
    setViewTab('details');
    setIsModalOpen(true);
    setIsSigning(false);

    // Fetch related activities, evidences and signatures (no invented records on failure).
    viewRequestRef.current = wo.id;
    setActivities([]);
    setEvidences([]);
    setSignatures([]);
    setReviews([]);
    const [acts, evs, sigs, revs] = await Promise.allSettled([
      workOrdersApi.getActivities(wo.id),
      workOrdersApi.getEvidences(wo.id),
      workOrdersApi.getSignatures(wo.id),
      workOrdersApi.getReviews(wo.id),
    ]);
    // Another order was opened meanwhile: never show this order's records in its modal.
    if (viewRequestRef.current !== wo.id) return;
    if (acts.status === 'fulfilled') setActivities(acts.value);
    if (evs.status === 'fulfilled') setEvidences(evs.value);
    if (sigs.status === 'fulfilled') setSignatures(sigs.value);
    if (revs.status === 'fulfilled') setReviews(revs.value);
    // Roles without SIGNATURES:read (e.g. OPERATOR) simply see no evidence/signatures.
    const failure = firstRejection([acts, ...[evs, sigs].filter((r) => !(r.status === 'rejected' && isForbidden(r.reason)))]);
    if (failure) showApiError(failure);
  };

  const openEditModal = (wo: WorkOrder) => {
    setModalMode('edit');
    setSelectedWo(wo);
    setWoForm({
      equipment_id: String(wo.equipment_id),
      maintenance_type_id: wo.maintenance_type_id ? String(wo.maintenance_type_id) : '',
      technician_id: wo.technician_id != null ? String(wo.technician_id) : '',
      priority: wo.priority as Priority,
      status: wo.status as WorkOrderStatus,
      description: wo.description || '',
      notes: wo.notes || '',
      estimated_hours: wo.estimated_hours ? String(wo.estimated_hours) : '',
      scheduled_date: wo.scheduled_date ? String(wo.scheduled_date).split('T')[0] : '',
    });
    setIsModalOpen(true);
  };

  const handleSaveWorkOrder = guard(async (e: React.FormEvent) => {
    e.preventDefault();
    // Fields both DTOs accept. Equipment and maintenance type are fixed once the order
    // exists, and a new order always starts OPEN (C-09: unknown fields are a 422).
    const common = {
      technician_id: woForm.technician_id ? parseInt(woForm.technician_id) : null,
      priority: woForm.priority,
      description: woForm.description,
      notes: woForm.notes,
      estimated_hours: woForm.estimated_hours ? parseFloat(woForm.estimated_hours) : null,
      scheduled_date: woForm.scheduled_date ? new Date(woForm.scheduled_date).toISOString() : null,
    };

    try {
      if (modalMode === 'create') {
        const payload: WorkOrderCreatePayload = {
          ...common,
          equipment_id: parseInt(woForm.equipment_id),
          maintenance_type_id: woForm.maintenance_type_id ? parseInt(woForm.maintenance_type_id) : null,
        };
        const fresh = await workOrdersApi.create(payload);
        setWorkOrders([fresh, ...workOrders]);
      } else if (modalMode === 'edit' && selectedWo) {
        const payload: WorkOrderUpdatePayload = { ...common, status: woForm.status };
        const updated = await workOrdersApi.update(selectedWo.id, payload);
        setWorkOrders(workOrders.map((w) => w.id === selectedWo.id ? updated : w));
      }
      setIsModalOpen(false);
    } catch (err) {
      showApiError(err); // keep the modal open so the user can fix the data
    }
  });

  const handleToggleArchive = rowGuard.guard((wo) => wo.id, async (wo: WorkOrder) => {
    const nextStatus: WorkOrderStatus = wo.status === 'CANCELLED' ? 'OPEN' : 'CANCELLED';
    try {
      const updated = await workOrdersApi.update(wo.id, { status: nextStatus });
      setWorkOrders(workOrders.map((w) => w.id === wo.id ? updated : w));
    } catch (err) {
      showApiError(err);
    }
  });

  // Activity handlers
  const handleAddActivity = guard(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWo || !newActivityDesc.trim()) return;
    try {
      const fresh = await workOrdersApi.addActivity(selectedWo.id, { description: newActivityDesc.trim() });
      setActivities([...activities, fresh]);
      setNewActivityDesc('');
    } catch (err) {
      showApiError(err);
    }
  });

  const handleToggleActivity = async (act: WorkOrderActivity) => {
    if (!selectedWo) return;
    const nextVal = !act.completed;
    try {
      await workOrdersApi.updateActivity(selectedWo.id, act.id, { completed: nextVal });
      setActivities(activities.map((a) => a.id === act.id ? { ...a, completed: nextVal } : a));
    } catch (err) {
      showApiError(err);
    }
  };

  // Start/end photos (C-15): only the assigned technician, while the order is in progress.
  const [isUploadingEvidence, setIsUploadingEvidence] = useState(false);
  const handleUploadEvidences = async (stage: EvidenceStage, files: Blob[]) => {
    if (!selectedWo) return;
    const orderId = selectedWo.id;
    try {
      setIsUploadingEvidence(true);
      const fresh = await workOrdersApi.uploadEvidences(orderId, stage, files);
      // A late answer for an order that is no longer open must not land in this gallery.
      if (selectedOrderId.current === orderId) setEvidences((prev) => [...prev, ...fresh]);
    } catch (err) {
      showApiError(err);
      throw err; // the capture component keeps the queued photos
    } finally {
      setIsUploadingEvidence(false);
    }
  };

  // Closure review (C-27): only through /submit and /approve, never PATCH.
  const replaceOrder = (updated: WorkOrder) =>
    setWorkOrders((prev) => prev.map((w) => (w.id === updated.id ? { ...w, ...updated } : w)));

  const runTransition = guard(async (action: () => Promise<WorkOrder>, message?: string) => {
    try {
      replaceOrder(await action());
      if (message) success(message);
    } catch (err) {
      showApiError(err);
    }
  });

  const signatureType: 'TECHNICIAN' | 'CLIENT' = selectedWo && isAssignedTechnician(user, selectedWo) ? 'TECHNICIAN' : 'CLIENT';

  // Signature handlers
  const handleSaveSignature = guard(async (sigBase64: string) => {
    if (!selectedWo) return;
    try {
      // The SUPERVISOR signature only comes from the approval (C-27).
      const fresh = await workOrdersApi.addSignature(selectedWo.id, {
        type: signatureType,
        signature: sigBase64,
      });
      setSignatures([...signatures, fresh]);
      setIsSigning(false);
    } catch (err) {
      showApiError(err);
    }
  });

  // Closing a form with unsaved changes asks first (C-23).
  const rescheduleDirty = useDirty({ rescheduleDate, rescheduleTechId, rescheduleReason }, rescheduleModalOpen);
  const woDirty = useDirty(woForm, isModalOpen && modalMode !== 'view');

  return (
    <div className="space-y-6 font-sans">
      {/* ─── Page Header ─── */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-on-surface dark:text-bone">{t('workOrders.title')}</h1>
          <p className="text-xs text-on-surface-variant mt-1">{t('workOrders.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          {/* View Mode Toggle (List vs Kanban) */}
          <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
            <button
              onClick={() => setViewMode('list')}
              data-testid="view-list-btn"
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-bone shadow-sm'
                  : 'text-slate-500 dark:text-bone-400 hover:text-slate-700 dark:hover:text-bone-300'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              {t('workshop.listView')}
            </button>
            <button
              onClick={() => setViewMode('kanban')}
              data-testid="view-kanban-btn"
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                viewMode === 'kanban'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-bone shadow-sm'
                  : 'text-slate-500 dark:text-bone-400 hover:text-slate-700 dark:hover:text-bone-300'
              }`}
            >
              <Kanban className="w-3.5 h-3.5" />
              {t('workshop.kanbanView')}
            </button>
          </div>

          <button className="flex-1 sm:flex-none border border-border-light text-on-surface bg-white dark:bg-card-dark py-2 px-3 rounded-xl text-xs font-semibold hover:bg-surface-container-low transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer">
            <Download className="w-3.5 h-3.5" />
            {t('workOrders.export')}
          </button>
          {canWrite('WORK_ORDERS') && (
            <button
              data-testid="create-wo-btn"
              onClick={openCreateModal}
              className="flex-1 sm:flex-none bg-blue-600 hover:bg-blue-500 text-white py-2 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {t('workOrders.new')}
            </button>
          )}
        </div>
      </div>

      {/* ─── List View / Table Container ─── */}
      {viewMode === 'list' ? (
        <div className="bg-white dark:bg-card-dark rounded-xl border border-border-light dark:border-border-dark shadow-soft overflow-hidden">
          {/* Filters Bar */}
          <div className="p-4 border-b border-border-light flex flex-wrap gap-4 items-center bg-bg-light dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">{t('workOrders.filters.statusLabel')}</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="border-border-light rounded-md py-1 pl-2 pr-8 text-xs focus:ring-primary-container focus:border-primary-container cursor-pointer"
              >
                <option value="">{t('workOrders.filters.allStatuses')}</option>
                <option value="OPEN">{t('workOrders.filters.open')}</option>
                <option value="ASSIGNED">{t('common.status.ASSIGNED')}</option>
                <option value="IN_PROGRESS">{t('workOrders.filters.inProgress')}</option>
                <option value="IN_REVIEW">{t('common.status.IN_REVIEW')}</option>
                <option value="COMPLETED">{t('common.status.COMPLETED')}</option>
                <option value="CANCELLED">{t('common.status.CANCELLED')}</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">{t('workOrders.filters.priorityLabel')}</span>
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="border-border-light rounded-md py-1 pl-2 pr-8 text-xs focus:ring-primary-container focus:border-primary-container cursor-pointer"
              >
                <option value="">{t('workOrders.filters.allPriorities')}</option>
                <option value="LOW">{t('common.status.LOW')}</option>
                <option value="MEDIUM">{t('common.status.MEDIUM')}</option>
                <option value="HIGH">{t('workOrders.filters.high')}</option>
                <option value="CRITICAL">{t('workOrders.filters.critical')}</option>
              </select>
            </div>
          </div>

          {/* Data Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-bg-light dark:bg-slate-900 border-b border-border-light">
                  <th className="py-3 px-4 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider whitespace-nowrap">{t('workOrders.table.orderId')}</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider whitespace-nowrap">{t('workOrders.table.equipment')}</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider min-w-[200px]">{t('workOrders.table.description')}</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider whitespace-nowrap">{t('workOrders.table.assignedTech')}</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider whitespace-nowrap">{t('workOrders.table.priority')}</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider whitespace-nowrap">{t('workOrders.table.status')}</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider whitespace-nowrap">{t('workOrders.table.dueDate')}</th>
                  <th className="py-3 px-4 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider whitespace-nowrap">{t('workOrders.table.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-light">
                {isLoading ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center">
                      <Spinner size="md" />
                    </td>
                  </tr>
                ) : loadError ? (
                  <tr>
                    <td colSpan={8} className="py-6 px-4"><ErrorState onRetry={loadData} /></td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-on-surface-variant text-xs">
                      {t('common.noData')}
                    </td>
                  </tr>
                ) : (
                  pageItems.map((wo) => {
                    const eq = equipmentList.find((e) => e.id === wo.equipment_id);
                    const tech = technicians.find((u) => u.id === wo.technician_id) || usersList.find((u) => u.id === wo.technician_id);
                    return (
                      <tr key={wo.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors group">
                        <td className="py-3 px-4 text-xs font-semibold text-primary-dark whitespace-nowrap">
                          WO-{String(wo.id).padStart(4, '0')}
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-xs font-semibold text-on-surface dark:text-bone">
                            {eq ? eq.name : t('workOrders.equipmentNumber', { id: wo.equipment_id })}
                          </div>
                          <div className="text-[11px] text-on-surface-variant">
                            {eq?.code || `EQ-${wo.equipment_id}`}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-on-surface dark:text-bone-200">
                          {wo.description || t('dashboard.noDescription')}
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          {tech ? `${tech.first_name} ${tech.last_name || ''}`.trim() : <span className="text-slate-400 italic">{t('workOrders.unassigned')}</span>}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${priorityColors[wo.priority] || priorityColors.Medium}`}>
                            {enumLabel(wo.priority)}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${statusColors[wo.status] || 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-bone-200'}`}>
                            {enumLabel(wo.status)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-on-surface-variant whitespace-nowrap">
                          {formatDate(wo.scheduled_date)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => openViewModal(wo)}
                              data-testid="wo-view-btn"
                              className="text-outline hover:text-primary dark:hover:text-brand-200 transition-colors p-1 rounded hover:bg-surface-container-low cursor-pointer"
                              title={t('common.viewDetails')}
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => {
                                setRescheduleTarget(wo);
                                setRescheduleDate(wo.scheduled_date ? wo.scheduled_date.split('T')[0] : '');
                                setRescheduleTechId(wo.technician_id ? String(wo.technician_id) : '');
                                setRescheduleReason(wo.notes || '');
                                setRescheduleModalOpen(true);
                              }}
                              className="text-outline hover:text-blue-600 dark:hover:text-blue-200 transition-colors p-1 rounded hover:bg-surface-container-low cursor-pointer"
                              title={t('common.reschedule')}
                            >
                              <RefreshCw className="w-4 h-4" />
                            </button>
                            {canWrite('WORK_ORDERS') && wo.status !== 'COMPLETED' && (
                              <button
                                onClick={() => openEditModal(wo)}
                                data-testid="wo-edit-btn"
                                className="text-outline hover:text-primary dark:hover:text-brand-200 transition-colors p-1 rounded hover:bg-surface-container-low cursor-pointer"
                                title={t('common.edit')}
                              >
                                <Edit className="w-4 h-4" />
                              </button>
                            )}
                            {canDelete('WORK_ORDERS') && (
                              <button
                                onClick={() => handleToggleArchive(wo)}
                              disabled={rowGuard.isBusy(wo.id)}
                                data-testid="wo-archive-btn"
                                className={`text-outline transition-colors p-1 rounded hover:bg-surface-container-low cursor-pointer ${wo.status === 'CANCELLED' ? 'hover:text-success' : 'hover:text-danger'}`}
                                title={wo.status === 'CANCELLED' ? t('workOrders.actions.reopen') : t('workOrders.actions.cancel')}
                              >
                                <Archive className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="p-4 border-t border-border-light flex items-center justify-between bg-white dark:bg-card-dark">
            <span className="text-xs text-on-surface-variant" data-testid="wo-list-count">
              {t('workOrders.pagination.count', { count: filtered.length })}
            </span>
            <Pagination page={page} pages={pages} onChange={setPage} className="px-0 py-0" />
          </div>
        </div>
      ) : isLoading ? (
        <div className="flex justify-center p-12">
          <Spinner size="lg" />
        </div>
      ) : loadError ? (
        <ErrorState onRetry={loadData} />
      ) : (
        /* ─── Interactive Kanban Board (HU-018) ─── */
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4" data-testid="kanban-board">
          {[
            { status: 'OPEN', label: t('workOrders.kanban.OPEN'), bg: 'border-blue-200 dark:border-blue-900 bg-blue-50/30 dark:bg-blue-950/10' },
            { status: 'ASSIGNED', label: t('workOrders.kanban.ASSIGNED'), bg: 'border-amber-200 dark:border-amber-900 bg-amber-50/30 dark:bg-amber-950/10' },
            { status: 'IN_PROGRESS', label: t('workOrders.kanban.IN_PROGRESS'), bg: 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/30 dark:bg-emerald-950/10' },
            { status: 'IN_REVIEW', label: t('workOrders.kanban.IN_REVIEW'), bg: 'border-purple-200 dark:border-purple-900 bg-purple-50/30 dark:bg-purple-950/10' },
            { status: 'COMPLETED', label: t('workOrders.kanban.COMPLETED'), bg: 'border-slate-200 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-900/40' },
          ].map(col => {
            const colOrders = workOrders.filter(w => w.status === col.status);
            return (
              <div key={col.status} className={`rounded-2xl border ${col.bg} p-3 flex flex-col`}>
                <div className="flex items-center justify-between mb-3 px-1">
                  <span className="text-xs font-bold text-slate-800 dark:text-bone-200 uppercase tracking-wider">
                    {col.label}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-white dark:bg-slate-800 shadow-xs">
                    {colOrders.length}
                  </span>
                </div>

                <div className="space-y-2.5 flex-1 overflow-y-auto max-h-[600px]">
                  {colOrders.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                      {t('workOrders.kanban.empty')}
                    </div>
                  ) : (
                    colOrders.map(wo => {
                      const eq = equipmentList.find(e => e.id === wo.equipment_id);
                      const tech = technicians.find(u => u.id === wo.technician_id) || usersList.find(u => u.id === wo.technician_id);
                      return (
                        <div
                          key={wo.id}
                          className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm hover:shadow-md transition space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs text-blue-600 dark:text-blue-400">WO-{wo.id}</span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${priorityColors[wo.priority]}`}>
                              {enumLabel(wo.priority)}
                            </span>
                          </div>

                          <div>
                            <p className="text-xs font-semibold text-slate-900 dark:text-bone line-clamp-1">
                              {eq ? eq.name : t('workOrders.equipmentNumber', { id: wo.equipment_id })}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-bone-400 line-clamp-2 mt-0.5">
                              {wo.description || t('dashboard.noDescription')}
                            </p>
                          </div>

                          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]">
                            <span className="text-slate-500 dark:text-bone-400 font-medium">
                              {tech ? `${tech.first_name} ${tech.last_name || ''}`.trim() : t('workOrders.unassigned')}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => {
                                  setRescheduleTarget(wo);
                                  setRescheduleDate(wo.scheduled_date ? wo.scheduled_date.split('T')[0] : '');
                                  setRescheduleTechId(wo.technician_id ? String(wo.technician_id) : '');
                                  setRescheduleReason(wo.notes || '');
                                  setRescheduleModalOpen(true);
                                }}
                                className="p-1 text-slate-400 hover:text-blue-600 dark:hover:text-blue-200 rounded"
                                title={t('common.reschedule')}
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => openViewModal(wo)}
                                className="p-1 text-slate-400 hover:text-blue-600 dark:hover:text-blue-200 rounded"
                                title={t('common.viewDetails')}
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Quick State Transition Actions */}
                          <div className="pt-1 flex gap-1">
                            {col.status === 'OPEN' && canEdit && (
                              <button
                                onClick={() => runTransition(() => workOrdersApi.update(wo.id, { status: 'ASSIGNED' }))}
                                className="w-full py-1 text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-700 dark:text-amber-300 rounded"
                              >
                                {t('workOrders.actions.assign')}
                              </button>
                            )}
                            {col.status === 'ASSIGNED' && canEdit && (
                              <button
                                onClick={() => runTransition(() => workOrdersApi.update(wo.id, { status: 'IN_PROGRESS' }))}
                                className="w-full py-1 text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 rounded"
                              >
                                {t('workOrders.actions.start')}
                              </button>
                            )}
                            {col.status === 'IN_PROGRESS' && isAssignedTechnician(user, wo) && (
                              <button
                                onClick={() => runTransition(() => workOrdersApi.submit(wo.id), t('review.submitted'))}
                                className="w-full py-1 text-[10px] font-semibold bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-900/40 text-purple-700 dark:text-purple-300 rounded"
                                data-testid={`kanban-submit-${wo.id}`}
                              >
                                {t('review.submitAction')}
                              </button>
                            )}
                            {col.status === 'IN_REVIEW' &&
                              (canReviewOrder(user, wo, hasRole) || canCloseByException({ canViewAudit })) && (
                              <button
                                onClick={() => setReviewTarget(wo)}
                                className="w-full py-1 text-[10px] font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded"
                                data-testid={`kanban-review-${wo.id}`}
                              >
                                {t('review.reviewAction')}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Reschedule Work Order Modal (HU-019) */}
      {rescheduleModalOpen && rescheduleTarget && (
        <Modal
          isOpen={rescheduleModalOpen}
          dirty={rescheduleDirty}
          onClose={() => setRescheduleModalOpen(false)}
          title={t('workOrders.reschedule.title', { id: rescheduleTarget.id })}
        >
          <div className="space-y-4" data-testid="reschedule-modal">
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-bone-300 block mb-1">
                {t('workshop.newDate')} *
              </label>
              <input
                type="date"
                required
                value={rescheduleDate}
                onChange={e => setRescheduleDate(e.target.value)}
                className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2.5"
                data-testid="reschedule-date-input"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-bone-300 block mb-1">
                {t('workOrders.reschedule.technician')}
              </label>
              <select
                value={rescheduleTechId}
                onChange={e => setRescheduleTechId(e.target.value)}
                className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2.5"
              >
                <option value="">{t('workOrders.unassigned')}</option>
                {technicians.map(tech => (
                  <option key={tech.id} value={tech.id}>
                    {tech.first_name} {tech.last_name || ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-bone-300 block mb-1">
                {t('workshop.reason')}
              </label>
              <textarea
                rows={2}
                value={rescheduleReason}
                onChange={e => setRescheduleReason(e.target.value)}
                placeholder={t('workOrders.reschedule.reasonPlaceholder')}
                className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2.5"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <Button variant="outline" onClick={() => setRescheduleModalOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="primary"
                data-testid="confirm-reschedule-btn"
                isLoading={busy}
                onClick={guard(async () => {
                  try {
                    const updated = await workOrdersApi.update(rescheduleTarget.id, {
                      scheduled_date: rescheduleDate ? new Date(rescheduleDate).toISOString() : undefined,
                      technician_id: rescheduleTechId ? parseInt(rescheduleTechId) : undefined,
                      notes: rescheduleReason || rescheduleTarget.notes,
                    });
                    setWorkOrders(workOrders.map(w => w.id === rescheduleTarget.id ? updated : w));
                    setRescheduleModalOpen(false);
                  } catch (err) {
                    showApiError(err); // keep the modal open with the user's input
                  }
                })}
              >
                {t('workOrders.reschedule.save')}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Work Order CRUD / Extended Modal */}
      <Modal
        isOpen={isModalOpen}
        dirty={woDirty}
        onClose={() => setIsModalOpen(false)}
        dataTestId={
          modalMode === 'view'
            ? 'wo-view-modal'
            : modalMode === 'edit'
            ? 'wo-edit-modal'
            : 'wo-create-modal'
        }
        title={
          modalMode === 'view'
            ? t('workOrders.modal.view', { code: String(selectedWo?.id || 0).padStart(4, '0') })
            : modalMode === 'edit'
            ? t('workOrders.modal.edit')
            : t('workOrders.modal.create')
        }
      >
        {modalMode === 'view' && selectedWo ? (
          <div className="space-y-4">
            {/* Modal Tabs Navigation */}
            <div className="flex border-b border-border-light gap-3 text-xs font-bold">
              <button
                onClick={() => setViewTab('details')}
                className={`pb-2.5 flex items-center gap-1.5 transition-colors border-b-2 cursor-pointer ${
                  viewTab === 'details' ? 'border-primary text-primary dark:text-brand-300' : 'border-transparent text-secondary hover:text-on-surface'
                }`}
              >
                <FileText className="w-4 h-4" />
                {t('workOrders.modal.details')}
              </button>
              <button
                data-testid="wo-tab-activities"
                onClick={() => setViewTab('activities')}
                className={`pb-2.5 flex items-center gap-1.5 transition-colors border-b-2 cursor-pointer ${
                  viewTab === 'activities' ? 'border-primary text-primary dark:text-brand-300' : 'border-transparent text-secondary hover:text-on-surface'
                }`}
              >
                <ListTodo className="w-4 h-4" />
                Actividades ({activities.length})
              </button>
              {canSeeEvidence && (
                <>
              <button
                data-testid="wo-tab-evidences"
                onClick={() => setViewTab('evidences')}
                className={`pb-2.5 flex items-center gap-1.5 transition-colors border-b-2 cursor-pointer ${
                  viewTab === 'evidences' ? 'border-primary text-primary dark:text-brand-300' : 'border-transparent text-secondary hover:text-on-surface'
                }`}
              >
                <Camera className="w-4 h-4" />
                Evidencias ({evidences.length})
              </button>
              <button
                data-testid="wo-tab-signatures"
                onClick={() => setViewTab('signatures')}
                className={`pb-2.5 flex items-center gap-1.5 transition-colors border-b-2 cursor-pointer ${
                  viewTab === 'signatures' ? 'border-primary text-primary dark:text-brand-300' : 'border-transparent text-secondary hover:text-on-surface'
                }`}
              >
                <PenTool className="w-4 h-4" />
                Firmas ({signatures.length})
              </button>
                </>
              )}
            </div>

            {/* Tab: Details */}
            {viewTab === 'details' && (
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className={`px-2 py-1 rounded text-xs font-bold ${statusColors[selectedWo.status]}`}>
                    {enumLabel(selectedWo.status)}
                  </span>
                  <span className="text-xs text-secondary font-mono">ID: #{selectedWo.id}</span>
                </div>
                <div>
                  <h4 className="text-[11px] font-bold text-secondary uppercase">{t('workOrders.table.equipment')}</h4>
                  <p className="text-xs font-semibold text-on-surface dark:text-bone">
                    {equipmentList.find((e) => e.id === selectedWo.equipment_id)?.name || t('workOrders.equipmentNumber', { id: selectedWo.equipment_id })}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <h4 className="text-[11px] font-bold text-secondary uppercase">{t('workOrders.table.assignedTech')}</h4>
                    <p className="font-semibold text-on-surface dark:text-bone">
                      {(technicians.find((u) => u.id === selectedWo.technician_id) || usersList.find((u) => u.id === selectedWo.technician_id))
                        ? `${(technicians.find((u) => u.id === selectedWo.technician_id) || usersList.find((u) => u.id === selectedWo.technician_id))?.first_name} ${(technicians.find((u) => u.id === selectedWo.technician_id) || usersList.find((u) => u.id === selectedWo.technician_id))?.last_name || ''}`.trim()
                        : t('workOrders.unassigned')}
                    </p>
                  </div>
                  <div>
                    <h4 className="text-[11px] font-bold text-secondary uppercase">{t('workOrders.form.type')}</h4>
                    <p className="font-semibold text-on-surface dark:text-bone">
                      {maintTypes.find((m) => m.id === selectedWo.maintenance_type_id)?.name || t('workOrders.form.typeGeneral')}
                    </p>
                  </div>
                </div>
                <div>
                  <h4 className="text-[11px] font-bold text-secondary uppercase">{t('workOrders.form.scope')}</h4>
                  <div className="p-2.5 bg-surface-container-low rounded text-xs text-on-surface leading-relaxed">
                    {selectedWo.description || t('dashboard.noDescription')}
                  </div>
                </div>
                {selectedWo.notes && (
                  <div>
                    <h4 className="text-[11px] font-bold text-secondary uppercase">{t('workOrders.form.notes')}</h4>
                    <div className="p-2.5 bg-surface-container-low rounded text-xs text-secondary leading-relaxed">
                      {selectedWo.notes}
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3 text-xs border-t border-border-light pt-3">
                  <div>
                    <span className="block text-[10px] uppercase font-bold text-secondary">{t('workOrders.table.priority')}</span>
                    <span className="font-semibold">{selectedWo.priority}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase font-bold text-secondary">{t('workOrders.form.scheduledDate')}</span>
                    <span className="font-semibold">{selectedWo.scheduled_date ? formatDate(selectedWo.scheduled_date) : t('workOrders.form.notScheduled')}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Tab: Activities / Checklist */}
            {viewTab === 'activities' && (
              <div className="space-y-3">
                <form onSubmit={handleAddActivity} className="flex gap-2">
                  <input
                    type="text"
                    required
                    placeholder={t('workOrders.activities.placeholder')}
                    value={newActivityDesc}
                    onChange={(e) => setNewActivityDesc(e.target.value)}
                    className="flex-1 border border-border-light rounded px-2.5 py-1.5 text-xs outline-none"
                  />
                  <Button size="sm" variant="primary" type="submit" isLoading={busy}>{t('workOrders.activities.add')}</Button>
                </form>

                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {activities.length === 0 ? (
                    <p className="text-xs text-secondary text-center py-4 italic">{t('workOrders.activities.empty')}</p>
                  ) : (
                    activities.map((act) => (
                      <div
                        key={act.id}
                        onClick={() => handleToggleActivity(act)}
                        className={`p-2.5 rounded-lg border text-xs flex items-center justify-between cursor-pointer transition-colors ${
                          act.completed ? 'bg-emerald-50/60 border-emerald-200 dark:border-emerald-800 dark:bg-emerald-950/20' : 'bg-surface-container-low border-border-light'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {act.completed ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-300 shrink-0" />
                          ) : (
                            <Circle className="w-4 h-4 text-outline shrink-0" />
                          )}
                          <span className={`${act.completed ? 'line-through text-secondary' : 'text-on-surface font-medium'}`}>
                            {act.description}
                          </span>
                        </div>
                        {act.completed && <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-bold">{t('workOrders.activities.done')}</span>}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Tab: Evidences with Mobile Camera Capture & Compression */}
            {viewTab === 'evidences' && (
              <div className="space-y-4">
                {canAddEvidence && selectedWo.status === 'IN_PROGRESS' && selectedWo.technician_id === user?.id && (
                  <CameraEvidenceCapture
                    counts={evidenceCounts(evidences)}
                    onUpload={handleUploadEvidences}
                    isLoading={isUploadingEvidence}
                  />
                )}
                <EvidenceGallery evidences={evidences} />
              </div>
            )}

            {/* Tab: Signatures */}
            {viewTab === 'signatures' && (
              <div className="space-y-3 text-xs">
                {!isSigning ? (
                  <>
                    <div className="flex justify-between items-center">
                      <h4 className="font-bold text-on-surface">{t('workOrders.signatures.title')}</h4>
                      <div className="flex gap-2 items-center">
                        {canAddEvidence && selectedWo.status !== 'COMPLETED' && (
                          <Button size="sm" variant="primary" onClick={() => setIsSigning(true)}>
                            {t('workOrders.signatures.sign')}
                          </Button>
                        )}
                      </div>
                    </div>

                    <ClosureSummary order={selectedWo} signatures={signatures} reviews={reviews} users={usersList} />

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                      {signatures.length === 0 ? (
                        <p className="col-span-3 text-xs text-secondary text-center py-6 italic">{t('workOrders.signatures.empty')}</p>
                      ) : (
                        signatures.map((sig) => (
                          <div key={sig.id} className="border border-border-light rounded-lg p-2.5 bg-surface text-center space-y-1">
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-primary/10 text-primary dark:text-brand-300">
                              {enumLabel(sig.type)}
                            </span>
                            <div className="h-16 flex items-center justify-center border border-dashed border-border-light rounded bg-white">
                              {sig.signature.startsWith('data:image') ? (
                                <img src={sig.signature} alt={t('workOrders.signatures.imageAlt')} className="max-h-14 max-w-full" />
                              ) : (
                                <span className="font-mono text-[10px] text-secondary">{t('workOrders.signatures.validated')}</span>
                              )}
                            </div>
                            <span className="text-[10px] text-secondary block">{sig.signed_at?.split('T')[0]}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </>
                ) : (
                  <SignaturePad
                    title={t(signatureType === 'TECHNICIAN' ? 'review.signatureTechnician' : 'review.signatureClient')}
                    onSave={handleSaveSignature}
                    onCancel={() => setIsSigning(false)}
                  />
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-border-light">
              <Button variant="outline" onClick={() => setIsModalOpen(false)}>
                {t('common.close')}
              </Button>
              <Button variant="primary" onClick={() => openEditModal(selectedWo)}>
                {t('workOrders.modal.editShort')}
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveWorkOrder} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('workOrders.form.equipment')} *</label>
                <select
                  required
                  data-testid="wo-form-equipment"
                  value={woForm.equipment_id}
                  onChange={(e) => setWoForm({ ...woForm, equipment_id: e.target.value })}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none cursor-pointer"
                >
                  <option value="">{t('workOrders.form.selectEquipment')}</option>
                  {equipmentList.map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.code} - {eq.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('workOrders.form.technician')}</label>
                <select
                  data-testid="wo-form-technician"
                  value={woForm.technician_id}
                  onChange={(e) => setWoForm({ ...woForm, technician_id: e.target.value })}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none cursor-pointer"
                >
                  <option value="">{t('workOrders.form.selectTechnician')}</option>
                  {technicians.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.first_name} {t.last_name || ''} ({t.email})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('workOrders.form.type')}</label>
                <select
                  data-testid="wo-form-maint-type"
                  value={woForm.maintenance_type_id}
                  onChange={(e) => setWoForm({ ...woForm, maintenance_type_id: e.target.value })}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none cursor-pointer"
                >
                  <option value="">{t('workOrders.form.selectType')}</option>
                  {maintTypes.map((mt) => (
                    <option key={mt.id} value={mt.id}>
                      {mt.name} ({mt.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('workOrders.form.scheduledDate')} *</label>
                <input
                  type="date"
                  required
                  value={woForm.scheduled_date}
                  onChange={(e) => setWoForm({ ...woForm, scheduled_date: e.target.value })}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('workOrders.table.priority')}</label>
                <select
                  value={woForm.priority}
                  onChange={(e) => setWoForm({ ...woForm, priority: e.target.value as Priority })}
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none cursor-pointer"
                >
                  <option value="LOW">{t('common.status.LOW')}</option>
                  <option value="MEDIUM">{t('common.status.MEDIUM')}</option>
                  <option value="HIGH">{t('common.status.HIGH')}</option>
                  <option value="CRITICAL">{t('common.status.CRITICAL')}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('workOrders.table.status')}</label>
                <select
                  value={woForm.status}
                  onChange={(e) => setWoForm({ ...woForm, status: e.target.value as WorkOrderStatus })}
                  data-testid="wo-status-select"
                  className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none cursor-pointer"
                >
                  {/* IN_REVIEW and COMPLETED only come from /submit and /approve (C-27). */}
                  {woForm.status === 'IN_REVIEW' && <option value="IN_REVIEW" disabled>{t('common.status.IN_REVIEW')}</option>}
                  <option value="OPEN">{t('common.status.OPEN')}</option>
                  <option value="ASSIGNED">{t('common.status.ASSIGNED')}</option>
                  <option value="IN_PROGRESS">{t('common.status.IN_PROGRESS')}</option>
                  <option value="CANCELLED">{t('common.status.CANCELLED')}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('workOrders.form.scope')} *</label>
              <textarea
                required
                value={woForm.description}
                onChange={(e) => setWoForm({ ...woForm, description: e.target.value })}
                placeholder={t('workOrders.form.scopePlaceholder')}
                rows={2}
                className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1.5">{t('workOrders.form.technicalNotes')}</label>
              <textarea
                data-testid="wo-form-notes"
                value={woForm.notes}
                onChange={(e) => setWoForm({ ...woForm, notes: e.target.value })}
                placeholder={t('workOrders.form.notesPlaceholder')}
                rows={2}
                className="w-full bg-surface dark:bg-card-dark border border-border-light rounded-lg px-3 py-2 text-xs text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" type="button" onClick={() => setIsModalOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button variant="primary" type="submit" isLoading={busy}>
                {modalMode === 'edit' ? t('workOrders.form.saveChanges') : t('workOrders.form.create')}
              </Button>
            </div>
          </form>
        )}
      </Modal>
      {reviewTarget && (
        <ReviewWorkOrderModal
          order={reviewTarget}
          onClose={() => setReviewTarget(null)}
          onDone={(updated) => {
            replaceOrder(updated);
            setReviewTarget(null);
          }}
        />
      )}
    </div>
  );
};

