import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Camera, ClipboardList, FileDown, ListChecks } from 'lucide-react';
import { equipmentApi, reportsApi } from '../../lib/api/services';
import { useApiErrorToast } from '../../lib/api/apiErrors';
import { useToast } from '../../app/providers/ToastProvider';
import { usePermissions } from '../../lib/auth/usePermissions';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorState, Spinner } from '../../components/ui/FeedbackStates';
import type { EquipmentHistory, EquipmentHistoryEvent, EquipmentHistoryFilters } from '../../types/domain';

const inputClass =
  'w-full rounded-lg border border-border-light bg-surface px-3 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40';

/**
 * Equipment history (C-12, RF-07 / HU-004): work orders and incidents as one timeline,
 * newest first, filtered by dates and type, exportable as a PDF report.
 */
export const EquipmentHistoryPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const equipmentId = Number(id);
  const { canRead } = usePermissions();
  const showApiError = useApiErrorToast();
  const { success } = useToast();
  const [filters, setFilters] = useState<EquipmentHistoryFilters>({});
  const [data, setData] = useState<EquipmentHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [exporting, setExporting] = useState(false);
  const request = useRef(0);

  const rangeInvalid = !!filters.date_from && !!filters.date_to && filters.date_from > filters.date_to;

  const load = useCallback(async () => {
    if (rangeInvalid) return;
    const current = ++request.current;
    setLoading(true);
    setFailed(false);
    try {
      const result = await equipmentApi.getHistory(equipmentId, filters);
      if (current === request.current) setData(result);
    } catch (err) {
      if (current !== request.current) return;
      setFailed(true);
      showApiError(err);
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, [equipmentId, filters, rangeInvalid, showApiError]);

  useEffect(() => {
    void load();
  }, [load]);

  const setFilter = (key: keyof EquipmentHistoryFilters, value: string) =>
    setFilters((prev) => {
      const next = { ...prev };
      if (value) (next as Record<string, string>)[key] = value;
      else delete next[key];
      return next;
    });

  const exportPdf = async () => {
    setExporting(true);
    try {
      const report = await reportsApi.generate({
        type: 'MAINTENANCE_REPORT',
        format: 'PDF',
        equipment_ids: [equipmentId],
        start_date: filters.date_from,
        end_date: filters.date_to,
      });
      await reportsApi.download(report.id);
      success(t('equipment.history.exported'));
    } catch (err) {
      showApiError(err);
    } finally {
      setExporting(false);
    }
  };

  const formatDate = (value: string) =>
    new Date(value).toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });

  const label = (group: 'status' | 'priority', value?: string | null) =>
    value ? t(`equipment.history.${group}.${value}`, { defaultValue: value }) : '';

  const renderEvent = (event: EquipmentHistoryEvent) => {
    const isOrder = event.kind === 'WORK_ORDER';
    return (
      <li
        key={`${event.kind}-${event.id}`}
        className="relative pl-8 pb-5 border-l border-border-light last:pb-0"
        data-testid="history-event"
      >
        <span
          className={`absolute -left-3 top-0 w-6 h-6 rounded-full flex items-center justify-center ${
            isOrder ? 'bg-primary/10 text-primary' : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
          }`}
          aria-hidden="true"
        >
          {isOrder ? <ClipboardList className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
        </span>
        <div className="rounded-xl border border-border-light bg-surface p-3 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <strong className="text-on-surface">
              {t(isOrder ? 'equipment.history.workOrder' : 'equipment.history.incident', { id: event.id })}
            </strong>
            <span className="px-2 py-0.5 rounded bg-surface-container-low text-[10px] font-semibold">
              {label('status', event.status)}
            </span>
            {event.priority && (
              <span className="px-2 py-0.5 rounded bg-surface-container-low text-[10px]">{label('priority', event.priority)}</span>
            )}
            <time className="ml-auto text-[11px] text-secondary tabular-nums" dateTime={event.occurred_at}>
              {formatDate(event.occurred_at)}
            </time>
          </div>
          <p className="text-xs text-on-surface-variant">{event.description || t('equipment.history.noDescription')}</p>
          {isOrder && (
            <p className="flex gap-4 text-[11px] text-secondary tabular-nums">
              <span className="flex items-center gap-1">
                <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
                {t('equipment.history.activities', { done: event.activities_completed, total: event.activities_total })}
              </span>
              <span className="flex items-center gap-1">
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                {t('equipment.history.evidences', { count: event.evidence_count })}
              </span>
            </p>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <Link to="/equipment" className="text-xs text-primary hover:underline flex items-center gap-1 mb-1">
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            {t('equipment.history.back')}
          </Link>
          <h1 className="text-3xl font-bold text-on-surface dark:text-white">{t('equipment.history.title')}</h1>
          {data && (
            <p className="text-xs text-on-surface-variant mt-1">
              {t('equipment.history.subtitle', { code: data.equipment.code, name: data.equipment.name })}
            </p>
          )}
        </div>
        {canRead('REPORTS') && (
          <Button
            variant="outline"
            onClick={exportPdf}
            disabled={exporting || rangeInvalid}
            isLoading={exporting}
            data-testid="history-export"
          >
            <FileDown className="w-4 h-4 mr-1.5" aria-hidden="true" />
            {exporting ? t('equipment.history.exporting') : t('equipment.history.export')}
          </Button>
        )}
      </div>

      <fieldset className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-4 rounded-xl border border-border-light bg-surface">
        <legend className="px-1 text-xs font-bold text-on-surface">{t('equipment.history.filters')}</legend>
        <label className="space-y-1 text-xs">
          <span className="font-semibold">{t('equipment.history.from')}</span>
          <input
            type="date"
            value={filters.date_from ?? ''}
            onChange={(e) => setFilter('date_from', e.target.value)}
            className={inputClass}
            data-testid="history-filter-from"
          />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-semibold">{t('equipment.history.to')}</span>
          <input
            type="date"
            value={filters.date_to ?? ''}
            min={filters.date_from}
            onChange={(e) => setFilter('date_to', e.target.value)}
            aria-invalid={rangeInvalid}
            aria-describedby={rangeInvalid ? 'history-range-error' : undefined}
            className={inputClass}
            data-testid="history-filter-to"
          />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-semibold">{t('equipment.history.type')}</span>
          <select
            value={filters.type ?? ''}
            onChange={(e) => setFilter('type', e.target.value)}
            className={inputClass}
            data-testid="history-filter-type"
          >
            <option value="">{t('equipment.history.allTypes')}</option>
            <option value="WORK_ORDER">{t('equipment.history.workOrders')}</option>
            <option value="INCIDENT">{t('equipment.history.incidents')}</option>
          </select>
        </label>
        <div className="flex items-end">
          <Button variant="ghost" onClick={() => setFilters({})} disabled={Object.keys(filters).length === 0}>
            {t('equipment.history.clear')}
          </Button>
        </div>
        {rangeInvalid && (
          <p id="history-range-error" role="alert" className="sm:col-span-4 text-xs text-red-700 dark:text-red-300" data-testid="history-range-error">
            {t('equipment.history.rangeError')}
          </p>
        )}
      </fieldset>

      {failed && !loading ? (
        <ErrorState onRetry={() => void load()} />
      ) : loading && !data ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : data && data.timeline.length === 0 ? (
        <div data-testid="history-empty">
          <EmptyState emoji="🗂️" title={t('equipment.history.empty')} description={t('equipment.history.emptyHint')} />
        </div>
      ) : (
        <ol className="ml-3 pt-1" aria-busy={loading} aria-label={t('equipment.history.title')}>
          {data?.timeline.map(renderEvent)}
        </ol>
      )}
    </div>
  );
};
