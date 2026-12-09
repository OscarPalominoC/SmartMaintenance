/**
 * C-28: a calendar occurrence turns into a work order linked to it; approving that order
 * schedules the next one, and the reviewer is told the date.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { ApiError } from '../lib/api/client';
import { maintenanceApi, workOrdersApi } from '../lib/api/services';
import { CalendarPage } from '../features/calendar/CalendarPage';
import { ReviewWorkOrderModal } from '../features/maintenance/components/ReviewWorkOrderModal';
import { formatDate } from '../lib/utils/formatters';
import type { CalendarEvent, MaintenancePlan, WorkOrder, WorkOrderApproval } from '../types/domain';
import { mockRoleSession } from './fixtures/authSession';
import { mockSampleApi, SAMPLE_WORK_ORDERS } from './fixtures/sampleApi';

vi.mock('../components/forms/SignaturePad', () => ({
  SignaturePad: ({ onSave }: { onSave: (data: string) => void }) => (
    <button type="button" data-testid="mock-sign" onClick={() => onSave('data:image/png;base64,iVBORw0KGgo=')}>
      sign
    </button>
  ),
}));
vi.mock('../features/maintenance/components/SelfieCapture', () => ({
  SelfieCapture: ({ onCapture }: { onCapture: (photo: Blob | null) => void }) => (
    <button type="button" data-testid="mock-selfie" onClick={() => onCapture(new Blob(['s'], { type: 'image/jpeg' }))}>
      selfie
    </button>
  ),
}));

const Where: React.FC = () => {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
};

const renderUi = (ui: React.ReactNode) =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/calendar']}>
            <Routes>
              <Route path="/calendar" element={ui} />
              <Route path="/work-orders" element={<Where />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

const PERMS = {
  WORK_ORDERS: { read: true, write: true, delete: false, approve: true },
  SIGNATURES: { read: true, write: true, delete: false, approve: true },
  MAINTENANCE: { read: true, write: true, delete: false, approve: false },
  EQUIPMENT: { read: true, write: false, delete: false, approve: false },
};
const PLAN: MaintenancePlan = { id: 3, equipment_id: 1, maintenance_type_id: 1, frequency_days: 30, active: true };
const PENDING: CalendarEvent = { id: 11, plan_id: 3, scheduled_date: '2027-01-08', status: 'PENDING' } as CalendarEvent;
const DONE: CalendarEvent = { id: 12, plan_id: 3, scheduled_date: '2026-12-01', status: 'COMPLETED' } as CalendarEvent;

beforeEach(async () => {
  await i18n.changeLanguage('es');
  mockSampleApi();
  vi.spyOn(maintenanceApi, 'getPlans').mockResolvedValue([PLAN]);
  vi.spyOn(maintenanceApi, 'getCalendar').mockResolvedValue([PENDING, DONE]);
});
afterEach(() => vi.restoreAllMocks());

describe('formatDate', () => {
  it('shows a calendar day as that same day in any time zone', () => {
    expect(formatDate('2027-01-08')).toMatch(/\b8\b/);
    expect(formatDate('2027-01-01')).toMatch(/2027/);
  });
});

describe('CalendarPage', () => {
  it('turns a pending occurrence into a linked work order and opens it', async () => {
    mockRoleSession(1, 'WORKSHOP_MANAGER', PERMS);
    const create = vi.spyOn(workOrdersApi, 'create').mockResolvedValue({ ...SAMPLE_WORK_ORDERS[0], id: 77 } as WorkOrder);
    renderUi(<CalendarPage />);
    const button = await screen.findByTestId('calendar-create-wo-11');
    expect(screen.queryByTestId('calendar-create-wo-12')).toBeNull(); // completed
    fireEvent.click(button);
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ equipment_id: 1, maintenance_type_id: 1, calendar_id: 11 }),
      ),
    );
    expect(create).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId('where')).toHaveTextContent('/work-orders?id=77');
  });

  it('reports a conflict and stays on the calendar', async () => {
    mockRoleSession(1, 'WORKSHOP_MANAGER', PERMS);
    vi.spyOn(workOrdersApi, 'create').mockRejectedValue(
      new ApiError(409, 'Conflict', { detail: 'Another work order already executes this maintenance occurrence' }),
    );
    renderUi(<CalendarPage />);
    fireEvent.click(await screen.findByTestId('calendar-create-wo-11'));
    expect(await screen.findByText(/already executes/i)).toBeInTheDocument();
    expect(screen.queryByTestId('where')).toBeNull();
  });

  it('hides the action without permission to create work orders', async () => {
    mockRoleSession(1, 'OPERATOR', { ...PERMS, WORK_ORDERS: { read: true, write: false, delete: false, approve: false } });
    renderUi(<CalendarPage />);
    expect((await screen.findAllByText(/Haas/)).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('calendar-create-wo-11')).toBeNull();
  });
});

describe('ReviewWorkOrderModal', () => {
  it('tells the reviewer when the next preventive maintenance is', async () => {
    mockRoleSession(7, 'SUPERVISOR', PERMS);
    vi.spyOn(workOrdersApi, 'getEvidences').mockResolvedValue([]);
    vi.spyOn(workOrdersApi, 'getReviews').mockResolvedValue([]);
    const approved: WorkOrderApproval = {
      ...(SAMPLE_WORK_ORDERS[0] as WorkOrder), status: 'COMPLETED', calendar_id: 11,
      next_maintenance: { id: 13, plan_id: 3, scheduled_date: '2027-02-07', status: 'PENDING' } as CalendarEvent,
    };
    vi.spyOn(workOrdersApi, 'approve').mockResolvedValue(approved);
    const onDone = vi.fn();
    renderUi(
      <ReviewWorkOrderModal order={{ ...SAMPLE_WORK_ORDERS[0], status: 'IN_REVIEW' } as WorkOrder} onClose={vi.fn()} onDone={onDone} />,
    );
    fireEvent.click(await screen.findByTestId('review-choose-approve'));
    fireEvent.click(screen.getByTestId('mock-sign'));
    fireEvent.click(screen.getByTestId('mock-selfie'));
    fireEvent.click(screen.getByTestId('selfie-consent-checkbox'));
    fireEvent.click(screen.getByTestId('review-approve-btn'));
    expect(await screen.findByText(new RegExp(`Próximo mantenimiento programado para ${formatDate('2027-02-07')}`))).toBeInTheDocument();
    expect(onDone).toHaveBeenCalled();
  });
});
