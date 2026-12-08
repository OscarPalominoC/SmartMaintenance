/**
 * C-09: pages send only the fields the backend DTOs accept (extra="forbid" -> 422).
 * Each case reproduces a payload that the strict backend used to reject.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { equipmentApi, workOrdersApi } from '../lib/api/services';
import { mockOwnerSession } from './fixtures/authSession';
import { mockSampleApi, SAMPLE_EQUIPMENT } from './fixtures/sampleApi';

// Allowed keys, copied from backend/app/schemas.py.
const EQUIPMENT_UPDATE = ['category_id', 'name', 'brand', 'model', 'serial_number', 'location', 'acquisition_date', 'status', 'criticality'];
const WORK_ORDER_CREATE = ['equipment_id', 'maintenance_type_id', 'technician_id', 'priority', 'description', 'notes', 'estimated_hours', 'scheduled_date', 'start_date', 'completion_date'];
const WORK_ORDER_UPDATE = ['technician_id', 'priority', 'status', 'description', 'notes', 'estimated_hours', 'scheduled_date', 'start_date', 'completion_date'];

const renderPage = (page: React.ReactNode) =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{page}</BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

const keysOf = (payload: unknown) => Object.keys(payload as Record<string, unknown>);

beforeEach(async () => {
  mockOwnerSession();
  mockSampleApi();
  await i18n.changeLanguage('es');
});
afterEach(() => vi.restoreAllMocks());

describe('C-09: payload contract', () => {
  it('editing equipment never sends the code, and an empty date is null', async () => {
    const { EquipmentPage } = await import('../features/equipment/EquipmentPage');
    const update = vi.mocked(equipmentApi.update).mockResolvedValue(SAMPLE_EQUIPMENT[0]);
    renderPage(<EquipmentPage />);
    await userEvent.click((await screen.findAllByTestId('eq-edit-btn'))[0]);
    fireEvent.change(await screen.findByTestId('eq-form-acquisition-date'), { target: { value: '' } });
    fireEvent.submit(screen.getByTestId('eq-form-serial').closest('form') as HTMLFormElement);
    await waitFor(() => expect(update).toHaveBeenCalled());
    const payload = update.mock.calls[0][1];
    expect(keysOf(payload).every((k) => EQUIPMENT_UPDATE.includes(k))).toBe(true);
    expect(payload.acquisition_date).toBeNull();
  });

  it('creating a work order never sends a status', async () => {
    const { WorkOrdersPage } = await import('../features/maintenance/WorkOrdersPage');
    const create = vi.mocked(workOrdersApi.create).mockResolvedValue({ id: 50 } as never);
    renderPage(<WorkOrdersPage />);
    await userEvent.click(await screen.findByTestId('create-wo-btn'));
    const equipment = await screen.findByTestId('wo-form-equipment');
    fireEvent.change(equipment, { target: { value: String(SAMPLE_EQUIPMENT[0].id) } });
    fireEvent.submit(equipment.closest('form') as HTMLFormElement);
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(keysOf(create.mock.calls[0][0]).every((k) => WORK_ORDER_CREATE.includes(k))).toBe(true);
  });

  it('editing a work order never sends the equipment or the maintenance type', async () => {
    const { WorkOrdersPage } = await import('../features/maintenance/WorkOrdersPage');
    const update = vi.mocked(workOrdersApi.update).mockResolvedValue({ id: 1 } as never);
    renderPage(<WorkOrdersPage />);
    await userEvent.click((await screen.findAllByTestId('wo-edit-btn'))[0]);
    fireEvent.submit((await screen.findByTestId('wo-form-notes')).closest('form') as HTMLFormElement);
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(keysOf(update.mock.calls[0][1]).every((k) => WORK_ORDER_UPDATE.includes(k))).toBe(true);
  });

  it('converting an incident never sends a status for the new work order', async () => {
    const { IncidentsPage } = await import('../features/incidents/IncidentsPage');
    const services = await import('../lib/api/services');
    const create = vi.spyOn(services.workOrdersApi, 'create').mockResolvedValue({ id: 77 } as never);
    renderPage(<IncidentsPage />);
    await userEvent.click(await screen.findByTestId('convert-to-wo-btn-4'));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(keysOf(create.mock.calls[0][0]).every((k) => WORK_ORDER_CREATE.includes(k))).toBe(true);
  });

  it('saving the company with no email sends null, not an empty string (EmailStr would 422)', async () => {
    const { SettingsPage } = await import('../features/settings/SettingsPage');
    const services = await import('../lib/api/services');
    vi.spyOn(services.companyApi, 'getMyCompany').mockResolvedValue({ id: 1, name: 'Empresa SAS', active: true, created_at: '' } as never);
    const save = vi.spyOn(services.companyApi, 'updateMyCompany').mockResolvedValue({} as never);
    renderPage(<SettingsPage />);
    await userEvent.click(await screen.findByTestId('tab-company-profile'));
    await waitFor(() => expect(screen.getByTestId('company-name-input')).toHaveValue('Empresa SAS'));
    await userEvent.click(screen.getByTestId('save-company-btn'));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][0].email).toBeNull();
  });
});
