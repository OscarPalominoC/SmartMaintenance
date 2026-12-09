/**
 * C-23: a form cannot be sent twice. While the request is in flight a second submit
 * (double click, Enter twice) is ignored and the submit button shows it is busy.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { equipmentApi, incidentsApi, usersApi } from '../lib/api/services';
import { EquipmentPage } from '../features/equipment/EquipmentPage';
import { IncidentsPage } from '../features/incidents/IncidentsPage';
import { PersonnelPage } from '../features/personnel/PersonnelPage';
import { useSubmitGuard } from '../lib/ui/useSubmitGuard';
import { mockOwnerSession } from './fixtures/authSession';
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

/** A request that stays in flight until the test lets it finish. */
function pending<T>(value: T) {
  let finish: () => void = () => {};
  const promise = new Promise<T>((resolve) => (finish = () => resolve(value)));
  return { promise, finish };
}

beforeEach(async () => {
  await i18n.changeLanguage('es');
  mockOwnerSession();
  mockSampleApi();
});
afterEach(() => vi.restoreAllMocks());

describe('useSubmitGuard', () => {
  it('runs one call at a time and still stops the browser submit of the ignored one', async () => {
    const { promise, finish } = pending(undefined);
    const work = vi.fn((_event: React.FormEvent) => promise);
    let guard!: ReturnType<typeof useSubmitGuard>;
    const Probe = () => {
      guard = useSubmitGuard();
      return <span data-testid="busy">{String(guard.busy)}</span>;
    };
    render(<Probe />);
    const handler = guard.guard(work);
    const first = { preventDefault: vi.fn() };
    const second = { preventDefault: vi.fn() };
    act(() => {
      void handler(first as unknown as React.FormEvent);
      void handler(second as unknown as React.FormEvent);
    });
    expect(work).toHaveBeenCalledTimes(1);
    expect(second.preventDefault).toHaveBeenCalled();
    expect(screen.getByTestId('busy')).toHaveTextContent('true');
    await act(async () => finish());
    expect(screen.getByTestId('busy')).toHaveTextContent('false');
  });
});

describe('forms send once', () => {
  it('equipment', async () => {
    const { promise, finish } = pending(SAMPLE_EQUIPMENT[0]);
    const create = vi.spyOn(equipmentApi, 'create').mockReturnValue(promise);
    providers(<EquipmentPage />);
    await userEvent.click(await screen.findByRole('button', { name: i18n.t('equipment.addNew') }));
    const dialog = screen.getByRole('dialog');
    const form = dialog.querySelector('form') as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(create).toHaveBeenCalledTimes(1);
    expect(within(dialog).getByRole('button', { name: i18n.t('equipment.form.create') })).toBeDisabled();
    await act(async () => finish());
  });

  it('incident', async () => {
    const { promise, finish } = pending({ ...SAMPLE_EQUIPMENT[0], id: 99 } as never);
    const create = vi.spyOn(incidentsApi, 'create').mockReturnValue(promise);
    providers(<IncidentsPage />);
    await userEvent.click(await screen.findByRole('button', { name: i18n.t('incidents.reportIncident') }));
    const dialog = screen.getByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByLabelText(i18n.t('incidents.table.equipment')), String(SAMPLE_EQUIPMENT[0].id));
    const form = dialog.querySelector('form') as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(create).toHaveBeenCalledTimes(1);
    await act(async () => finish());
  });

  it('team member', async () => {
    const { promise, finish } = pending({ id: 77 } as never);
    const create = vi.spyOn(usersApi, 'create').mockReturnValue(promise);
    providers(<PersonnelPage />);
    await userEvent.click(await screen.findByRole('button', { name: i18n.t('personnel.newMember') }));
    const form = screen.getByRole('dialog').querySelector('form') as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(create).toHaveBeenCalledTimes(1);
    await act(async () => finish());
  });
});
