/**
 * QA lane 3 (C-36): /dashboard shows the board of the user's role, and the technician
 * board lists only the orders assigned to that technician.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { AppRouter } from '../app/router';
import { auditApi } from '../lib/api/services';
import { dashboardKindFor } from '../features/dashboard/RoleDashboard';
import { TechnicianDashboard } from '../features/dashboard/TechnicianDashboard';
import { ExecutiveAuditDashboard } from '../features/dashboard/ExecutiveAuditDashboard';
import type { DashboardMetrics, WorkOrder } from '../types/domain';
import { mockOwnerSession, mockRoleSession } from './fixtures/authSession';
import { mockSampleApi, SAMPLE_EQUIPMENT, SAMPLE_WORK_ORDERS } from './fixtures/sampleApi';

const wrap = (ui: React.ReactNode, path = '/dashboard') =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

const READ_ALL = {
  WORK_ORDERS: { read: true, write: false, delete: false, approve: false },
  EQUIPMENT: { read: true, write: false, delete: false, approve: false },
  INCIDENTS: { read: true, write: true, delete: false, approve: false },
  MAINTENANCE: { read: true, write: false, delete: false, approve: false },
  REPORTS: { read: true, write: false, delete: false, approve: false },
  SIGNATURES: { read: true, write: true, delete: false, approve: false },
};

beforeEach(async () => {
  await i18n.changeLanguage('es');
  mockSampleApi();
});
afterEach(() => vi.restoreAllMocks());

describe('dashboardKindFor', () => {
  const has = (...codes: string[]) => (code: string) => codes.includes(code);

  it('maps every role to its board, the owner and ADMIN to the general one', () => {
    expect(dashboardKindFor({ isOwner: true, hasRole: has() })).toBe('general');
    expect(dashboardKindFor({ isOwner: false, hasRole: has('ADMIN') })).toBe('general');
    expect(dashboardKindFor({ isOwner: false, hasRole: has('WORKSHOP_MANAGER') })).toBe('workshop');
    expect(dashboardKindFor({ isOwner: false, hasRole: has('SUPERVISOR') })).toBe('supervisor');
    expect(dashboardKindFor({ isOwner: false, hasRole: has('FIELD_TECHNICIAN') })).toBe('technician');
    expect(dashboardKindFor({ isOwner: false, hasRole: has('OPERATOR') })).toBe('operator');
    expect(dashboardKindFor({ isOwner: false, hasRole: has('EXTERNAL_CLIENT') })).toBe('client');
    expect(dashboardKindFor({ isOwner: false, hasRole: has('CUSTOM') })).toBe('general');
  });
});

describe('/dashboard by role', () => {
  it('the owner keeps the general dashboard', async () => {
    mockOwnerSession();
    wrap(<AppRouter />);
    expect(await screen.findByTestId('dashboard-page')).toBeInTheDocument();
  });

  it.each([
    ['WORKSHOP_MANAGER', 'workshop-dashboard'],
    ['SUPERVISOR', 'supervisor-dashboard'],
    ['FIELD_TECHNICIAN', 'technician-dashboard'],
    ['EXTERNAL_CLIENT', 'executive-audit-dashboard'],
  ])('%s sees %s', async (roleCode, testId) => {
    mockRoleSession(4, roleCode, READ_ALL);
    wrap(<AppRouter />);
    expect(await screen.findByTestId(testId)).toBeInTheDocument();
    expect(screen.queryByTestId('dashboard-page')).not.toBeInTheDocument();
  });

  it('the operator sees the machine operator board', async () => {
    mockRoleSession(5, 'OPERATOR', READ_ALL);
    wrap(<AppRouter />);
    expect(await screen.findByTestId('machine-operator-dashboard')).toBeInTheDocument();
    expect(screen.queryByTestId('dashboard-page')).not.toBeInTheDocument();
  });
});

describe('TechnicianDashboard only lists the technician own orders', () => {
  const other = { ...SAMPLE_WORK_ORDERS[0], id: 77, technician_id: 9, description: 'OT de otro técnico' } as WorkOrder;
  const mine = { ...SAMPLE_WORK_ORDERS[0], id: 12, technician_id: 4, status: 'IN_PROGRESS', description: 'Mi orden' } as WorkOrder;
  const unassigned = { ...SAMPLE_WORK_ORDERS[2], id: 13, technician_id: null } as WorkOrder;

  it('hides orders of other technicians and unassigned ones, and gives camera access on own orders only', () => {
    mockOwnerSession();
    wrap(
      <TechnicianDashboard
        workOrders={[other, mine, unassigned]}
        equipments={SAMPLE_EQUIPMENT}
        currentUserId={4}
        onRefresh={vi.fn()}
        onNavigate={vi.fn()}
      />,
    );
    expect(screen.getByText('Mi orden')).toBeInTheDocument();
    expect(screen.queryByText('OT de otro técnico')).not.toBeInTheDocument();
    expect(screen.queryByText(unassigned.description as string)).not.toBeInTheDocument();
    expect(screen.getByTestId('resume-wo-12')).toBeInTheDocument();
    expect(screen.queryByTestId('resume-wo-77')).not.toBeInTheDocument();
  });

  it('shows nothing without a known user', () => {
    mockOwnerSession();
    wrap(<TechnicianDashboard workOrders={[mine]} equipments={[]} onRefresh={vi.fn()} onNavigate={vi.fn()} />);
    expect(screen.queryByTestId('resume-wo-12')).not.toBeInTheDocument();
  });
});

describe('ExecutiveAuditDashboard for the read-only client', () => {
  const metrics = { total_equipment: 1, active_equipment: 1, open_work_orders: 0, in_progress_work_orders: 0, completed_work_orders: 0, open_incidents: 0, overdue_maintenances: 0 } as DashboardMetrics;

  it('does not ask for the audit trail nor offer the audit package', async () => {
    mockRoleSession(8, 'EXTERNAL_CLIENT', READ_ALL);
    const getPage = vi.spyOn(auditApi, 'getPage');
    wrap(<ExecutiveAuditDashboard metrics={metrics} equipments={[]} workOrders={[]} onNavigate={vi.fn()} />);
    await screen.findByTestId('executive-audit-dashboard');
    await waitFor(() => expect(screen.queryByTestId('export-audit-btn')).not.toBeInTheDocument());
    expect(getPage).not.toHaveBeenCalled();
  });

  it('keeps both for the owner', async () => {
    mockOwnerSession();
    const getPage = vi.spyOn(auditApi, 'getPage');
    wrap(<ExecutiveAuditDashboard metrics={metrics} equipments={[]} workOrders={[]} onNavigate={vi.fn()} />);
    expect(await screen.findByTestId('export-audit-btn')).toBeInTheDocument();
    await waitFor(() => expect(getPage).toHaveBeenCalled());
  });
});
