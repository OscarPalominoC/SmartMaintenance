import React, { useCallback, useState, useEffect } from 'react';
import { ErrorState } from '../../components/ui/FeedbackStates';
import { useTranslation } from 'react-i18next';
import { formatNumber, enumLabel } from '../../lib/utils/formatters';
import { WorkOrder, User, DashboardMetrics } from '../../types/domain';
import { usersApi } from '../../lib/api/services';
import {
  Wrench,
  Users,
  Kanban,
  Clock,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Plus,
  PlayCircle,
  Eye,
  RefreshCw
} from 'lucide-react';

interface WorkshopLeadDashboardProps {
  metrics: DashboardMetrics;
  workOrders: WorkOrder[];
  technicians: User[];
  onNavigate: (path: string) => void;
  onCreateWorkOrder: () => void;
}

export const WorkshopLeadDashboard: React.FC<WorkshopLeadDashboardProps> = ({
  metrics,
  workOrders,
  technicians,
  onNavigate,
  onCreateWorkOrder,
}) => {
  const { t } = useTranslation();
  const [techWorkload, setTechWorkload] = useState<Array<{ user_id: number; name: string; email: string; active_orders: number; is_available: boolean }>>([]);
  // The workload comes from the server only (C-25): a failure shows an error with retry,
  // never a figure recomputed from the work orders this page happened to load.
  const [workloadError, setWorkloadError] = useState(false);

  const loadWorkload = useCallback(async () => {
    setWorkloadError(false);
    try {
      setTechWorkload(await usersApi.getTechniciansWorkload());
    } catch {
      setTechWorkload([]);
      setWorkloadError(true);
    }
  }, []);

  useEffect(() => {
    loadWorkload();
  }, [loadWorkload, technicians]);

  const pendingOrders = workOrders.filter(o => o.status === 'OPEN');
  const assignedOrders = workOrders.filter(o => o.status === 'ASSIGNED');
  const inProgressOrders = workOrders.filter(o => o.status === 'IN_PROGRESS');
  const inReviewOrders = workOrders.filter(o => o.status === 'IN_REVIEW');
  const completedOrders = workOrders.filter(o => o.status === 'COMPLETED');

  return (
    <div className="space-y-6" data-testid="workshop-dashboard">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 text-bone p-6 shadow-md relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-semibold uppercase tracking-wider mb-2 border border-amber-400/30">
              <Wrench className="w-3.5 h-3.5" />
              {t('roles.workshopManager')}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{t('workshop.title')}</h1>
            <p className="text-slate-300 text-sm mt-1">{t('workshop.subtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => onNavigate('/work-orders?view=kanban')}
              className="px-4 py-2 bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl text-sm font-medium transition backdrop-blur-sm flex items-center gap-2"
            >
              <Kanban className="w-4 h-4" />
              {t('workshop.kanbanView')}
            </button>
            <button
              onClick={onCreateWorkOrder}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded-xl text-sm font-medium shadow-sm transition flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              {t('nav.newWorkOrder')}
            </button>
          </div>
        </div>
      </div>

      {/* Orders Lifecycle Pipeline Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div
          onClick={() => onNavigate('/work-orders?status=OPEN')}
          className="rounded-2xl border border-blue-200 dark:border-blue-900/40 bg-blue-50/50 dark:bg-blue-950/20 p-4 cursor-pointer hover:shadow-md transition"
        >
          <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider">{t('workshop.kpi.pending')}</span>
          <p className="tabular-nums text-2xl font-bold text-slate-900 dark:text-bone mt-2">{pendingOrders.length}</p>
          <p className="text-[11px] text-slate-500 dark:text-bone-400 mt-1">{t('workshop.kpi.pendingHint')}</p>
        </div>

        <div
          onClick={() => onNavigate('/work-orders?status=ASSIGNED')}
          className="rounded-2xl border border-amber-200 dark:border-amber-900/40 bg-amber-50/50 dark:bg-amber-950/20 p-4 cursor-pointer hover:shadow-md transition"
        >
          <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wider">{t('workshop.kpi.assigned')}</span>
          <p className="tabular-nums text-2xl font-bold text-slate-900 dark:text-bone mt-2">{assignedOrders.length}</p>
          <p className="text-[11px] text-slate-500 dark:text-bone-400 mt-1">{t('workshop.kpi.assignedHint')}</p>
        </div>

        <div
          onClick={() => onNavigate('/work-orders?status=IN_PROGRESS')}
          className="rounded-2xl border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 cursor-pointer hover:shadow-md transition"
        >
          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">{t('workshop.kpi.inProgress')}</span>
          <p className="tabular-nums text-2xl font-bold text-slate-900 dark:text-bone mt-2">{inProgressOrders.length}</p>
          <p className="text-[11px] text-slate-500 dark:text-bone-400 mt-1">{t('workshop.kpi.inProgressField')}</p>
        </div>

        <div
          onClick={() => onNavigate('/work-orders?status=IN_REVIEW')}
          className="rounded-2xl border border-purple-200 dark:border-purple-900/40 bg-purple-50/50 dark:bg-purple-950/20 p-4 cursor-pointer hover:shadow-md transition"
        >
          <span className="text-xs font-semibold text-purple-600 dark:text-purple-400 uppercase tracking-wider">{t('common.inReview')}</span>
          <p className="tabular-nums text-2xl font-bold text-slate-900 dark:text-bone mt-2">{inReviewOrders.length}</p>
          <p className="text-[11px] text-purple-600 dark:text-purple-400 mt-1 font-medium">{t('workshop.kpi.inProgressHint')}</p>
        </div>

        <div
          onClick={() => onNavigate('/work-orders?status=COMPLETED')}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 cursor-pointer hover:shadow-md transition"
        >
          <span className="text-xs font-semibold text-slate-500 dark:text-bone-400 uppercase tracking-wider">{t('workshop.kpi.completed')}</span>
          <p className="tabular-nums text-2xl font-bold text-slate-900 dark:text-bone mt-2">{completedOrders.length}</p>
          <p className="text-[11px] text-slate-500 dark:text-bone-400 mt-1">{t('workshop.kpi.completedHint')}</p>
        </div>
      </div>

      {/* Main Grid: Technicians Workload + Active Orders Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Technicians Availability & Workload List */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-bone flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600 dark:text-blue-300" />
              {t('workshop.techWorkload')}
            </h3>
            <button
              onClick={() => onNavigate('/personnel')}
              className="text-xs text-blue-600 dark:text-blue-300 hover:text-blue-500 dark:hover:text-blue-200 font-medium"
            >
              {t('workshop.manage')}
            </button>
          </div>

          <div className="space-y-3" data-testid="tech-workload-list">
            {workloadError ? (
              <div data-testid="workload-error">
                <ErrorState onRetry={loadWorkload} />
              </div>
            ) : techWorkload.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">{t('workshop.noTechnicians')}</p>
            ) : (
              techWorkload.map(tech => (
                <div
                  key={tech.user_id}
                  className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 flex items-center justify-between"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-bone">{tech.name}</p>
                    <p className="text-xs text-slate-500 dark:text-bone-400">{tech.email}</p>
                  </div>
                  <div className="text-right">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                      tech.is_available
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400'
                    }`}>
                      {tech.is_available ? t('workshop.available') : t('workshop.busy')}
                    </span>
                    <p className="text-[11px] text-slate-500 dark:text-bone-400 mt-1">
                      {tech.active_orders} {t('workshop.activeOrders')}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Priority Work Orders Ready for Supervision / Review */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-bone flex items-center gap-2">
              <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-300" />
              {t('workshop.todayAndReview')}
            </h3>
            <button
              onClick={() => onNavigate('/work-orders')}
              className="text-xs text-blue-600 dark:text-blue-300 hover:text-blue-500 dark:hover:text-blue-200 font-medium flex items-center gap-1"
            >
              Ver todas <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2.5">
            {workOrders.slice(0, 5).map(wo => (
              <div
                key={wo.id}
                className="p-3.5 rounded-xl border border-slate-100 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 bg-slate-50/40 dark:bg-slate-800/30 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <div className={`p-2 rounded-lg mt-0.5 ${
                    wo.priority === 'CRITICAL' || wo.priority === 'HIGH' ? 'bg-red-100 text-red-700 dark:text-red-300 dark:bg-red-950/40' :
                    wo.priority === 'MEDIUM' ? 'bg-amber-100 text-amber-700 dark:text-amber-300 dark:bg-amber-950/40' :
                    'bg-slate-100 text-slate-700 dark:text-bone-200 dark:bg-slate-800'
                  }`}>
                    <Wrench className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-slate-900 dark:text-bone">OT #{wo.id}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-bone-300">
                        {enumLabel(wo.status)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-bone-400 mt-0.5 line-clamp-1">
                      {wo.description || t('dashboard.noDescription')}
                    </p>
                    {wo.estimated_hours && (
                      <p className="text-[11px] text-slate-500 dark:text-bone-400 mt-0.5">
                        {t('workshop.estimatedTime', { hours: formatNumber(wo.estimated_hours) })}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center">
                  <button
                    onClick={() => onNavigate(`/work-orders?id=${wo.id}`)}
                    className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/40 text-xs font-semibold transition"
                  >
                    {t('workshop.supervise')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
