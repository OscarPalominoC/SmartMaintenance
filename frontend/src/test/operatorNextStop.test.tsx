/**
 * C-22 (found while translating): the operator dashboard showed a made-up "next stop".
 * It now shows the machine's next pending maintenance from the calendar, or says none.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { maintenanceApi } from '../lib/api/services';
import { MachineOperatorDashboard } from '../features/dashboard/MachineOperatorDashboard';
import { SupervisorDashboard } from '../features/dashboard/SupervisorDashboard';
import { formatDate } from '../lib/utils/formatters';
import type { CalendarEvent, DashboardMetrics, Equipment, MaintenancePlan } from '../types/domain';
import { mockRoleSession } from './fixtures/authSession';
import { mockSampleApi, SAMPLE_EQUIPMENT } from './fixtures/sampleApi';

const providers = (ui: React.ReactElement) =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>{ui}</BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

const renderUi = () =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <MachineOperatorDashboard equipments={[SAMPLE_EQUIPMENT[0] as Equipment]} incidents={[]} onRefresh={vi.fn()} />
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

const plan = (id: number, equipment_id: number): MaintenancePlan =>
  ({ id, equipment_id, maintenance_type_id: 1, frequency_days: 30, active: true });
const occurrence = (id: number, plan_id: number, scheduled_date: string, status: string): CalendarEvent =>
  ({ id, plan_id, scheduled_date, status } as CalendarEvent);

beforeEach(async () => {
  await i18n.changeLanguage('es');
  mockSampleApi();
  mockRoleSession(5, 'OPERATOR', {
    INCIDENTS: { read: true, write: true, delete: false, approve: false },
    MAINTENANCE: { read: true, write: false, delete: false, approve: false },
    EQUIPMENT: { read: true, write: false, delete: false, approve: false },
  });
});
afterEach(() => vi.restoreAllMocks());

describe('MachineOperatorDashboard next stop', () => {
  it('shows the earliest pending occurrence of the selected machine', async () => {
    vi.spyOn(maintenanceApi, 'getPlans').mockResolvedValue([plan(1, 1), plan(2, 99)]);
    vi.spyOn(maintenanceApi, 'getCalendar').mockResolvedValue([
      occurrence(1, 1, '2027-03-01', 'PENDING'),
      occurrence(2, 1, '2027-02-01', 'COMPLETED'),
      occurrence(3, 1, '2027-02-15', 'OVERDUE'),
      occurrence(4, 2, '2027-01-01', 'PENDING'), // another machine
    ]);
    renderUi();
    expect(await screen.findByTestId('operator-next-stop')).toHaveTextContent(formatDate('2027-02-15'));
  });

  it('says when nothing is scheduled', async () => {
    renderUi();
    expect(await screen.findByTestId('operator-next-stop')).toHaveTextContent(i18n.t('operator.nextStopNone'));
  });
});

describe('SupervisorDashboard next maintenance column', () => {
  it('shows each machine its real next date, or none', async () => {
    vi.spyOn(maintenanceApi, 'getPlans').mockResolvedValue([plan(1, SAMPLE_EQUIPMENT[0].id)]);
    vi.spyOn(maintenanceApi, 'getCalendar').mockResolvedValue([occurrence(1, 1, '2027-04-10', 'PENDING')]);
    const equipments = SAMPLE_EQUIPMENT.slice(0, 2) as Equipment[];
    providers(
      <SupervisorDashboard
        metrics={{} as DashboardMetrics}
        equipments={equipments}
        workOrders={[]}
        incidents={[]}
        onNavigate={vi.fn()}
      />,
    );
    expect(await screen.findByTestId(`supervisor-next-${equipments[0].id}`)).toHaveTextContent(formatDate('2027-04-10'));
    expect(screen.getByTestId(`supervisor-next-${equipments[1].id}`)).toHaveTextContent(i18n.t('operator.nextStopNone'));
  });
});
