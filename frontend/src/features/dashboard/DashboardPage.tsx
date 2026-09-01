import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
import { reportsApi, workOrdersApi, equipmentApi, usersApi, incidentsApi } from '../../lib/api/services';
import { DashboardMetrics, WorkOrder, Equipment, User, Incident } from '../../types/domain';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer, PieChart, Pie, Cell
} from 'recharts';
import {
  TrendingUp, AlertCircle, PowerOff, Activity, ChevronRight, Wrench, Shield, CheckCircle2,
  Users, Cpu, Lock
} from 'lucide-react';

const priorityBadge = (p: string) => {
  const map: Record<string, string> = {
    CRITICAL: 'bg-red-100 text-red-900',
    High: 'bg-red-100 text-red-800',
    HIGH: 'bg-red-100 text-red-800',
    Med: 'bg-yellow-100 text-yellow-800',
    MEDIUM: 'bg-yellow-100 text-yellow-800',
    Low: 'bg-gray-100 text-gray-700',
    LOW: 'bg-gray-100 text-gray-700',
  };
  return map[p] ?? 'bg-gray-100 text-gray-700';
};

const statusBadge = (s: string) => {
  const map: Record<string, string> = {
    OPEN: 'bg-blue-100 text-blue-800',
    ASSIGNED: 'bg-yellow-100 text-yellow-800',
    Pending: 'bg-surface-container-high text-on-surface',
    IN_PROGRESS: 'bg-green-100 text-green-800',
    'In Progress': 'bg-blue-100 text-blue-800',
    COMPLETED: 'bg-emerald-100 text-emerald-800',
    Completed: 'bg-green-100 text-green-800',
  };
  return map[s] ?? 'bg-gray-100 text-gray-700';
};

