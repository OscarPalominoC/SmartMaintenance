import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Equipment, WorkOrder, AuditLog, DashboardMetrics } from '../../types/domain';
import { auditApi, reportsApi } from '../../lib/api/services';
import { useApiErrorToast } from '../../lib/api/apiErrors';
import {
  FileText,
  ShieldCheck,
  Download,
  Calendar,
  PenTool,
  Camera,
  History,
  CheckCircle2,
  Lock,
  ExternalLink
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { usePermissions } from '../../lib/auth/usePermissions';
import { formatPercent, formatTime } from '../../lib/utils/formatters';

interface ExecutiveAuditDashboardProps {
  metrics: DashboardMetrics;
  equipments: Equipment[];
  workOrders: WorkOrder[];
  onNavigate: (path: string) => void;
}

export const ExecutiveAuditDashboard: React.FC<ExecutiveAuditDashboardProps> = ({
  metrics,
  equipments,
  workOrders,
  onNavigate,
}) => {
  const { t } = useTranslation();
  const showApiError = useApiErrorToast();
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [isExporting, setIsExporting] = useState(false);
  // The trail and its package are for the owner or an ADMIN; other roles see the figures only.
  const { canViewAudit } = usePermissions();

  useEffect(() => {
    if (!canViewAudit) return;
    const loadAudit = async () => {
      try {
        // The latest 20 entries: one page (C-24).
        setAuditLogs((await auditApi.getPage(1, 20)).data);
      } catch (err) {
        showApiError(err);
      }
    };
    loadAudit();
    // showApiError changes identity every render; the trail is loaded once per permission.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canViewAudit]);

  const handleExportPDF = async () => {
    setIsExporting(true);
    try {
      const rep = await reportsApi.generate({
        type: 'AUDIT_PACKAGE',
        format: 'PDF',
      });
      await reportsApi.download(rep.id);
      setIsExporting(false);
    } catch (err) {
      showApiError(err);
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="executive-audit-dashboard">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-purple-950 to-indigo-950 text-bone p-6 shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/20 text-purple-300 text-xs font-semibold uppercase tracking-wider mb-2 border border-purple-400/30">
              <Lock className="w-3.5 h-3.5" />
              {t('roles.auditor')} (Read-Only)
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{t('executiveAudit.title')}</h1>
            <p className="text-purple-200 text-sm mt-1">{t('executiveAudit.subtitle')}</p>
          </div>
          <div className="flex items-center gap-3">
            {canViewAudit && (
              <Button
                variant="primary"
                onClick={handleExportPDF}
                isLoading={isExporting}
                data-testid="export-audit-btn"
                className="bg-purple-600 hover:bg-purple-500"
              >
                <Download className="w-4 h-4 mr-2" />
                {t('executiveAudit.exportAudit')}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 dark:text-bone-400 uppercase tracking-wider">{t('executiveAudit.compliance')}</span>
          <p className="tabular-nums text-3xl font-bold text-slate-900 dark:text-bone mt-2" data-testid="kpi-audit-compliance">
            {formatPercent(metrics.preventive_compliance_rate == null ? null : metrics.preventive_compliance_rate / 100)}
          </p>
          <p className="text-xs text-emerald-600 dark:text-emerald-300 mt-1">
            {t('executiveAudit.complianceHint', { days: metrics.reliability_window_days ?? 90 })}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 dark:text-bone-400 uppercase tracking-wider">{t('executiveAudit.signedOrders')}</span>
          <p className="tabular-nums text-3xl font-bold text-slate-900 dark:text-bone mt-2">
            {workOrders.filter(o => o.status === 'COMPLETED').length}
          </p>
          <p className="text-xs text-slate-500 dark:text-bone-400 mt-1">{t('executiveAudit.signedOrdersHint')}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 dark:text-bone-400 uppercase tracking-wider">{t('executiveAudit.auditedEquipment')}</span>
          <p className="tabular-nums text-3xl font-bold text-slate-900 dark:text-bone mt-2">{equipments.length}</p>
          <p className="text-xs text-slate-500 dark:text-bone-400 mt-1">{t('executiveAudit.auditedEquipmentHint')}</p>
        </div>
      </div>

      {/* Audit Log Trail & Evidence Inspection */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Traceability Audit Trail */}
        {canViewAudit && <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <h3 className="text-base font-semibold text-slate-900 dark:text-bone flex items-center gap-2 mb-4">
            <History className="w-4 h-4 text-purple-600 dark:text-purple-300" />
            {t('executiveAudit.trail')}
          </h3>
          <div className="space-y-3">
            {auditLogs.length === 0 ? (
              // An audit trail never shows sample entries (C-05/C-08).
              <p className="text-xs text-secondary">{t('common.noData')}</p>
            ) : (
              auditLogs.slice(0, 5).map(log => (
                <div key={log.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 text-xs flex items-center justify-between">
                  <div>
                    <span className="px-2 py-0.5 rounded font-mono font-semibold bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 mr-2">
                      {log.action ? t(`audit.actions.${log.action}`, { defaultValue: log.action }) : '—'}
                    </span>
                    <span className="text-slate-800 dark:text-bone-200 font-medium">
                      {log.table_name || '—'}{log.record_id != null ? ` #${log.record_id}` : ''}
                    </span>
                  </div>
                  <span className="text-slate-400">{formatTime(log.created_at)}</span>
                </div>
              ))
            )}
          </div>
        </div>}

        {/* Equipment Maintenance Life-cycle Preview */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-bone flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600 dark:text-blue-300" />
              {t('executiveAudit.assetRecords')}
            </h3>
            {canViewAudit && <button
              onClick={() => onNavigate('/audit')}
              className="text-xs text-purple-600 dark:text-purple-300 hover:text-purple-500 dark:hover:text-purple-200 font-medium"
            >
              {t('executiveAudit.viewAudit')}
            </button>}
          </div>

          <div className="space-y-3">
            {equipments.slice(0, 4).map(eq => (
              <div
                key={eq.id}
                className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 flex items-center justify-between"
              >
                <div>
                  <p className="font-semibold text-xs text-slate-900 dark:text-bone">{eq.code} - {eq.name}</p>
                  <p className="text-[11px] text-slate-500 dark:text-bone-400">{eq.location || t('common.noLocation')} • {t('executiveAudit.criticality', { level: t(`common.status.${eq.criticality}`, { defaultValue: eq.criticality }) })}</p>
                </div>
                <button
                  onClick={() => onNavigate(`/equipment?id=${eq.id}`)}
                  className="px-3 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium hover:bg-slate-50"
                >
                  {t('executiveAudit.viewRecord')}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
