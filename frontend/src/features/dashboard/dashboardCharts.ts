import type { TFunction } from 'i18next';
import type { DashboardMetrics } from '../../types/domain';

export interface StatusSlice {
  name: string;
  value: number;
  color: string;
}

export interface TrendPoint {
  name: string;
  Completed: number;
  Scheduled: number;
}

/** Equipment/work status distribution from real metrics only (C-05: no placeholder values). */
export function buildStatusData(metrics: DashboardMetrics, t: TFunction): StatusSlice[] {
  return [
    { name: t('dashboard.statusOperational'), value: metrics.active_equipment ?? 0, color: '#22C55E' },
    { name: t('dashboard.statusMaintenance'), value: metrics.in_progress_work_orders ?? 0, color: '#F59E0B' },
    { name: t('dashboard.statusOutOfService'), value: metrics.open_incidents ?? 0, color: '#EF4444' },
  ];
}

/** Monthly trend as returned by the API; empty when the backend has no series (never synthesized). */
export function buildTrendData(metrics: DashboardMetrics): TrendPoint[] {
  const trends = (metrics as DashboardMetrics & { monthly_trends?: TrendPoint[] }).monthly_trends;
  return Array.isArray(trends) ? trends : [];
}
