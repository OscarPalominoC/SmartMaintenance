import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Equipment, Incident } from '../../types/domain';
import { incidentsApi } from '../../lib/api/services';
import { useApiErrorToast } from '../../lib/api/apiErrors';
import { useNextMaintenance } from './useNextMaintenance';
import { formatDate, enumLabel } from '../../lib/utils/formatters';
import {
  Cpu,
  AlertTriangle,
  Send,
  Camera,
  CheckCircle2,
  Clock,
  Calendar,
  ShieldAlert,
  Flame
} from 'lucide-react';
import { Button } from '../../components/ui/Button';

interface MachineOperatorDashboardProps {
  equipments: Equipment[];
  incidents: Incident[];
  onRefresh: () => void;
}

export const MachineOperatorDashboard: React.FC<MachineOperatorDashboardProps> = ({
  equipments,
  incidents,
  onRefresh,
}) => {
  const { t } = useTranslation();
  const showApiError = useApiErrorToast();
  // No invented id: preselect only a real equipment from the list (C-05).
  const [selectedEqId, setSelectedEqId] = useState<number | null>(equipments[0]?.id ?? null);
  useEffect(() => {
    if (selectedEqId === null && equipments.length > 0) setSelectedEqId(equipments[0].id);
  }, [equipments, selectedEqId]);
  // The machine's next pending maintenance, from the real calendar (no invented date).
  const nextByEquipment = useNextMaintenance();
  const nextStop = selectedEqId === null ? undefined : nextByEquipment.get(selectedEqId);
  const [urgency, setUrgency] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('HIGH');
  const [description, setDescription] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState(false);

  const currentMachine = equipments.find((e) => e.id === selectedEqId);

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || !currentMachine) return;
    setIsSubmitting(true);
    try {
      await incidentsApi.create({
        equipment_id: currentMachine.id,
        urgency,
        description,
        photo: photoUrl || undefined,
      });
      setIsSubmitting(false);
      setDescription('');
      setPhotoUrl('');
      setSuccessMsg(true);
      onRefresh();
      setTimeout(() => setSuccessMsg(false), 5000);
    } catch (err) {
      showApiError(err);
      setIsSubmitting(false);
    }
  };

  const machineIncidents = incidents.filter(i => i.equipment_id === currentMachine?.id);

  return (
    <div className="space-y-6" data-testid="machine-operator-dashboard">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-cyan-900 via-blue-900 to-slate-900 text-white p-6 shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/20 text-cyan-300 text-xs font-semibold uppercase tracking-wider mb-2 border border-cyan-400/30">
              <Cpu className="w-3.5 h-3.5" />
              {t('roles.operator')}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{t('operator.title')}</h1>
            <p className="text-cyan-100 text-sm mt-1">{t('operator.subtitle')}</p>
          </div>
        </div>
      </div>

      {/* Machine Selector & Current Machine Card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Machine Status Card */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-cyan-600" />
              {t('operator.myMachine')}
            </h3>
            <select
              value={selectedEqId ?? ''}
              onChange={e => setSelectedEqId(Number(e.target.value))}
              className="text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2 font-medium"
            >
              {equipments.map(eq => (
                <option key={eq.id} value={eq.id}>
                  {eq.code} - {eq.name}
                </option>
              ))}
            </select>
          </div>

          {currentMachine && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">{t('operator.operationalStatus')}</span>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  currentMachine.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400' :
                  currentMachine.status === 'MAINTENANCE' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400' :
                  'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-400'
                }`}>
                  {enumLabel(currentMachine.status)}
                </span>
              </div>

              <div>
                <p className="text-lg font-bold text-slate-900 dark:text-white">{currentMachine.name}</p>
                <p className="text-xs text-slate-500">{currentMachine.brand} • {currentMachine.model || t('operator.noModel')}</p>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
                <span className="text-slate-500 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-blue-500" /> {t('operator.nextStop')}
                </span>
                <span className="font-semibold text-slate-900 dark:text-white" data-testid="operator-next-stop">
                  {nextStop ? formatDate(nextStop) : t('operator.nextStopNone')}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Fast Report Failure Form */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
            <Flame className="w-4 h-4 text-red-600" />
            {t('operator.reportFailure')}
          </h3>

          {successMsg && (
            <div className="p-3 mb-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              {t('operator.reportSent')}
            </div>
          )}

          <form onSubmit={handleSubmitReport} className="space-y-4" data-testid="report-failure-form">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  {t('operator.severity')}
                </label>
                <select
                  value={urgency}
                  onChange={e => setUrgency(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH')}
                  className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2.5"
                >
                  <option value="LOW">{t('operator.urgency.LOW')}</option>
                  <option value="MEDIUM">{t('operator.urgency.MEDIUM')}</option>
                  <option value="HIGH">{t('operator.urgency.HIGH')}</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  {t('operator.attachPhoto')}
                </label>
                <input
                  type="text"
                  value={photoUrl}
                  onChange={e => setPhotoUrl(e.target.value)}
                  placeholder={t('operator.photoPlaceholder')}
                  className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2.5"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                {t('operator.failureDesc')} *
              </label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder={t('operator.failurePlaceholder')}
                className="w-full text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 p-2.5"
              />
            </div>

            <Button
              type="submit"
              variant="danger"
              isLoading={isSubmitting}
              className="w-full sm:w-auto"
              data-testid="submit-failure-btn"
            >
              <Send className="w-4 h-4 mr-2" />
              {t('operator.sendReport')}
            </Button>
          </form>
        </div>
      </div>

      {/* Incident Status Tracking Timeline */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
          <Clock className="w-4 h-4 text-blue-600" />
          {t('operator.reportStatus')}
        </h3>

        <div className="space-y-3">
          {machineIncidents.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">{t('operator.noRecentReports')}</p>
          ) : (
            machineIncidents.map(inc => (
              <div
                key={inc.id}
                className="p-4 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-xs text-slate-900 dark:text-white">Incidencia #{inc.id}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      inc.status === 'OPEN' ? 'bg-amber-100 text-amber-800' :
                      inc.status === 'IN_PROGRESS' ? 'bg-blue-100 text-blue-800' :
                      'bg-emerald-100 text-emerald-800'
                    }`}>
                      {inc.status === 'OPEN' ? t('operator.incidentStatus.OPEN') : inc.status === 'IN_PROGRESS' ? t('operator.incidentStatus.IN_PROGRESS') : t('operator.incidentStatus.CLOSED')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{inc.description}</p>
                </div>
                <span className="text-[11px] text-slate-500 whitespace-nowrap">
                  {formatDate(inc.reported_at)}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
