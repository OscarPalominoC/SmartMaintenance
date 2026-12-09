/**
 * C-23 (C-05 leftover): each Personnel tab reports its own load error. A failed roles
 * request no longer shows an empty "no roles" list, and a failed users request no longer
 * hides roles that did load.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { ApiError } from '../lib/api/client';
import { rolesApi, usersApi } from '../lib/api/services';
import { PersonnelPage } from '../features/personnel/PersonnelPage';
import { mockOwnerSession } from './fixtures/authSession';
import { mockSampleApi } from './fixtures/sampleApi';

const renderPage = () =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <PersonnelPage />
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

const loadFailed = () => i18n.t('common.errors.loadFailed');

beforeEach(async () => {
  await i18n.changeLanguage('es');
  mockOwnerSession();
  mockSampleApi();
});
afterEach(() => vi.restoreAllMocks());

describe('C-23: Personnel errors per tab', () => {
  it('a roles failure shows an error on the roles tab, while the users tab still works', async () => {
    vi.spyOn(rolesApi, 'getAll').mockRejectedValue(new ApiError(500, 'boom'));
    renderPage();
    expect(await screen.findByText('owner@test.local')).toBeInTheDocument();
    expect(screen.queryByText(loadFailed())).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: i18n.t('personnel.tabs.rolesCount', { count: 0 }) }));
    expect(await screen.findByText(loadFailed())).toBeInTheDocument();
  });

  it('a users failure shows an error on the users tab, while the roles tab still lists roles', async () => {
    vi.spyOn(usersApi, 'getAll').mockRejectedValue(new ApiError(500, 'boom'));
    vi.spyOn(rolesApi, 'getAll').mockResolvedValue([
      { id: 9, company_id: 1, code: 'PLANNER', name: 'Planificador', system: false, active: true },
    ] as never);
    renderPage();
    expect(await screen.findByText(loadFailed())).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: i18n.t('personnel.tabs.rolesCount', { count: 1 }) }));
    expect(await screen.findByText('Planificador')).toBeInTheDocument();
    expect(screen.queryByText(loadFailed())).not.toBeInTheDocument();
  });

  it('retrying from a tab reloads and clears its error', async () => {
    const getAll = vi.spyOn(usersApi, 'getAll').mockRejectedValueOnce(new ApiError(500, 'boom'));
    renderPage();
    const error = (await screen.findByText(loadFailed())).closest('div') as HTMLElement;
    await userEvent.click(within(error).getByRole('button', { name: i18n.t('common.errors.retry') }));
    expect(await screen.findByText('owner@test.local')).toBeInTheDocument();
    expect(getAll).toHaveBeenCalledTimes(2);
  });
});
