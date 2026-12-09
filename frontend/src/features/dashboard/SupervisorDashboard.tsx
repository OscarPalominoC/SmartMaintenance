import React from 'react';
import { useTranslation } from 'react-i18next';
import { DashboardMetrics, Equipment, WorkOrder, Incident } from '../../types/domain';
import {
  ShieldCheck,
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Wrench,
  TrendingUp,
  AlertCircle,
  ChevronRight,
  Gauge
} from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { formatDate, formatNumber, formatPercent, enumLabel } from '../../lib/utils/formatters';
import { useNextMaintenance } from './useNextMaintenance';

interface SupervisorDashboardProps {
  metrics: DashboardMetrics;
  equipments: Equipment[];
  workOrders: WorkOrder[];
  incidents: Incident[];
  onNavigate: (path: string) => void;
}

export const SupervisorDashboard: React.FC<SupervisorDashboardProps> = ({
  metrics,
  equipments,
  workOrders,
  incidents,
  onNavigate,
}) => {
  const { t } = useTranslation();
  const nextByEquipment = useNextMaintenance();

  const operationalCount = metrics.operational_equipment ?? equipments.filter(e => e.status === 'ACTIVE').length;
  const inMaintCount = metrics.in_maintenance_equipment ?? equipments.filter(e => e.status === 'MAINTENANCE').length;
  const outOfServiceCount = metrics.out_of_service_equipment ?? equipments.filter(e => e.status === 'OUT_OF_SERVICE').length;
  const totalCount = metrics.total_equipment || equipments.length || 1;

  // Server KPIs (C-25): null means "no data" and is shown as "—", never a placeholder.
  const complianceRate = metrics.preventive_compliance_rate ?? null;
  const mttr = metrics.mttr_hours ?? null;

  const statusPieData = [
    { name: t('supervisor.operating'), value: operationalCount, color: '#10B981' },
    { name: t('supervisor.inMaint'), value: inMaintCount, color: '#F59E0B' },
    { name: t('supervisor.outOfService'), value: outOfServiceCount, color: '#EF4444' },
  ];

  return (
    <div className="space-y-6" data-testid="supervisor-dashboard">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-bone p-6 shadow-md relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 text-blue-300 text-xs font-semibold uppercase tracking-wider mb-2 border border-blue-400/30">
              <ShieldCheck className="w-3.5 h-3.5" />
              {t('roles.supervisor')}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{t('supervisor.title')}</h1>
            <p className="text-blue-200 text-sm mt-1">{t('supervisor.subtitle')}</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => onNavigate('/reports')}
              className="px-4 py-2 bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl text-sm font-medium transition backdrop-blur-sm"
            >
              {t('executiveAudit.exportAudit')}
            </button>
            <button
              onClick={() => onNavigate('/work-orders')}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded-xl text-sm font-medium shadow-sm transition"
            >
              {t('nav.workOrders')}
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Compliance Gauge Card */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-bone-400 uppercase tracking-wider">
              {t('supervisor.complianceRate')}
            </span>
            <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300">
              <Gauge className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="tabular-nums text-3xl font-bold text-slate-900 dark:text-bone" data-testid="kpi-compliance">
              {formatPercent(complianceRate == null ? null : complianceRate / 100)}
            </span>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full mt-3 overflow-hidden">
            <div className="bg-emerald-500 h-full rounded-full transition-all" style={{ width: `${complianceRate ?? 0}%` }} />
          </div>
        </div>

        {/* Operating Assets */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-bone-400 uppercase tracking-wider">
              {t('supervisor.operating')}
            </span>
            <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="tabular-nums text-3xl font-bold text-slate-900 dark:text-bone">
              {operationalCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-bone-400">/ {totalCount} {t('nav.equipment').toLowerCase()}</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-bone-400 mt-3" data-testid="kpi-plant-availability">
            {t('supervisor.plantAvailability', { value: formatPercent(metrics.availability) })}
          </p>
        </div>

        {/* MTTR */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-bone-400 uppercase tracking-wider">
              {t('supervisor.mttr')}
            </span>
            <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-300">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="tabular-nums text-3xl font-bold text-slate-900 dark:text-bone" data-testid="kpi-mttr">
              {mttr == null ? formatNumber(null) : t('supervisor.hoursValue', { value: formatNumber(mttr) })}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-bone-400 mt-3">
            {t('supervisor.mttrHint')}
          </p>
        </div>

        {/* Open Incidents & Overdue */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-bone-400 uppercase tracking-wider">
              {t('nav.alerts')}
            </span>
            <div className="p-2 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-300">
              <AlertCircle className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="tabular-nums text-3xl font-bold text-red-600 dark:text-red-400">
              {metrics.open_incidents}
            </span>
            <span className="text-xs text-slate-500 dark:text-bone-400">{t('supervisor.openIncidents')}</span>
          </div>
          <p className="text-xs text-red-500 font-medium mt-3">
            {t('supervisor.overdueCount', { count: metrics.overdue_maintenances })}
          </p>
        </div>
      </div>

      {/* Main Grid: Operational Status Breakdown + Equipment Criticality */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Status Donut Chart */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <h3 className="text-base font-semibold text-slate-900 dark:text-bone mb-4">
            {t('supervisor.equipmentStatus')}
          </h3>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={statusPieData} dataKey="value" nameKey="name" innerRadius={45} outerRadius={70} paddingAngle={4}>
                  {statusPieData.map((entry, idx) => (
                    <Cell key={`cell-${idx}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4 space-y-2">
            {statusPieData.map(s => (
              <div key={s.name} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                  <span className="text-slate-600 dark:text-bone-400">{s.name}</span>
                </div>
                <span className="font-semibold text-slate-900 dark:text-bone">{s.value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* High Criticality Assets Table */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-bone">
              {t('supervisor.criticalAssets')}
            </h3>
            <button
              onClick={() => onNavigate('/equipment')}
              className="text-xs text-blue-600 dark:text-blue-300 hover:text-blue-500 dark:hover:text-blue-200 font-medium flex items-center gap-1"
            >
              {t('common.viewDetails')} <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-bone-400 uppercase tracking-wider">
                <tr>
                  <th className="pb-3 font-semibold">Código / Equipo</th>
                  <th className="pb-3 font-semibold">{t('supervisor.table.location')}</th>
                  <th className="pb-3 font-semibold">{t('supervisor.table.criticality')}</th>
                  <th className="pb-3 font-semibold">{t('supervisor.table.status')}</th>
                  <th className="pb-3 font-semibold text-right">{t('supervisor.table.nextMaintenance')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {equipments.slice(0, 5).map(eq => (
                  <tr key={eq.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                    <td className="py-3">
                      <p className="font-semibold text-slate-900 dark:text-bone">{eq.code}</p>
                      <p className="text-slate-500 dark:text-bone-400">{eq.name}</p>
                    </td>
                    <td className="py-3 text-slate-600 dark:text-bone-400">{eq.location || t('common.noLocation')}</td>
                    <td className="py-3">
                      <span className={`px-2 py-0.5 rounded-full font-medium ${
                        eq.criticality === 'HIGH' ? 'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-400' :
                        eq.criticality === 'MEDIUM' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400' :
                        'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-bone-300'
                      }`}>
                        {enumLabel(eq.criticality)}
                      </span>
                    </td>
                    <td className="py-3">
                      <span className={`px-2 py-0.5 rounded-full font-medium ${
                        eq.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400' :
                        eq.status === 'MAINTENANCE' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400' :
                        'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-400'
                      }`}>
                        {enumLabel(eq.status)}
                      </span>
                    </td>
                    <td className="py-3 text-right text-slate-600 dark:text-bone-400" data-testid={`supervisor-next-${eq.id}`}>
                      {nextByEquipment.has(eq.id) ? formatDate(nextByEquipment.get(eq.id) as string) : t('operator.nextStopNone')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
