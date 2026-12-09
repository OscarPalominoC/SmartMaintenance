/**
 * C-23: a new role is created with its permissions in one request, so a failure never
 * leaves an empty role behind (the second "assign permissions" call is gone).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { permissionsApi, rolesApi } from '../lib/api/services';
import { RolesPage } from '../features/roles/RolesPage';
import { mockOwnerSession } from './fixtures/authSession';
import { mockSampleApi } from './fixtures/sampleApi';

beforeEach(async () => {
  await i18n.changeLanguage('es');
  mockOwnerSession();
  mockSampleApi();
  vi.spyOn(permissionsApi, 'getModules').mockResolvedValue([{ id: 1, code: 'USERS', name: 'Usuarios' }] as never);
  vi.spyOn(permissionsApi, 'getAll').mockResolvedValue([
    { id: 11, module_id: 1, code: 'USERS_READ', read: true, write: false, delete: false, approve: false },
  ] as never);
});
afterEach(() => vi.restoreAllMocks());

describe('C-23: atomic role creation', () => {
  it('sends the selected permissions with the create request and makes no second call', async () => {
    const create = vi.spyOn(rolesApi, 'create').mockResolvedValue({ id: 40 } as never);
    const assign = vi.spyOn(rolesApi, 'assignPermissions').mockResolvedValue([] as never);
    render(
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <BrowserRouter>
              <RolesPage />
            </BrowserRouter>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>,
    );
    await userEvent.click(await screen.findByTestId('create-role-btn'));
    await userEvent.type(screen.getByTestId('role-code-input'), 'PLANNER');
    await userEvent.type(screen.getByTestId('role-name-input'), 'Planner');
    await userEvent.click(await screen.findByTestId('perm-checkbox-users_read'));
    await userEvent.click(screen.getByTestId('save-role-btn'));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ code: 'PLANNER', name: 'Planner', permission_ids: [11] })),
    );
    expect(assign).not.toHaveBeenCalled();
  });
});
