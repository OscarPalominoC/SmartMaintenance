/**
 * C-25: dashboards show the KPIs the server aggregated in SQL (availability, MTBF, MTTR,
 * compliance), "—" when the server has no data, and never recompute or invent them.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { ApiError } from '../lib/api/client';
import { reportsApi, usersApi } from '../lib/api/services';
import { formatMonth, formatNumber, formatPercent } from '../lib/utils/formatters';
import { buildTrendData } from '../features/dashboard/dashboardCharts';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { ReportsPage } from '../features/reports/ReportsPage';
import { SupervisorDashboard } from '../features/dashboard/SupervisorDashboard';
import { ExecutiveAuditDashboard } from '../features/dashboard/ExecutiveAuditDashboard';
import { WorkshopLeadDashboard } from '../features/dashboard/WorkshopLeadDashboard';
import type { DashboardMetrics, User, WorkOrder } from '../types/domain';
import { mockOwnerSession } from './fixtures/authSession';
import { mockSampleApi } from './fixtures/sampleApi';

const renderPage = (page: React.ReactNode) =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>{page}</BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

const BASE: DashboardMetrics = {
  total_equipment: 10,
  active_equipment: 4,
  open_work_orders: 3,
  in_progress_work_orders: 2,
  completed_work_orders: 15,
  open_incidents: 1,
  overdue_maintenances: 2,
  reliability_window_days: 90,
  preventive_compliance_rate: null,
  mttr_hours: null,
  mttr_p50_hours: null,
  mttr_p90_hours: null,
  mtbf_hours: null,
  availability: null,
  repairs_count: 0,
  failures_count: 0,
  top_failing_equipment: [],
  monthly_trends: [],
};

const WITH_DATA: DashboardMetrics = {
  ...BASE,
  preventive_compliance_rate: 50,
  mttr_hours: 6,
  mttr_p50_hours: 4,
  mttr_p90_hours: 12,
  mtbf_hours: 1434,
  availability: 0.9958,
  repairs_count: 3,
  failures_count: 3,
};

beforeEach(async () => {
  mockOwnerSession();
  mockSampleApi();
  await i18n.changeLanguage('es');
});

describe('DashboardPage availability (C-25)', () => {
  it('shows the server availability with MTBF and MTTR, not active / total equipment', async () => {
    vi.spyOn(reportsApi, 'getDashboardMetrics').mockResolvedValue(WITH_DATA);
    renderPage(<DashboardPage />);
    const card = await screen.findByTestId('kpi-availability');
    expect(within(card).getByText(formatPercent(0.9958))).toBeInTheDocument();
    expect(card.textContent).toContain(formatNumber(1434));
    expect(card.textContent).toContain(formatNumber(6));
    // 4 of 10 equipment active is not "40% availability".
    expect(card.textContent).not.toMatch(/40\s?%/);
  });

  it('shows "—" when the server has no reliability data', async () => {
    vi.spyOn(reportsApi, 'getDashboardMetrics').mockResolvedValue(BASE);
    renderPage(<DashboardPage />);
    const card = await screen.findByTestId('kpi-availability');
    expect(within(card).getByText('—')).toBeInTheDocument();
    expect(within(card).getByText(i18n.t('dashboard.kpi.noReliabilityData'))).toBeInTheDocument();
  });

  it('the pending maintenance KPI counts overdue maintenances only', async () => {
    vi.spyOn(reportsApi, 'getDashboardMetrics').mockResolvedValue({ ...BASE, overdue_maintenances: 0, open_incidents: 7 });
    renderPage(<DashboardPage />);
    const card = await screen.findByTestId('kpi-overdue');
    expect(within(card).getByText('0')).toBeInTheDocument();
  });
});

describe('ReportsPage availability (C-25)', () => {
  it('shows the server availability and "—" without data', async () => {
    vi.spyOn(reportsApi, 'getDashboardMetrics').mockResolvedValue(WITH_DATA);
    const { unmount } = renderPage(<ReportsPage />);
    const card = await screen.findByTestId('kpi-availability');
    expect(within(card).getByText(formatPercent(0.9958))).toBeInTheDocument();
    unmount();

    vi.spyOn(reportsApi, 'getDashboardMetrics').mockResolvedValue(BASE);
    renderPage(<ReportsPage />);
    expect(within(await screen.findByTestId('kpi-availability')).getByText('—')).toBeInTheDocument();
  });
});

describe('role dashboards never invent KPIs (C-25)', () => {
  it('SupervisorDashboard shows "—" without compliance or MTTR, and no fake delta', () => {
    renderPage(<SupervisorDashboard metrics={BASE} equipments={[]} workOrders={[]} incidents={[]} onNavigate={vi.fn()} />);
    expect(screen.getByTestId('kpi-compliance')).toHaveTextContent('—');
    expect(screen.getByTestId('kpi-mttr')).toHaveTextContent('—');
    const text = screen.getByTestId('supervisor-dashboard').textContent ?? '';
    expect(text).not.toMatch(/88[.,]5|3[.,]8|\+2[.,]4/);
  });

  it('SupervisorDashboard shows server values and translated texts', async () => {
    await i18n.changeLanguage('en');
    renderPage(<SupervisorDashboard metrics={WITH_DATA} equipments={[]} workOrders={[]} incidents={[]} onNavigate={vi.fn()} />);
    expect(screen.getByTestId('kpi-compliance')).toHaveTextContent(formatNumber(50));
    expect(screen.getByTestId('kpi-mttr')).toHaveTextContent(formatNumber(6));
    expect(screen.getByTestId('kpi-plant-availability')).toHaveTextContent(formatPercent(0.9958));
    const text = screen.getByTestId('supervisor-dashboard').textContent ?? '';
    expect(text).not.toMatch(/atrasado|disponibilidad de planta/);
  });

  it('ExecutiveAuditDashboard shows "—" without compliance (no 94.2) and no hardcoded Spanish', async () => {
    await i18n.changeLanguage('en');
    renderPage(<ExecutiveAuditDashboard metrics={BASE} equipments={[]} workOrders={[]} onNavigate={vi.fn()} />);
    const text = screen.getByTestId('executive-audit-dashboard').textContent ?? '';
    expect(text).not.toMatch(/94[.,]2|Conformidad/);
    expect(screen.getByTestId('kpi-audit-compliance')).toHaveTextContent('—');
  });

  it('WorkshopLeadDashboard shows an error when the workload fails instead of recomputing it', async () => {
    vi.spyOn(usersApi, 'getTechniciansWorkload').mockRejectedValue(new ApiError(500, 'boom'));
    const technicians = [{ id: 7, first_name: 'Tomás', last_name: 'Tec', email: 't@x.com' }] as unknown as User[];
    const orders = [{ id: 1, technician_id: 7, status: 'IN_PROGRESS', equipment_id: 1 }] as unknown as WorkOrder[];
    renderPage(
      <WorkshopLeadDashboard metrics={BASE} workOrders={orders} technicians={technicians} onNavigate={vi.fn()} onCreateWorkOrder={vi.fn()} />,
    );
    expect(await screen.findByTestId('workload-error')).toBeInTheDocument();
    expect(screen.queryByText('Tomás Tec')).not.toBeInTheDocument();
  });
});

describe('monthly trend labels (C-25)', () => {
  it('formats the YYYY-MM key in the active language', async () => {
    const metrics = { ...BASE, monthly_trends: [{ month: '2026-07', name: 'Jul', Completed: 2, Scheduled: 3 }] };
    expect(buildTrendData(metrics)[0]).toEqual({ name: formatMonth('2026-07'), Completed: 2, Scheduled: 3 });
    await i18n.changeLanguage('en');
    expect(formatMonth('2026-07')).toMatch(/Jul/);
    await i18n.changeLanguage('es');
    expect(formatMonth('2026-07')).toMatch(/jul/);
  });
});
