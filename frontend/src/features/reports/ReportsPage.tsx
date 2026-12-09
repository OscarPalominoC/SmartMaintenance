import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { reportsApi } from '../../lib/api/services';
import { DashboardMetrics, ReportItem } from '../../types/domain';
import { useToast } from '../../app/providers/ToastProvider';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Spinner, EmptyState, ErrorState } from '../../components/ui/FeedbackStates';
import { formatDate, formatNumber, formatPercent } from '../../lib/utils/formatters';
import { GenerateReportModal } from './components/GenerateReportModal';
import { useReportDownloadErrorToast } from './downloadError';
import { useApiErrorToast } from '../../lib/api/apiErrors';
import { usePermissions } from '../../lib/auth/usePermissions';
import {
  BarChart3,
  Plus,
  Download,
  FileText,
  CheckCircle2,
  TrendingUp,
  CheckCircle,
  Clock,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import { useRowGuard } from '../../lib/ui/useSubmitGuard';
import { Pagination } from '../../components/ui/Pagination';
import { usePagination } from '../../lib/ui/usePagination';

export const ReportsPage: React.FC = () => {
  const { t } = useTranslation();
  // One download per report at a time: a second click is ignored (C-23).
  const rowGuard = useRowGuard<number>();
  const [loadError, setLoadError] = useState(false);
  const showApiError = useApiErrorToast();
  // Generating writes a report: REPORTS:write (mirrors the server, C-07).
  const canGenerate = usePermissions().canWrite('REPORTS');
  const [metricsError, setMetricsError] = useState(false);
  const [metricsLoaded, setMetricsLoaded] = useState(false);
  const [reports, setReports] = useState<ReportItem[]>([]);
  // 25 reports per page (C-24).
  const { page, pages, pageItems, setPage } = usePagination(reports);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [metrics, setMetrics] = useState<DashboardMetrics>({
    total_equipment: 0,
    active_equipment: 0,
    open_work_orders: 0,
    in_progress_work_orders: 0,
    completed_work_orders: 0,
    open_incidents: 0,
    overdue_maintenances: 0,
  });

  const { info } = useToast();
  const showDownloadError = useReportDownloadErrorToast();

  const loadReports = async () => {
    setLoadError(false);
    setIsLoading(true);
    try {
      const res = await reportsApi.getAll();
      setReports(res);
    } catch (err) {
      setLoadError(true);
      showApiError(err);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchMetrics = async () => {
    try {
      setMetricsError(false);
      setMetrics(await reportsApi.getDashboardMetrics());
      setMetricsLoaded(true);
    } catch (err) {
      // The list load reports a general outage (one outage -> one toast); the KPI cards
      // are replaced by an error state instead of showing zeros as real values.
      console.error('Report KPIs could not be loaded', err);
      setMetricsError(true);
    }
  };

  useEffect(() => {
    loadReports();
    fetchMetrics();
  }, []);

  const handleDownload = rowGuard.guard((r) => r.id, async (r: ReportItem) => {
    try {
      // Informational, not a success: the download may still fail (C-06).
      info(t('reports.downloading'), t('reports.downloadTitle'));
      await reportsApi.download(r.id);
    } catch (err) {
      showDownloadError(err);
    }
  });

  const handleExportPdf = () => {
    setIsModalOpen(true);
  };

  const handleReportGenerated = (newReport: ReportItem) => {
    setReports((prev) => [newReport, ...prev]);
  };

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-on-surface dark:text-bone flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-primary dark:text-brand-300" />
            {t('reports.title')}
          </h1>
          <p className="text-sm text-secondary mt-1">
            {t('reports.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canGenerate && (
          <>
          <Button
            data-testid="export-pdf-btn"
            variant="outline"
            size="sm"
            onClick={handleExportPdf}
          >
            {t('reports.exportPdf')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            {t('reports.generate')}
          </Button>
          </>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      {!metricsLoaded && !metricsError ? (
        <div data-testid="reports-kpi-loading" className="flex justify-center p-8">
          <Spinner size="lg" />
        </div>
      ) : metricsError ? (
        <div data-testid="reports-kpi-error">
          <ErrorState onRetry={fetchMetrics} />
        </div>
      ) : (() => {
        // Share of active equipment; availability and compliance come from the server (C-25).
        const uptimePct =
          metrics.total_equipment > 0
            ? Math.round((metrics.active_equipment / metrics.total_equipment) * 100)
            : 0;

        return (
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <div
              data-testid="kpi-total-equipment"
              className="bg-surface-container-lowest dark:bg-card-dark p-4 rounded-xl border border-border-light shadow-soft flex flex-col gap-2"
            >
              <span className="text-[11px] font-bold text-secondary uppercase">
                {t('reports.kpi.totalEquipment')}
              </span>
              <div className="tabular-nums text-2xl font-black text-on-surface dark:text-bone">
                {formatNumber(metrics.total_equipment)}
              </div>
              <span className="text-[11px] font-semibold text-success flex items-center gap-1">
                <TrendingUp className="w-3 h-3" />{' '}
                {t('dashboard.kpi.activeRate', { active: metrics.active_equipment, rate: uptimePct })}
              </span>
            </div>

            <div
              data-testid="kpi-availability"
              className="bg-surface-container-lowest dark:bg-card-dark p-4 rounded-xl border border-border-light shadow-soft flex flex-col gap-2"
            >
              <span className="text-[11px] font-bold text-secondary uppercase">
                {t('dashboard.kpi.availability')}
              </span>
              <div className="tabular-nums text-2xl font-black text-on-surface dark:text-bone">
                {formatPercent(metrics.availability)}
              </div>
              <span className="text-[11px] font-semibold text-success flex items-center gap-1">
                <CheckCircle className="w-3 h-3" />{' '}
                {metrics.availability == null
                  ? t('dashboard.kpi.noReliabilityData')
                  : t('dashboard.kpi.reliabilityDetail', {
                      mtbf: formatNumber(metrics.mtbf_hours),
                      mttr: formatNumber(metrics.mttr_hours),
                      days: metrics.reliability_window_days ?? 90,
                    })}
              </span>
            </div>

            <div
              data-testid="kpi-pending-maintenance"
              className="bg-surface-container-lowest dark:bg-card-dark p-4 rounded-xl border border-border-light shadow-soft flex flex-col gap-2"
            >
              <span className="text-[11px] font-bold text-secondary uppercase">
                {t('reports.kpi.openWorkOrders')}
              </span>
              <div className="tabular-nums text-2xl font-black text-on-surface dark:text-bone">
                {metrics.open_work_orders}
              </div>
              <span className="text-[11px] font-semibold text-error flex items-center gap-1">
                <Clock className="w-3 h-3" />{' '}
                {t('dashboard.kpi.urgentCount', { count: metrics.open_incidents })}
              </span>
            </div>

            <div
              data-testid="kpi-completed-wo"
              className="bg-surface-container-lowest dark:bg-card-dark p-4 rounded-xl border border-border-light shadow-soft flex flex-col gap-2"
            >
              <span className="text-[11px] font-bold text-secondary uppercase">
                {t('reports.kpi.completedWorkOrders')}
              </span>
              <div className="tabular-nums text-2xl font-black text-on-surface dark:text-bone">
                {metrics.completed_work_orders}
              </div>
              <span className="text-[11px] font-semibold text-success flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" />{' '}
                {t('dashboard.kpi.workOrdersBreakdown', {
                  inProgress: metrics.in_progress_work_orders,
                  open: metrics.open_work_orders,
                })}
              </span>
            </div>

            <div
              data-testid="kpi-critical-down"
              className="bg-surface-container-lowest dark:bg-card-dark p-4 rounded-xl border border-border-light shadow-soft flex flex-col gap-2"
            >
              <span className="text-[11px] font-bold text-secondary uppercase">
                {t('reports.kpi.criticalDown')}
              </span>
              <div className="tabular-nums text-2xl font-black text-error">{metrics.open_incidents}</div>
              <span className="text-[11px] font-semibold text-danger flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />{' '}
                {t('reports.kpi.overdueMaintenances', { count: metrics.overdue_maintenances })}
              </span>
            </div>

            <div
              data-testid="kpi-compliance"
              className="bg-surface-container-lowest dark:bg-card-dark p-4 rounded-xl border border-border-light shadow-soft flex flex-col gap-2"
            >
              <span className="text-[11px] font-bold text-secondary uppercase">
                {t('reports.kpi.compliance')}
              </span>
              <div className="tabular-nums text-2xl font-black text-primary dark:text-brand-300">
                {formatPercent(metrics.preventive_compliance_rate == null ? null : metrics.preventive_compliance_rate / 100)}
              </div>
              <span className="text-[11px] font-semibold text-secondary flex items-center gap-1">
                {t('reports.kpi.complianceSub')}
              </span>
            </div>
          </div>
        );
      })()}

      {/* Reports List */}
      {isLoading ? (
        <div className="flex justify-center p-12">
          <Spinner size="lg" />
        </div>
      ) : loadError ? (
        <ErrorState onRetry={loadReports} />
      ) : reports.length === 0 ? (
        <EmptyState title={t('common.noData')} emoji="📊" />
      ) : (
        <div className="bg-surface-container-lowest dark:bg-card-dark border border-border-light rounded-xl shadow-soft overflow-hidden">
          <div className="p-4 border-b border-border-light bg-surface-bright dark:bg-slate-900 font-semibold text-sm flex items-center justify-between">
            <span>{t('reports.recentReports')}</span>
            <span className="text-xs text-secondary font-normal">{t('reports.generatedCount', { count: reports.length })}</span>
          </div>
          <div className="divide-y divide-border-light">
            {pageItems.map((r) => {
              const fmt = r.format || (r.file_path.endsWith('.xlsx') ? 'XLSX' : r.file_path.endsWith('.csv') ? 'CSV' : 'PDF');
              return (
                <div
                  key={r.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-lg bg-surface-container-low text-primary dark:text-brand-300">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs font-bold text-on-surface dark:text-bone">
                          {r.type.replace(/_/g, ' ')}
                        </h4>
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${
                          fmt === 'PDF'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                            : fmt === 'XLSX'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                        }`}>
                          {fmt}
                        </span>
                      </div>
                      <p className="text-[11px] text-secondary mt-0.5">
                        {t('reports.period')}: {r.start_date ? formatDate(r.start_date) : t('reports.openStart')} ~ {r.end_date ? formatDate(r.end_date) : t('reports.openEnd')} • {t('reports.generated')}:{' '}
                        {formatDate(r.generated_at)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="success">{t('reports.completed')}</Badge>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleDownload(r)}
                      disabled={rowGuard.isBusy(r.id)}
                      className="flex items-center gap-1.5"
                    >
                      <Download className="w-4 h-4" />
                      {t('reports.download')}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
          <Pagination page={page} pages={pages} onChange={setPage} className="border-t border-border-light" />
        </div>
      )}

      {/* Advanced Professional Report Generation Modal */}
      <GenerateReportModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onReportGenerated={handleReportGenerated}
      />
    </div>
  );
};
