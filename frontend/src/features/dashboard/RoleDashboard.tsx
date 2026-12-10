import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/providers/AuthProvider';
import { equipmentApi, incidentsApi, reportsApi, usersApi, workOrdersApi } from '../../lib/api/services';
import { firstRejection, isForbidden, useApiErrorToast } from '../../lib/api/apiErrors';
import { usePermissions } from '../../lib/auth/usePermissions';
import { ErrorState, Spinner } from '../../components/ui/FeedbackStates';
import type { DashboardMetrics, Equipment, Incident, User, WorkOrder } from '../../types/domain';
import { DashboardPage } from './DashboardPage';
import { ExecutiveAuditDashboard } from './ExecutiveAuditDashboard';
import { MachineOperatorDashboard } from './MachineOperatorDashboard';
import { SupervisorDashboard } from './SupervisorDashboard';
import { TechnicianDashboard } from './TechnicianDashboard';
import { WorkshopLeadDashboard } from './WorkshopLeadDashboard';

export type DashboardKind = 'general' | 'workshop' | 'supervisor' | 'technician' | 'operator' | 'client';

/** The board of the highest role the user holds; the owner and ADMIN keep the general one. */
export function dashboardKindFor(permissions: { isOwner: boolean; hasRole: (code: string) => boolean }): DashboardKind {
  const { isOwner, hasRole } = permissions;
  if (isOwner || hasRole('ADMIN')) return 'general';
  if (hasRole('WORKSHOP_MANAGER')) return 'workshop';
  if (hasRole('SUPERVISOR')) return 'supervisor';
  if (hasRole('FIELD_TECHNICIAN')) return 'technician';
  if (hasRole('OPERATOR')) return 'operator';
  if (hasRole('EXTERNAL_CLIENT')) return 'client';
  return 'general';
}

const EMPTY_METRICS: DashboardMetrics = {
  total_equipment: 0,
  active_equipment: 0,
  open_work_orders: 0,
  in_progress_work_orders: 0,
  completed_work_orders: 0,
  open_incidents: 0,
  overdue_maintenances: 0,
};

/** Loads what the role boards need and shows the one that fits the signed-in user. */
export const RoleDashboard: React.FC = () => {
  const { user } = useAuth();
  const { isOwner, hasRole } = usePermissions();
  const navigate = useNavigate();
  const showApiError = useApiErrorToast();
  const kind = dashboardKindFor({ isOwner, hasRole });

  const [metrics, setMetrics] = useState<DashboardMetrics>(EMPTY_METRICS);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [equipments, setEquipments] = useState<Equipment[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [technicians, setTechnicians] = useState<User[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  // A refresh after an action keeps the board on screen instead of flashing the spinner.
  const load = useCallback(async (background = false) => {
    if (!background) setState('loading');
    const [metricsRes, woRes, eqRes, incRes, usersRes] = await Promise.allSettled([
      reportsApi.getDashboardMetrics(),
      workOrdersApi.getAll(),
      equipmentApi.getAll(),
      incidentsApi.getAll(),
      usersApi.getAll(),
    ]);
    // Roles without REPORTS or USERS access simply do not get those figures.
    if (metricsRes.status === 'fulfilled') setMetrics(metricsRes.value);
    if (woRes.status === 'fulfilled') setWorkOrders(woRes.value);
    if (eqRes.status === 'fulfilled') setEquipments(eqRes.value);
    if (incRes.status === 'fulfilled') setIncidents(incRes.value);
    if (usersRes.status === 'fulfilled') setTechnicians(usersRes.value);
    const optional = (r: PromiseSettledResult<unknown>) => r.status === 'rejected' && isForbidden(r.reason);
    const failure = firstRejection([metricsRes, woRes, eqRes, incRes, usersRes].filter((r) => !optional(r)));
    if (failure) showApiError(failure);
    setState(woRes.status === 'rejected' && !optional(woRes) ? 'error' : 'ready');
  }, [showApiError]);

  useEffect(() => {
    if (kind !== 'general') void load();
  }, [kind, load]);

  if (kind === 'general') return <DashboardPage />;
  if (state === 'loading') {
    return (
      <div className="flex justify-center p-8" data-testid="role-dashboard-loading">
        <Spinner size="lg" />
      </div>
    );
  }
  if (state === 'error') return <ErrorState onRetry={() => void load()} />;

  if (kind === 'workshop') {
    return (
      <WorkshopLeadDashboard
        metrics={metrics}
        workOrders={workOrders}
        technicians={technicians}
        onNavigate={navigate}
        onCreateWorkOrder={() => navigate('/work-orders')}
      />
    );
  }
  if (kind === 'supervisor') {
    return (
      <SupervisorDashboard
        metrics={metrics}
        equipments={equipments}
        workOrders={workOrders}
        incidents={incidents}
        onNavigate={navigate}
      />
    );
  }
  if (kind === 'technician') {
    return (
      <TechnicianDashboard
        workOrders={workOrders}
        equipments={equipments}
        currentUserId={user?.id}
        onRefresh={() => void load(true)}
        onNavigate={navigate}
      />
    );
  }
  if (kind === 'operator') {
    // Operators report failures and also execute the orders assigned to them.
    return (
      <div className="space-y-8">
        <MachineOperatorDashboard equipments={equipments} incidents={incidents} onRefresh={() => void load(true)} />
        <TechnicianDashboard
          workOrders={workOrders}
          equipments={equipments}
          currentUserId={user?.id}
          onRefresh={() => void load(true)}
          onNavigate={navigate}
        />
      </div>
    );
  }
  return <ExecutiveAuditDashboard metrics={metrics} equipments={equipments} workOrders={workOrders} onNavigate={navigate} />;
};
