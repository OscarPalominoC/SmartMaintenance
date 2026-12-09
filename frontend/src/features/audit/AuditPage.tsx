import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { auditApi, reportsApi } from '../../lib/api/services';
import { AuditAction, AuditLog } from '../../types/domain';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Spinner, EmptyState, ErrorState } from '../../components/ui/FeedbackStates';
import { useApiErrorToast } from '../../lib/api/apiErrors';
import { formatDateTime } from '../../lib/utils/formatters';
import { ShieldCheck, Download, Search } from 'lucide-react';
import { useSubmitGuard } from '../../lib/ui/useSubmitGuard';
import { Pagination } from '../../components/ui/Pagination';

const AUDIT_PAGE_SIZE = 50;

type BadgeVariant = 'success' | 'warning' | 'info' | 'danger';

// Sensitive actions (C-08) stand out from routine data changes.
const ACTION_VARIANT: Partial<Record<AuditAction, BadgeVariant>> = {
  INSERT: 'success',
  UPDATE: 'warning',
  DELETE: 'danger',
  PERMISSION_CHANGE: 'danger',
  DEACTIVATE: 'danger',
  REACTIVATE: 'danger',
  DOWNLOAD: 'warning',
  STATUS_CHANGE: 'warning',
};

export const AuditPage: React.FC = () => {
  const { t } = useTranslation();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loadError, setLoadError] = useState(false);
  const showApiError = useApiErrorToast();
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const { busy: exporting, guard } = useSubmitGuard();

  // The export is the server's audit package report (C-23): named by the server,
  // scoped to the company and itself recorded in the audit log. One at a time.
  const handleExport = guard(async () => {
    try {
      const report = await reportsApi.generate({ type: 'AUDIT_PACKAGE', format: 'PDF' });
      await reportsApi.download(report.id);
    } catch (err) {
      showApiError(err);
    }
  });

  // The log grows without bound: it is paged on the server, newest first (C-24).
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);

  const loadLogs = useCallback(async () => {
    setIsLoading(true);
    setLoadError(false);
    try {
      const result = await auditApi.getPage(page, AUDIT_PAGE_SIZE);
      setLogs(result.data);
      setPages(result.meta.pages);
    } catch (err) {
      setLoadError(true);
      showApiError(err);
    } finally {
      setIsLoading(false);
    }
  }, [showApiError, page]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const actionLabel = (action: AuditAction | null) =>
    action ? t(`audit.actions.${action}`, { defaultValue: action }) : '—';

  const term = searchTerm.trim().toLowerCase();
  const filteredLogs = logs.filter((l) =>
    [l.action, actionLabel(l.action), l.table_name, l.details, l.ip, l.request_id].some(
      (value) => !!value && value.toLowerCase().includes(term),
    ),
  );

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-on-surface dark:text-bone flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-primary dark:text-brand-300" />
            {t('audit.title')}
          </h1>
          <p className="text-sm text-secondary mt-1">
            {t('audit.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t('audit.searchPlaceholder')}
              className="pl-9 pr-3 py-1.5 bg-surface-container-low border border-border-light rounded-lg text-xs w-60 focus:ring-2 focus:ring-primary focus:outline-none"
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => handleExport()}
            isLoading={exporting}
            data-testid="audit-export-btn"
            className="flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            {t('audit.exportLog')}
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center p-12">
          <Spinner size="lg" />
        </div>
      ) : loadError ? (
        <ErrorState onRetry={loadLogs} />
      ) : filteredLogs.length === 0 ? (
        <EmptyState title={t('common.noData')} emoji="🛡️" />
      ) : (
        <div className="bg-surface-container-lowest dark:bg-card-dark border border-border-light rounded-xl shadow-soft overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-container-low dark:bg-slate-900 border-b border-border-light text-secondary font-semibold uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">{t('audit.table.event')}</th>
                  <th className="py-3 px-4">{t('audit.table.action')}</th>
                  <th className="py-3 px-4">{t('audit.table.module')}</th>
                  <th className="py-3 px-4">{t('audit.table.recordId')}</th>
                  <th className="py-3 px-4">{t('audit.table.details')}</th>
                  <th className="py-3 px-4">{t('audit.table.ipAddress')}</th>
                  <th className="py-3 px-4">{t('audit.table.timestamp')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-light">
                {filteredLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4 font-mono text-primary dark:text-brand-300 font-bold">#{l.id}</td>
                    <td className="py-3 px-4">
                      <Badge variant={(l.action && ACTION_VARIANT[l.action]) || 'info'}>
                        {actionLabel(l.action)}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 font-medium text-on-surface dark:text-bone">{l.table_name || '—'}</td>
                    <td className="py-3 px-4 font-mono text-secondary">{l.record_id ?? '—'}</td>
                    <td className="py-3 px-4 text-secondary break-words max-w-xs">
                      <div>{l.details || '—'}</div>
                      {l.request_id && (
                        <div className="mt-0.5 text-[10px] text-outline">
                          {t('audit.table.requestId')} <span className="font-mono">{l.request_id}</span>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-secondary">{l.ip || '—'}</td>
                    <td className="py-3 px-4 text-secondary">{formatDateTime(l.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {!isLoading && !loadError && <Pagination page={page} pages={pages} onChange={setPage} />}
    </div>
  );
};
