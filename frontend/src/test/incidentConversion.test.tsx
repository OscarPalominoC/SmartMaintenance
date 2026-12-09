/**
 * C-29: "Create WO" on an incident is one server call that creates the order and closes
 * the incident together; an incident that already has an order cannot be converted again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { IncidentsPage } from '../features/incidents/IncidentsPage';
import { ApiError } from '../lib/api/client';
import { incidentsApi, workOrdersApi } from '../lib/api/services';
import type { Incident, IncidentConversion, WorkOrder } from '../types/domain';
import { mockOwnerSession, mockRoleSession } from './fixtures/authSession';
import { mockSampleApi, SAMPLE_INCIDENTS, SAMPLE_WORK_ORDERS } from './fixtures/sampleApi';

const renderPage = () =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <IncidentsPage />
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

const open = SAMPLE_INCIDENTS[0];
const conversion = (orderId: number): IncidentConversion => ({
  incident: { ...open, status: 'CLOSED', work_order_id: orderId },
  work_order: { ...(SAMPLE_WORK_ORDERS[0] as WorkOrder), id: orderId },
});

beforeEach(async () => {
  mockOwnerSession();
  mockSampleApi();
  await i18n.changeLanguage('es');
});
afterEach(() => vi.restoreAllMocks());

describe('IncidentsPage conversion', () => {
  it('converts with a single request, once, and links the new order', async () => {
    let finish: (value: IncidentConversion) => void = () => undefined;
    const convert = vi.spyOn(incidentsApi, 'convert').mockImplementation(
      () => new Promise<IncidentConversion>((resolve) => { finish = resolve; }),
    );
    const create = vi.spyOn(workOrdersApi, 'create');
    const update = vi.mocked(incidentsApi.update);
    renderPage();
    const button = await screen.findByTestId(`convert-to-wo-btn-${open.id}`);
    fireEvent.click(button);
    fireEvent.click(button);
    finish(conversion(88));
    expect(await screen.findByTestId(`incident-wo-link-${open.id}`)).toHaveTextContent('#88');
    expect(convert).toHaveBeenCalledTimes(1);
    expect(convert).toHaveBeenCalledWith(open.id);
    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(screen.queryByTestId(`convert-to-wo-btn-${open.id}`)).toBeNull();
  });

  it('disables the action when the incident already has a work order', async () => {
    vi.mocked(incidentsApi.getAll).mockResolvedValue([{ ...open, work_order_id: 51 } as Incident]);
    const convert = vi.spyOn(incidentsApi, 'convert');
    renderPage();
    const button = await screen.findByTestId(`convert-to-wo-btn-${open.id}`);
    expect(button).toBeDisabled();
    expect(screen.getByTestId(`incident-wo-link-${open.id}`)).toHaveTextContent('#51');
    fireEvent.click(button);
    expect(convert).not.toHaveBeenCalled();
  });

  it('on a conflict it shows the reason and reloads the list with the existing order', async () => {
    vi.spyOn(incidentsApi, 'convert').mockRejectedValue(
      new ApiError(409, 'Conflict', { detail: 'The incident was already converted into work order #61' }),
    );
    const getAll = vi.mocked(incidentsApi.getAll);
    renderPage();
    fireEvent.click(await screen.findByTestId(`convert-to-wo-btn-${open.id}`));
    getAll.mockResolvedValue([{ ...open, status: 'CLOSED', work_order_id: 61 } as Incident]);
    expect(await screen.findByText(/work order #61/)).toBeInTheDocument();
    expect(await screen.findByTestId(`incident-wo-link-${open.id}`)).toHaveTextContent('#61');
  });

  it('hides the action without permission to write work orders', async () => {
    mockRoleSession(5, 'OPERATOR', {
      INCIDENTS: { read: true, write: true, delete: false, approve: false },
      WORK_ORDERS: { read: true, write: false, delete: false, approve: false },
      EQUIPMENT: { read: true, write: false, delete: false, approve: false },
    });
    renderPage();
    await waitFor(() => expect(vi.mocked(incidentsApi.getAll)).toHaveBeenCalled());
    expect(await screen.findByText(open.description as string)).toBeInTheDocument();
    expect(screen.queryByTestId(`convert-to-wo-btn-${open.id}`)).toBeNull();
  });
});
