/**
 * QA lane 3 (C-44, C-46): the calendar skips or reschedules an occurrence but never
 * completes it, and the global search composes each result line in the active language.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { ApiError } from '../lib/api/client';
import { maintenanceApi, searchApi } from '../lib/api/services';
import { CalendarPage } from '../features/calendar/CalendarPage';
import { GlobalSearchModal, searchSubtitle } from '../components/common/GlobalSearchModal';
import type { CalendarEvent, GlobalSearchItem, MaintenancePlan } from '../types/domain';
import { mockRoleSession } from './fixtures/authSession';
import { mockSampleApi } from './fixtures/sampleApi';

const renderUi = (ui: React.ReactNode) =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter>{ui}</MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

const PERMS = {
  WORK_ORDERS: { read: true, write: true, delete: false, approve: false },
  MAINTENANCE: { read: true, write: true, delete: false, approve: false },
  EQUIPMENT: { read: true, write: false, delete: false, approve: false },
};
const PLAN: MaintenancePlan = { id: 3, equipment_id: 1, maintenance_type_id: 1, frequency_days: 30, active: true };
const PENDING: CalendarEvent = { id: 11, plan_id: 3, scheduled_date: '2027-01-08', status: 'PENDING' } as CalendarEvent;
const SKIPPED: CalendarEvent = {
  id: 12, plan_id: 3, scheduled_date: '2026-12-01', status: 'SKIPPED', skip_reason: 'Equipo parado por inventario',
} as CalendarEvent;
const DONE: CalendarEvent = { id: 13, plan_id: 3, scheduled_date: '2026-11-01', status: 'COMPLETED' } as CalendarEvent;

beforeEach(async () => {
  await i18n.changeLanguage('es');
  mockSampleApi();
  mockRoleSession(1, 'WORKSHOP_MANAGER', PERMS);
  vi.spyOn(maintenanceApi, 'getPlans').mockResolvedValue([PLAN]);
  vi.spyOn(maintenanceApi, 'getCalendar').mockResolvedValue([PENDING, SKIPPED, DONE]);
});
afterEach(() => vi.restoreAllMocks());

describe('CalendarPage: skip and reschedule (C-44)', () => {
  it('has no "Completar" action and offers skip and reschedule only on open occurrences', async () => {
    renderUi(<CalendarPage />);
    await screen.findByTestId('calendar-skip-11');
    expect(screen.queryByRole('button', { name: 'Completar' })).not.toBeInTheDocument();
    expect(screen.getByTestId('calendar-move-11')).toBeInTheDocument();
    expect(screen.queryByTestId('calendar-skip-12')).not.toBeInTheDocument();
    expect(screen.queryByTestId('calendar-skip-13')).not.toBeInTheDocument();
    expect(screen.queryByTestId('calendar-move-13')).not.toBeInTheDocument();
    expect(screen.getByTestId('calendar-skip-reason-12')).toHaveTextContent('Equipo parado por inventario');
  });

  it('hides both actions without MAINTENANCE write permission', async () => {
    mockRoleSession(1, 'OPERATOR', { ...PERMS, MAINTENANCE: { read: true, write: false, delete: false, approve: false } });
    renderUi(<CalendarPage />);
    await screen.findAllByText(/Haas/);
    expect(screen.queryByTestId('calendar-skip-11')).not.toBeInTheDocument();
    expect(screen.queryByTestId('calendar-move-11')).not.toBeInTheDocument();
  });

  it('skips with a reason of 10 to 500 characters', async () => {
    const update = vi.spyOn(maintenanceApi, 'updateCalendar').mockResolvedValue({
      ...PENDING, status: 'SKIPPED', skip_reason: 'Parada de planta por inventario',
    });
    renderUi(<CalendarPage />);
    fireEvent.click(await screen.findByTestId('calendar-skip-11'));
    const confirm = screen.getByTestId('skip-confirm');
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByTestId('skip-reason'), { target: { value: 'corto' } });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByTestId('skip-reason'), { target: { value: '  Parada de planta por inventario ' } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(11, { status: 'SKIPPED', reason: 'Parada de planta por inventario' }),
    );
    await waitFor(() => expect(screen.queryByTestId('skip-reason')).not.toBeInTheDocument());
    expect(screen.queryByTestId('calendar-skip-11')).not.toBeInTheDocument();
  });

  it('reschedules to a new date and reports a 409 without closing the dialog', async () => {
    const update = vi
      .spyOn(maintenanceApi, 'updateCalendar')
      .mockRejectedValueOnce(new ApiError(409, 'Conflict', { detail: 'La fecha ya está ocupada' }))
      .mockResolvedValueOnce({ ...PENDING, scheduled_date: '2027-02-01' });
    renderUi(<CalendarPage />);
    fireEvent.click(await screen.findByTestId('calendar-move-11'));
    const date = screen.getByTestId('move-date');
    expect(date).toHaveValue('2027-01-08');
    fireEvent.change(date, { target: { value: '2027-02-01' } });
    fireEvent.click(screen.getByTestId('move-confirm'));
    expect(await screen.findByText('La fecha ya está ocupada')).toBeInTheDocument();
    expect(screen.getByTestId('move-date')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('move-confirm'));
    await waitFor(() => expect(update).toHaveBeenLastCalledWith(11, { scheduled_date: '2027-02-01' }));
    await waitFor(() => expect(screen.queryByTestId('move-date')).not.toBeInTheDocument());
  });
});

describe('Global search subtitles (C-46)', () => {
  const item = (over: Partial<GlobalSearchItem>): GlobalSearchItem => ({
    id: 1, title: 'x', type: 'WORK_ORDER', url: '/work-orders?id=1', ...over,
  });

  it('composes the line from the structured fields in Spanish and in English', async () => {
    const wo = item({ status: 'IN_PROGRESS', priority: 'HIGH', subtitle: 'In progress · High' });
    expect(searchSubtitle(wo, i18n.t.bind(i18n))).toBe('En progreso · Prioridad: Alta');
    await i18n.changeLanguage('en');
    expect(searchSubtitle(wo, i18n.t.bind(i18n))).toBe('In progress · Priority: High');
    await i18n.changeLanguage('es');
    expect(searchSubtitle(item({ type: 'INCIDENT', status: 'OPEN', urgency: 'HIGH' }), i18n.t.bind(i18n))).toBe('Abierto · Urgencia: Alta');
    expect(
      searchSubtitle(item({ type: 'EQUIPMENT', status: 'MAINTENANCE', location: 'Línea A' }), i18n.t.bind(i18n)),
    ).toBe('En mantenimiento · Ubicación: Línea A');
  });

  it('keeps the server line for users, who have no structured fields', () => {
    expect(searchSubtitle(item({ type: 'USER', subtitle: 'turbino@x.co' }), i18n.t.bind(i18n))).toBe('turbino@x.co');
    expect(searchSubtitle(item({ type: 'USER' }), i18n.t.bind(i18n))).toBeNull();
  });

  it('renders the composed line in the result list', async () => {
    vi.spyOn(searchApi, 'search').mockResolvedValue({
      equipments: [],
      work_orders: [item({ id: 9, title: 'OT #9', status: 'ASSIGNED', priority: 'LOW', subtitle: 'texto del servidor' })],
      incidents: [],
      users: [],
    });
    renderUi(<GlobalSearchModal isOpen onClose={vi.fn()} />);
    await userEvent.type(await screen.findByTestId('global-search-input'), 'ot');
    expect(await screen.findByText('Asignada · Prioridad: Baja')).toBeInTheDocument();
    expect(screen.queryByText('texto del servidor')).not.toBeInTheDocument();
  });
});
