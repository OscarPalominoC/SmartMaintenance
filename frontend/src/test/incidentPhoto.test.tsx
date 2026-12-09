/**
 * Final review: the operator could type any URL as the "photo" of a failure; it was
 * stored unchecked and shown nowhere. The field is gone from the form and the payloads.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { ToastProvider } from '../app/providers/ToastProvider';
import { incidentsApi } from '../lib/api/services';
import { MachineOperatorDashboard } from '../features/dashboard/MachineOperatorDashboard';
import type { Equipment, Incident, IncidentCreatePayload } from '../types/domain';

afterEach(() => vi.restoreAllMocks());

const EQUIPMENT = { id: 7, company_id: 1, code: 'PR-7', name: 'Prensa', status: 'ACTIVE', created_at: '' } as Equipment;

describe('incident photo URL', () => {
  it('the operator form has no photo URL field and sends no photo', async () => {
    const create = vi.spyOn(incidentsApi, 'create').mockResolvedValue({ id: 1 } as Incident);
    render(
      <ToastProvider>
        <BrowserRouter>
          <MachineOperatorDashboard equipments={[EQUIPMENT]} incidents={[]} onRefresh={() => {}} />
        </BrowserRouter>
      </ToastProvider>,
    );
    const form = await screen.findByTestId('report-failure-form');
    expect(screen.queryByText(i18n.t('operator.attachPhoto'))).not.toBeInTheDocument();
    expect(form.querySelector('input[type="text"]')).toBeNull();
    fireEvent.change(form.querySelector('textarea') as HTMLTextAreaElement, { target: { value: 'Fuga hidráulica' } });
    fireEvent.submit(form);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0]).not.toHaveProperty('photo');
  });

  it('the payload type does not accept a photo', () => {
    // @ts-expect-error photo is no longer part of the contract
    const payload: IncidentCreatePayload = { equipment_id: 1, photo: 'https://example.com/x.png' };
    expect(payload.equipment_id).toBe(1);
  });
});
