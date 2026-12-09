/**
 * C-12 (RF-07 / HU-004): equipment history as a timeline with date and type filters,
 * empty/loading/error states and a PDF export through the reports module.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { ApiError } from '../lib/api/client';
import { equipmentApi, reportsApi } from '../lib/api/services';
import { EquipmentHistoryPage } from '../features/equipment/EquipmentHistoryPage';
import type { EquipmentHistory } from '../types/domain';
import { mockOwnerSession, mockRoleSession } from './fixtures/authSession';

const renderPage = (path = '/equipment/7/history') =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <Routes>
              <Route path="/equipment/:id/history" element={<EquipmentHistoryPage />} />
              <Route path="/equipment" element={<div data-testid="equipment-list" />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

const history = (timeline: EquipmentHistory['timeline'] = []): EquipmentHistory => ({
  equipment: { id: 7, company_id: 1, code: 'PUMP-1', name: 'Bomba principal', status: 'ACTIVE' } as EquipmentHistory['equipment'],
  work_orders: [],
  incidents: [],
  timeline,
});

const events: EquipmentHistory['timeline'] = [
  {
    kind: 'WORK_ORDER', id: 12, occurred_at: '2026-12-06T10:00:00Z', status: 'COMPLETED', description: 'Cambio de sellos',
    priority: 'HIGH', activities_total: 3, activities_completed: 3, evidence_count: 4,
  },
  {
    kind: 'INCIDENT', id: 5, occurred_at: '2026-11-28T08:00:00Z', status: 'OPEN', description: 'Fuga de aceite',
    priority: 'CRITICAL', activities_total: 0, activities_completed: 0, evidence_count: 0,
  },
];

beforeEach(async () => {
  vi.restoreAllMocks();
  mockOwnerSession();
  await i18n.changeLanguage('es');
});

describe('EquipmentHistoryPage', () => {
  it('shows the equipment and its timeline newest first', async () => {
    const get = vi.spyOn(equipmentApi, 'getHistory').mockResolvedValue(history(events));
    renderPage();
    const items = await screen.findAllByTestId('history-event');
    expect(get).toHaveBeenCalledWith(7, {});
    expect(screen.getByText(/PUMP-1/)).toBeInTheDocument();
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText(/Cambio de sellos/)).toBeInTheDocument();
    expect(within(items[0]).getByText(/3\/3/)).toBeInTheDocument();
    expect(within(items[1]).getByText(/Fuga de aceite/)).toBeInTheDocument();
  });

  it('filters by type and dates', async () => {
    const get = vi.spyOn(equipmentApi, 'getHistory').mockResolvedValue(history(events));
    renderPage();
    await screen.findAllByTestId('history-event');
    fireEvent.change(screen.getByTestId('history-filter-type'), { target: { value: 'INCIDENT' } });
    await waitFor(() => expect(get).toHaveBeenLastCalledWith(7, { type: 'INCIDENT' }));
    fireEvent.change(screen.getByTestId('history-filter-from'), { target: { value: '2026-11-01' } });
    fireEvent.change(screen.getByTestId('history-filter-to'), { target: { value: '2026-11-30' } });
    await waitFor(() =>
      expect(get).toHaveBeenLastCalledWith(7, { type: 'INCIDENT', date_from: '2026-11-01', date_to: '2026-11-30' }),
    );
  });

  it('flags a date range that ends before it starts and does not query it', async () => {
    const get = vi.spyOn(equipmentApi, 'getHistory').mockResolvedValue(history(events));
    renderPage();
    await screen.findAllByTestId('history-event');
    const calls = get.mock.calls.length;
    fireEvent.change(screen.getByTestId('history-filter-from'), { target: { value: '2026-12-10' } });
    fireEvent.change(screen.getByTestId('history-filter-to'), { target: { value: '2026-12-01' } });
    expect(await screen.findByTestId('history-range-error')).toBeInTheDocument();
    expect(get.mock.calls.slice(calls).some(([, f]) => f?.date_to === '2026-12-01')).toBe(false);
  });

  it('shows an empty state', async () => {
    vi.spyOn(equipmentApi, 'getHistory').mockResolvedValue(history([]));
    renderPage();
    expect(await screen.findByTestId('history-empty')).toBeInTheDocument();
  });

  it('shows an error with retry', async () => {
    const get = vi
      .spyOn(equipmentApi, 'getHistory')
      .mockRejectedValueOnce(new ApiError(500, 'boom'))
      .mockResolvedValueOnce(history(events));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /reintentar|retry/i }));
    expect(await screen.findAllByTestId('history-event')).toHaveLength(2);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('exports the filtered history as a PDF report', async () => {
    vi.spyOn(equipmentApi, 'getHistory').mockResolvedValue(history(events));
    const generate = vi.spyOn(reportsApi, 'generate').mockResolvedValue({ id: 33 } as never);
    const download = vi.spyOn(reportsApi, 'download').mockResolvedValue(undefined as never);
    renderPage();
    await screen.findAllByTestId('history-event');
    fireEvent.change(screen.getByTestId('history-filter-from'), { target: { value: '2026-11-01' } });
    fireEvent.click(screen.getByTestId('history-export'));
    await waitFor(() => expect(download).toHaveBeenCalledWith(33));
    expect(generate).toHaveBeenCalledWith(
      expect.objectContaining({ format: 'PDF', equipment_ids: [7], start_date: '2026-11-01' }),
    );
  });

  it('hides the export for roles without REPORTS', async () => {
    mockRoleSession(9, 'OPERATOR', { EQUIPMENT: { read: true } });
    vi.spyOn(equipmentApi, 'getHistory').mockResolvedValue(history(events));
    renderPage();
    await screen.findAllByTestId('history-event');
    expect(screen.queryByTestId('history-export')).not.toBeInTheDocument();
  });
});
