import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Forbidden403Page } from '../components/common/Forbidden403Page';
import { usePermissions } from '../lib/auth/usePermissions';
import * as authProvider from '../app/providers/AuthProvider';
import { SettingsPage } from '../features/settings/SettingsPage';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import i18n from '../lib/i18n';

describe('RBAC Frontend Authorization and 403 Guards', () => {
  it('renders Forbidden403Page with error message and action button', () => {
    render(
      <MemoryRouter>
        <Forbidden403Page />
      </MemoryRouter>
    );

    expect(screen.getByTestId('forbidden-403-page')).toBeInTheDocument();
    expect(screen.getByText(i18n.t('common.forbiddenPage.code'))).toBeInTheDocument();
    expect(screen.getByText(i18n.t('common.forbiddenPage.title'))).toBeInTheDocument();
    expect(screen.getByTestId('return-dashboard-btn')).toBeInTheDocument();
  });

  it('evaluates Owner permissions as unrestricted across all modules', () => {
    vi.spyOn(authProvider, 'useAuth').mockReturnValue({
      user: {
        id: 1,
        company_id: 1,
        email: 'owner@empresa.com',
        first_name: 'Owner',
        is_owner: true,
        active: true,
        created_at: '2026-08-01T00:00:00Z',
        last_login: null,
        permissions: {},
      },
      company: null,
      isAuthenticated: true,
      isLoading: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshUserData: vi.fn(),
      sessionError: false,
      sessionExpired: false,
      acknowledgeSessionExpired: vi.fn(),
      retrySession: vi.fn(),
    replaceUser: vi.fn(),
    });

    const TestComponent = () => {
      const { isOwner, canRead, canWrite, canDelete, canApprove } = usePermissions();
      return (
        <div>
          <span data-testid="is-owner">{isOwner ? 'yes' : 'no'}</span>
          <span data-testid="can-read-roles">{canRead('ROLES') ? 'yes' : 'no'}</span>
          <span data-testid="can-write-wo">{canWrite('WORK_ORDERS') ? 'yes' : 'no'}</span>
          <span data-testid="can-delete-eq">{canDelete('EQUIPMENT') ? 'yes' : 'no'}</span>
          <span data-testid="can-approve-rep">{canApprove('REPORTS') ? 'yes' : 'no'}</span>
        </div>
      );
    };

    render(<TestComponent />);

    expect(screen.getByTestId('is-owner')).toHaveTextContent('yes');
    expect(screen.getByTestId('can-read-roles')).toHaveTextContent('yes');
    expect(screen.getByTestId('can-write-wo')).toHaveTextContent('yes');
    expect(screen.getByTestId('can-delete-eq')).toHaveTextContent('yes');
    expect(screen.getByTestId('can-approve-rep')).toHaveTextContent('yes');
  });

  it('evaluates granular permissions correctly for a regular technician user', () => {
    vi.spyOn(authProvider, 'useAuth').mockReturnValue({
      user: {
        id: 2,
        company_id: 1,
        email: 'tech@empresa.com',
        first_name: 'Tech',
        is_owner: false,
        active: true,
        created_at: '2026-08-01T00:00:00Z',
        last_login: null,
        permissions: {
          WORK_ORDERS: { read: true, write: true, delete: false, approve: false },
          EQUIPMENT: { read: true, write: false, delete: false, approve: false },
        },
      },
      company: null,
      isAuthenticated: true,
      isLoading: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshUserData: vi.fn(),
      sessionError: false,
      sessionExpired: false,
      acknowledgeSessionExpired: vi.fn(),
      retrySession: vi.fn(),
    replaceUser: vi.fn(),
    });

    const TestComponent = () => {
      const { isOwner, canRead, canWrite, canDelete, canApprove } = usePermissions();
      return (
        <div>
          <span data-testid="is-owner">{isOwner ? 'yes' : 'no'}</span>
          <span data-testid="can-read-wo">{canRead('WORK_ORDERS') ? 'yes' : 'no'}</span>
          <span data-testid="can-write-wo">{canWrite('WORK_ORDERS') ? 'yes' : 'no'}</span>
          <span data-testid="can-delete-wo">{canDelete('WORK_ORDERS') ? 'yes' : 'no'}</span>
          <span data-testid="can-read-roles">{canRead('ROLES') ? 'yes' : 'no'}</span>
          <span data-testid="can-write-eq">{canWrite('EQUIPMENT') ? 'yes' : 'no'}</span>
        </div>
      );
    };

    render(<TestComponent />);

    expect(screen.getByTestId('is-owner')).toHaveTextContent('no');
    expect(screen.getByTestId('can-read-wo')).toHaveTextContent('yes');
    expect(screen.getByTestId('can-write-wo')).toHaveTextContent('yes');
    expect(screen.getByTestId('can-delete-wo')).toHaveTextContent('no');
    expect(screen.getByTestId('can-read-roles')).toHaveTextContent('no');
    expect(screen.getByTestId('can-write-eq')).toHaveTextContent('no');
  });

  it('renders PermissionMatrixModal, enables interactive checkbox toggling and saves permissions via API', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react');
    const { PermissionMatrixModal } = await import('../features/roles/components/PermissionMatrixModal');
    const { rolesApi, permissionsApi } = await import('../lib/api/services');

    vi.spyOn(permissionsApi, 'getModules').mockResolvedValue([
      { id: 1, code: 'USERS', name: 'Personal y Usuarios' },
      { id: 2, code: 'EQUIPMENT', name: 'Inventario y Fichas Técnicas' },
    ]);

    vi.spyOn(permissionsApi, 'getAll').mockResolvedValue([
      { id: 101, module_id: 1, code: 'USERS_READ', read: true, write: false, delete: false, approve: false },
      { id: 102, module_id: 1, code: 'USERS_WRITE', read: true, write: true, delete: false, approve: false },
      { id: 201, module_id: 2, code: 'EQUIPMENT_READ', read: true, write: false, delete: false, approve: false },
    ]);

    vi.spyOn(rolesApi, 'getPermissions').mockResolvedValue([
      { id: 101, module_id: 1, code: 'USERS_READ', read: true, write: false, delete: false, approve: false },
    ]);

    const assignSpy = vi.spyOn(rolesApi, 'assignPermissions').mockResolvedValue([]);
    const onSaveSuccess = vi.fn();
    const onClose = vi.fn();

    const mockRole = {
      id: 5,
      company_id: 1,
      code: 'SUPERVISOR',
      name: 'Supervisor Técnico',
      description: 'Gestión y aprobación',
      system: false,
      active: true,
    };

    const { ToastProvider } = await import('../app/providers/ToastProvider');

    render(
      <ToastProvider>
        <PermissionMatrixModal
          isOpen={true}
          onClose={onClose}
          role={mockRole}
          onSaveSuccess={onSaveSuccess}
        />
      </ToastProvider>
    );

    // Verify modal elements render
    expect(screen.getByTestId('permission-matrix-modal')).toBeInTheDocument();
    expect(screen.getByText(i18n.t('rolesPage.matrix.title', { name: 'Supervisor Técnico' }))).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId('active-perms-counter')).toHaveTextContent('1');
    });

    // Toggle WRITE permission on USERS
    const writeBtn = screen.getByTestId('checkbox-users-write');
    fireEvent.click(writeBtn);

    await waitFor(() => {
      expect(screen.getByTestId('active-perms-counter')).toHaveTextContent('2');
    });

    // Select All
    const selectAllBtn = screen.getByTestId('select-all-perms-btn');
    fireEvent.click(selectAllBtn);

    await waitFor(() => {
      expect(screen.getByTestId('active-perms-counter')).toHaveTextContent(/^3$/);
    });

    // Save
    const saveBtn = screen.getByTestId('save-permissions-matrix-btn');
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(assignSpy).toHaveBeenCalled();
      expect(onSaveSuccess).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('hides Company Profile tab in SettingsPage from non-owner users', () => {
    vi.spyOn(authProvider, 'useAuth').mockReturnValue({
      user: {
        id: 2,
        company_id: 1,
        email: 'employee@empresa.com',
        first_name: 'Employee',
        is_owner: false,
        active: true,
        created_at: '2026-08-01T00:00:00Z',
        last_login: null,
        permissions: {},
      },
      company: null,
      isAuthenticated: true,
      isLoading: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshUserData: vi.fn(),
      sessionError: false,
      sessionExpired: false,
      acknowledgeSessionExpired: vi.fn(),
      retrySession: vi.fn(),
    replaceUser: vi.fn(),
    });

    render(
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter>
            <SettingsPage />
          </MemoryRouter>
        </ToastProvider>
      </ThemeProvider>
    );

    // Non-owner must NOT see the company profile tab or section
    expect(screen.queryByTestId('tab-company-profile')).not.toBeInTheDocument();
    expect(screen.queryByTestId('company-profile-section')).not.toBeInTheDocument();
  });
});