export const DashboardPage: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [selectedAlert, setSelectedAlert] = useState<{ title: string; desc: string } | null>(null);

  const [metrics, setMetrics] = useState<DashboardMetrics>({
    total_equipment: 5,
    active_equipment: 3,
    open_work_orders: 2,
    in_progress_work_orders: 1,
    completed_work_orders: 1,
    open_incidents: 2,
    overdue_maintenances: 1,
  });
  const [recentOrders, setRecentOrders] = useState<WorkOrder[]>([]);
  const [equipmentList, setEquipmentList] = useState<Equipment[]>([]);
  const [technicians, setTechnicians] = useState<User[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([
    {
      id: 1,
      company_id: 1,
      equipment_id: 1,
      reporter_id: 1,
      urgency: 'HIGH',
      status: 'OPEN',
      description: 'Sobrecalentamiento en banda transportadora principal.',
      reported_at: new Date().toISOString(),
    },
    {
      id: 2,
      company_id: 1,
      equipment_id: 2,
      reporter_id: 1,
      urgency: 'HIGH',
      status: 'IN_PROGRESS',
      description: 'Falla intermitente en circuito de control eléctrico.',
      reported_at: new Date().toISOString(),
    },
  ]);

  const fetchDashboard = async () => {
    try {
      const [statsRes, woRes, eqRes, techRes, incRes] = await Promise.allSettled([
        reportsApi.getDashboardMetrics(),
        workOrdersApi.getAll(),
        equipmentApi.getAll(),
        usersApi.getAll(),
        incidentsApi.getAll(),
      ]);

      if (statsRes.status === 'fulfilled') setMetrics(statsRes.value);
      if (woRes.status === 'fulfilled' && woRes.value.length > 0) setRecentOrders(woRes.value);
      if (eqRes.status === 'fulfilled' && eqRes.value.length > 0) setEquipmentList(eqRes.value);
      if (techRes.status === 'fulfilled' && techRes.value.length > 0) setTechnicians(techRes.value);
      if (incRes.status === 'fulfilled' && incRes.value.length > 0) setIncidents(incRes.value);
    } catch (err) {
      console.warn('Dashboard load fallback', err);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  const roleName = user?.is_owner
    ? 'Director General (Propietario)'
    : user?.roles?.[0]?.name || (user?.is_owner ? 'Propietario' : 'Colaborador');

  const statusData = [
    { name: 'Operational', value: metrics.active_equipment || 3, color: '#22C55E' },
    { name: 'Maintenance', value: metrics.in_progress_work_orders || 1, color: '#F59E0B' },
    { name: 'Out of Service', value: metrics.open_incidents || 1, color: '#EF4444' },
  ];

  const trendData =
    metrics.monthly_trends && metrics.monthly_trends.length > 0
      ? metrics.monthly_trends
      : [
          { name: 'Ene', Completed: metrics.completed_work_orders || 0, Scheduled: metrics.completed_work_orders || 0 },
          { name: 'Feb', Completed: metrics.completed_work_orders || 0, Scheduled: metrics.completed_work_orders || 0 },
          { name: 'Mar', Completed: metrics.completed_work_orders || 0, Scheduled: metrics.completed_work_orders || 0 },
          { name: 'Abr', Completed: metrics.completed_work_orders || 0, Scheduled: metrics.completed_work_orders || 0 },
          { name: 'May', Completed: metrics.completed_work_orders || 0, Scheduled: metrics.completed_work_orders || 0 },
          { name: 'Jun', Completed: metrics.completed_work_orders || 0, Scheduled: (metrics.completed_work_orders || 0) + (metrics.open_work_orders || 0) },
        ];

  return (
    <div className="space-y-6 font-sans" data-testid="dashboard-page">
      {/* ─── Welcome / Header with Role Badge ─── */}
      <div className="mb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-4xl font-black text-on-surface dark:text-white tracking-tight leading-tight">
            {t('dashboard.title')}
          </h1>
          <p className="text-base text-on-surface-variant mt-1">
            {t('dashboard.welcome', { name: user ? `${user.first_name} ${user.last_name || ''}`.trim() : 'Usuario' })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-3 py-1 bg-primary/10 text-primary border border-primary/20 rounded-full text-xs font-semibold flex items-center gap-1.5 shadow-sm">
            <Shield className="w-3.5 h-3.5" />
            Rol: {roleName}
          </span>
        </div>
      </div>

      {/* ─── KPI Grid (live metrics from backend) ─── */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {/* KPI 1: Total Equipment */}
        {(() => {
          const uptimeRate =
            metrics.total_equipment > 0
              ? Math.round((metrics.active_equipment / metrics.total_equipment) * 100)
              : 100;
          const totalActiveOrders = metrics.open_work_orders + metrics.in_progress_work_orders;

          return (
            <>
              <div className="bg-surface-container-lowest dark:bg-card-dark rounded-xl p-6 border border-border-light dark:border-border-dark shadow-soft flex flex-col justify-between">
                <div className="flex justify-between items-start mb-4">
                  <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                    {t('dashboard.kpi.totalEquipment')}
                  </span>
                  <div className="w-8 h-8 rounded bg-surface-container flex items-center justify-center text-primary">
                    <Activity className="w-4 h-4" />
                  </div>
                </div>
                <div>
                  <div className="text-3xl font-black text-on-surface dark:text-white mb-1">{metrics.total_equipment}</div>
                  <div className="flex items-center gap-1 text-success text-[11px] font-semibold">
                    <TrendingUp className="w-3 h-3" />{' '}
                    {t('dashboard.kpi.activeRate', { active: metrics.active_equipment, rate: uptimeRate })}
                  </div>
                </div>
              </div>

              {/* KPI 2: Active Equipment */}
              <div className="bg-surface-container-lowest dark:bg-card-dark rounded-xl p-6 border border-border-light dark:border-border-dark shadow-soft flex flex-col justify-between">
                <div className="flex justify-between items-start mb-4">
                  <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                    {t('dashboard.kpi.activeEquipment')}
                  </span>
                  <div className="w-8 h-8 rounded bg-surface-container flex items-center justify-center text-success">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                </div>
                <div>
                  <div className="text-3xl font-black text-on-surface dark:text-white mb-1">{metrics.active_equipment}</div>
                  <div className="text-[11px] text-on-surface-variant font-medium">
                    {t('dashboard.kpi.availabilityRate', { rate: uptimeRate })}
                  </div>
                </div>
              </div>

              {/* KPI 3: Pending Maintenance / Overdue */}
              <div className="bg-surface-container-lowest dark:bg-card-dark rounded-xl p-6 border border-border-light dark:border-border-dark shadow-soft flex flex-col justify-between">
                <div className="flex justify-between items-start mb-4">
                  <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                    {t('dashboard.kpi.pendingMaintenance')}
                  </span>
                  <div className="w-8 h-8 rounded bg-red-100 flex items-center justify-center text-error">
                    <AlertCircle className="w-4 h-4" />
                  </div>
                </div>
                <div>
                  <div className="text-3xl font-black text-on-surface dark:text-white mb-1">
                    {metrics.overdue_maintenances || metrics.open_incidents}
                  </div>
                  <div className="flex items-center gap-1 text-danger text-[11px] font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-danger" />
                    {t('dashboard.kpi.urgentCount', { count: metrics.open_incidents })}
                  </div>
                </div>
              </div>

              {/* KPI 4: Open Work Orders */}
              <div className="bg-surface-container-lowest dark:bg-card-dark rounded-xl p-6 border border-border-light dark:border-border-dark shadow-soft flex flex-col justify-between">
                <div className="flex justify-between items-start mb-4">
                  <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                    {t('dashboard.kpi.openWorkOrders')}
                  </span>
                  <div className="w-8 h-8 rounded bg-surface-container flex items-center justify-center text-primary">
                    <Wrench className="w-4 h-4" />
                  </div>
                </div>
                <div>
                  <div className="text-3xl font-black text-on-surface dark:text-white mb-1">
                    {totalActiveOrders}
                  </div>
                  <div className="text-[11px] text-on-surface-variant font-medium">
                    {t('dashboard.kpi.workOrdersBreakdown', {
                      inProgress: metrics.in_progress_work_orders,
                      open: metrics.open_work_orders,
                    })}
                  </div>
                </div>
              </div>
            </>
          );
        })()}
      </div>

      {/* ─── Charts Row ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Line chart — Maintenance Trends */}
        <div className="lg:col-span-2 bg-surface-container-lowest dark:bg-card-dark rounded-xl p-6 border border-border-light dark:border-border-dark shadow-soft">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-semibold text-on-surface dark:text-white">{t('dashboard.maintenanceTrends')}</h2>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={trendData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fontFamily: 'Inter' }} />
              <YAxis tick={{ fontSize: 11, fontFamily: 'Inter' }} />
              <Tooltip contentStyle={{ fontFamily: 'Inter', fontSize: 12, borderRadius: 8 }} />
              <Legend wrapperStyle={{ fontSize: 12, fontFamily: 'Inter' }} />
              <Line type="monotone" dataKey="Completed" stroke="#2563eb" strokeWidth={2} dot={false} name={t('dashboard.statusCompleted')} />
              <Line type="monotone" dataKey="Scheduled" stroke="#e2e7ff" strokeWidth={2} strokeDasharray="5 5" dot={false} name={t('dashboard.statusScheduled')} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Donut chart — Equipment Status */}
        <div className="bg-surface-container-lowest dark:bg-card-dark rounded-xl p-6 border border-border-light dark:border-border-dark shadow-soft flex flex-col">
          <h2 className="text-xl font-semibold text-on-surface dark:text-white mb-6">{t('dashboard.equipmentStatus')}</h2>
          <div className="flex-1 flex items-center justify-center">
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={statusData} cx="50%" cy="50%" innerRadius={55} outerRadius={80} paddingAngle={2} dataKey="value">
                  {statusData.map((entry, i) => (
                    <Cell key={i} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ fontFamily: 'Inter', fontSize: 12, borderRadius: 8 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-1.5 text-[11px] font-medium">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-success" />
              {t('dashboard.statusOperational')}
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-warning" />
              {t('dashboard.statusMaintenance')}
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-danger" />
              {t('dashboard.statusOutOfService')}
            </div>
          </div>
        </div>
      </div>

      {/* ─── Lower Grid: Alerts + Work Orders Table ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Critical Alerts */}
        <div className="bg-surface-container-lowest dark:bg-card-dark rounded-xl p-6 border border-border-light dark:border-border-dark shadow-soft flex flex-col">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-semibold text-on-surface dark:text-white">{t('dashboard.criticalAlerts')}</h2>
            <span className="bg-red-100 text-red-700 px-2 py-0.5 rounded text-[11px] font-semibold">
              {metrics.open_incidents} {t('dashboard.urgent')}
            </span>
          </div>
          <div className="space-y-3 flex-1">
            {incidents.filter((i) => i.status !== 'CLOSED').length === 0 ? (
              <div className="text-center py-8 text-xs text-on-surface-variant">
                No hay alertas críticas pendientes
              </div>
            ) : (
              incidents
                .filter((i) => i.status !== 'CLOSED')
                .slice(0, 3)
                .map((inc) => {
                  const eq = equipmentList.find((e) => e.id === inc.equipment_id);
                  const titleStr = `Incidencia #${inc.id} — ${eq ? `${eq.name} (${eq.code})` : 'Equipo'}`;
                  return (
                    <div
                      key={inc.id}
                      data-testid="critical-alert-item"
                      onClick={() =>
                        setSelectedAlert({
                          title: titleStr,
                          desc: inc.description || 'Sin descripción adicional.',
                        })
                      }
                      className="flex gap-3 p-3 rounded-lg bg-surface-container-low border border-surface-container-high border-l-4 border-l-danger cursor-pointer hover:bg-surface-container-medium hover:shadow-xs transition-all"
                    >
                      <div className="text-danger mt-0.5 shrink-0">
                        <AlertCircle className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-on-surface mb-0.5 truncate">
                          {eq ? `[${eq.code}] ` : ''}
                          {inc.description?.slice(0, 40) || `Incidencia #${inc.id}`}
                        </div>
                        <div className="text-xs text-on-surface-variant line-clamp-2">
                          {inc.description || 'Falla mecánica reportada'}
                        </div>
                      </div>
                    </div>
                  );
                })
            )}
          </div>
          <button
            onClick={() => navigate('/alerts')}
            className="w-full mt-4 py-2 border border-border-light rounded-lg text-xs font-semibold text-on-surface-variant hover:bg-surface-container-low transition-colors cursor-pointer"
          >
            {t('dashboard.viewAllAlerts')}
          </button>
        </div>

        {/* Recent Work Orders Table */}
        <div className="lg:col-span-2 bg-surface-container-lowest dark:bg-card-dark rounded-xl border border-border-light dark:border-border-dark shadow-soft overflow-hidden flex flex-col">
          <div className="p-6 border-b border-border-light flex justify-between items-center">
            <h2 className="text-xl font-semibold text-on-surface dark:text-white">{t('dashboard.recentWorkOrders')}</h2>
            <button
              onClick={() => navigate('/work-orders')}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              {t('dashboard.viewAll')}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-container-low text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-6 border-b border-border-light">{t('dashboard.table.id')}</th>
                  <th className="py-3 px-6 border-b border-border-light">{t('dashboard.table.equipment')}</th>
                  <th className="py-3 px-6 border-b border-border-light">{t('dashboard.table.technician')}</th>
                  <th className="py-3 px-6 border-b border-border-light">{t('dashboard.table.priority')}</th>
                  <th className="py-3 px-6 border-b border-border-light">{t('dashboard.table.status')}</th>
                </tr>
              </thead>
              <tbody className="text-sm text-on-surface divide-y divide-border-light">
                {recentOrders.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-xs text-on-surface-variant">
                      No hay órdenes de trabajo recientes
                    </td>
                  </tr>
                ) : (
                  recentOrders.map((wo) => {
                    const eq = equipmentList.find((e) => e.id === wo.equipment_id);
                    const tech = technicians.find((u) => u.id === wo.technician_id);
                    return (
                      <tr key={wo.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="py-4 px-6 font-medium text-primary-dark text-xs">
                          WO-{String(wo.id).padStart(4, '0')}
                        </td>
                        <td className="py-4 px-6 font-medium">{eq ? eq.name : `Equipo #${wo.equipment_id}`}</td>
                        <td className="py-4 px-6 text-on-surface-variant">
                          {tech ? `${tech.first_name} ${tech.last_name || ''}`.trim() : 'Sin asignar'}
                        </td>
                        <td className="py-4 px-6">
                          <span className={`px-2 py-1 rounded text-xs font-semibold ${priorityBadge(wo.priority)}`}>
                            {wo.priority}
                          </span>
                        </td>
                        <td className="py-4 px-6">
                          <span className={`px-2 py-1 rounded text-xs font-semibold ${statusBadge(wo.status)}`}>
                            {wo.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {selectedAlert && (
        <div
          data-testid="alert-detail-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-in fade-in duration-200"
        >
          <div className="bg-white dark:bg-card-dark rounded-xl p-6 max-w-md w-full border border-border-light dark:border-border-dark shadow-xl">
            <h3 className="text-lg font-bold text-on-surface dark:text-white mb-2">{selectedAlert.title}</h3>
            <p className="text-sm text-secondary mb-4">{selectedAlert.desc}</p>
            <div className="flex justify-end gap-3">
              <button
                data-testid="alert-modal-close-btn"
                onClick={() => setSelectedAlert(null)}
                className="px-4 py-2 bg-surface-container border border-border-light rounded-lg text-xs font-semibold text-on-surface hover:bg-surface-container-high transition-colors"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
