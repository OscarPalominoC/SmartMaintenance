/** C-07: the UI shows only what the server allows (audit = owner or ADMIN; KPIs need REPORTS:read). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { ApiError } from '../lib/api/client';
import { authApi, companyApi, incidentsApi, reportsApi } from '../lib/api/services';
import { tokenStorage } from '../lib/auth/tokenStorage';
import { mockSampleApi } from './fixtures/sampleApi';
import type { User } from '../types/domain';

const role = (code: string) => ({ id: 1, company_id: 1, code, name: code, system: true, active: true });

const sessionAs = (overrides: Partial<User>) => {
  tokenStorage.setTokens('t', 'r');
  vi.spyOn(authApi, 'getMe').mockResolvedValue({
    id: 5, company_id: 1, first_name: 'U', last_name: 'X', email: 'u@example.com',
    is_owner: false, active: true, created_at: '', roles: [], permissions: {}, ...overrides,
  } as User);
  vi.spyOn(companyApi, 'getMe').mockResolvedValue({ id: 1, name: 'Co', active: true, created_at: '' } as never);
};

const renderApp = async (path: string) => {
  const { AppRouter } = await import('../app/router');
  return render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[path]}>
            <AppRouter />
          </MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );
};

afterEach(() => vi.restoreAllMocks());

describe('Audit log visibility matches the server (owner or ADMIN)', () => {
  it('an OPERATOR does not see the audit link', async () => {
    mockSampleApi();
    sessionAs({ roles: [role('OPERATOR')] as never });
    await renderApp('/dashboard');
    await screen.findByTestId('sidebar-nav');
    expect(screen.queryByRole('link', { name: i18n.t('nav.audit') })).not.toBeInTheDocument();
  });

  it('an ADMIN sees the audit link and can open the audit page', async () => {
    mockSampleApi();
    sessionAs({ roles: [role('ADMIN')] as never });
    await renderApp('/audit');
    expect(await screen.findByRole('link', { name: i18n.t('nav.audit') })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('forbidden-403-page')).not.toBeInTheDocument());
  });
});

describe('Dashboard without REPORTS:read', () => {
  it('hides the KPI block silently (no error state, no "forbidden" toast)', async () => {
    mockSampleApi();
    vi.mocked(reportsApi.getDashboardMetrics).mockRejectedValue(new ApiError(403, 'Forbidden'));
    sessionAs({ roles: [role('OPERATOR')] as never });
    await renderApp('/dashboard');
    await screen.findByTestId('dashboard-page');
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId('dashboard-kpi-error')).not.toBeInTheDocument();
    expect(screen.queryByText(i18n.t('common.errors.forbidden'))).not.toBeInTheDocument();
  });
});

describe('Permission matrix with *_ALL permissions (seeded for OWNER/ADMIN)', () => {
  const catalog = [
    { id: 11, module_id: 1, code: 'USERS_READ', read: true, write: false, delete: false, approve: false },
    { id: 12, module_id: 1, code: 'USERS_WRITE', read: true, write: true, delete: false, approve: false },
    { id: 13, module_id: 1, code: 'USERS_DELETE', read: true, write: true, delete: true, approve: false },
    { id: 14, module_id: 1, code: 'USERS_APPROVE', read: true, write: true, delete: false, approve: true },
    { id: 15, module_id: 1, code: 'USERS_ALL', read: true, write: true, delete: true, approve: true },
  ];

  it('shows USERS_ALL as all four cells checked and removes it when one cell is unchecked', async () => {
    const services = await import('../lib/api/services');
    const { PermissionMatrixModal } = await import('../features/roles/components/PermissionMatrixModal');
    const userEvent = (await import('@testing-library/user-event')).default;
    vi.spyOn(services.permissionsApi, 'getModules').mockResolvedValue([{ id: 1, code: 'USERS', name: 'Usuarios' }] as never);
    vi.spyOn(services.permissionsApi, 'getAll').mockResolvedValue(catalog as never);
    vi.spyOn(services.rolesApi, 'getPermissions').mockResolvedValue([catalog[4]] as never);
    const assign = vi.spyOn(services.rolesApi, 'assignPermissions').mockResolvedValue([] as never);
    render(
      <ToastProvider>
        <PermissionMatrixModal isOpen onClose={() => {}} role={{ id: 2, company_id: 1, code: 'ADMIN', name: 'Admin', system: true, active: true } as never} />
      </ToastProvider>,
    );
    const write = await screen.findByTestId('checkbox-users-write');
    for (const action of ['read', 'write', 'delete', 'approve']) {
      expect(screen.getByTestId(`checkbox-users-${action}`).getAttribute('aria-pressed')).toBe('true');
    }
    await userEvent.click(write);
    await userEvent.click(screen.getByTestId('save-permissions-matrix-btn'));
    await waitFor(() => expect(assign).toHaveBeenCalled());
    const saved = [...(assign.mock.calls[0][1] as number[])].sort();
    expect(saved).toEqual([11]); // ALL removed; DELETE/APPROVE imply WRITE, so only READ remains
  });
});

describe('C-07 code review follow-ups (frontend)', () => {
  it('while incidents load the urgent badge never claims zero (C-23)', async () => {
    mockSampleApi();
    vi.mocked(incidentsApi.getAll).mockReturnValue(new Promise(() => undefined) as never);
    sessionAs({ roles: [role('OPERATOR')] as never });
    await renderApp('/dashboard');
    await screen.findByTestId('dashboard-page');
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText(`0 ${i18n.t('dashboard.urgent')}`)).not.toBeInTheDocument();
    expect(screen.queryByText(i18n.t('dashboard.noCriticalAlerts'))).not.toBeInTheDocument();
    expect(screen.getByTestId('urgent-badge')).toHaveAttribute('aria-busy', 'true');
  });

  it('when incidents fail the alerts say so instead of "no critical alerts" (C-23)', async () => {
    mockSampleApi();
    vi.mocked(incidentsApi.getAll).mockRejectedValue(new ApiError(500, 'boom'));
    sessionAs({ roles: [role('OPERATOR')] as never });
    await renderApp('/dashboard');
    expect(await screen.findByText(i18n.t('dashboard.alertsUnavailable'))).toBeInTheDocument();
    expect(screen.queryByText(`0 ${i18n.t('dashboard.urgent')}`)).not.toBeInTheDocument();
    expect(screen.queryByText(i18n.t('dashboard.noCriticalAlerts'))).not.toBeInTheDocument();
  });

  it('without REPORTS:read the dashboard hides charts and counts urgent alerts from real incidents', async () => {
    mockSampleApi();
    vi.mocked(reportsApi.getDashboardMetrics).mockRejectedValue(new ApiError(403, 'Forbidden'));
    sessionAs({ roles: [role('OPERATOR')] as never });
    await renderApp('/dashboard');
    await screen.findByTestId('dashboard-page');
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText(i18n.t('dashboard.maintenanceTrends'))).not.toBeInTheDocument();
    expect(screen.queryByText(i18n.t('dashboard.equipmentStatus'))).not.toBeInTheDocument();
    // SAMPLE_INCIDENTS has one OPEN incident: the badge reflects it, never a placeholder 0.
    expect(await screen.findByText(`1 ${i18n.t('dashboard.urgent')}`)).toBeInTheDocument();
  });

  it('unchecking READ on a module granted via *_ALL removes every action (permissions are cumulative)', async () => {
    const services = await import('../lib/api/services');
    const { PermissionMatrixModal } = await import('../features/roles/components/PermissionMatrixModal');
    const userEvent = (await import('@testing-library/user-event')).default;
    const catalog = [
      { id: 11, module_id: 1, code: 'USERS_READ', read: true, write: false, delete: false, approve: false },
      { id: 12, module_id: 1, code: 'USERS_WRITE', read: true, write: true, delete: false, approve: false },
      { id: 13, module_id: 1, code: 'USERS_DELETE', read: true, write: true, delete: true, approve: false },
      { id: 14, module_id: 1, code: 'USERS_APPROVE', read: true, write: true, delete: false, approve: true },
      { id: 15, module_id: 1, code: 'USERS_ALL', read: true, write: true, delete: true, approve: true },
    ];
    vi.spyOn(services.permissionsApi, 'getModules').mockResolvedValue([{ id: 1, code: 'USERS', name: 'Usuarios' }] as never);
    vi.spyOn(services.permissionsApi, 'getAll').mockResolvedValue(catalog as never);
    vi.spyOn(services.rolesApi, 'getPermissions').mockResolvedValue([catalog[4]] as never);
    const assign = vi.spyOn(services.rolesApi, 'assignPermissions').mockResolvedValue([] as never);
    render(
      <ToastProvider>
        <PermissionMatrixModal isOpen onClose={() => {}} role={{ id: 2, company_id: 1, code: 'ADMIN', name: 'Admin', system: true, active: true } as never} />
      </ToastProvider>,
    );
    await userEvent.click(await screen.findByTestId('checkbox-users-read'));
    for (const action of ['read', 'write', 'delete', 'approve']) {
      expect(screen.getByTestId(`checkbox-users-${action}`).getAttribute('aria-pressed')).toBe('false');
    }
    await userEvent.click(screen.getByTestId('save-permissions-matrix-btn'));
    await waitFor(() => expect(assign).toHaveBeenCalledWith(2, []));
  });

  it('an explicit WRITE grant shows READ as granted too (it is implied server-side)', async () => {
    const services = await import('../lib/api/services');
    const { PermissionMatrixModal } = await import('../features/roles/components/PermissionMatrixModal');
    vi.spyOn(services.permissionsApi, 'getModules').mockResolvedValue([{ id: 1, code: 'USERS', name: 'Usuarios' }] as never);
    vi.spyOn(services.permissionsApi, 'getAll').mockResolvedValue([
      { id: 11, module_id: 1, code: 'USERS_READ', read: true, write: false, delete: false, approve: false },
      { id: 12, module_id: 1, code: 'USERS_WRITE', read: true, write: true, delete: false, approve: false },
    ] as never);
    vi.spyOn(services.rolesApi, 'getPermissions').mockResolvedValue([{ id: 12 }] as never);
    render(
      <ToastProvider>
        <PermissionMatrixModal isOpen onClose={() => {}} role={{ id: 3, company_id: 1, code: 'X', name: 'X', system: false, active: true } as never} />
      </ToastProvider>,
    );
    expect(await screen.findByTestId('checkbox-users-read')).toHaveAttribute('aria-pressed', 'true');
  });

  it('an inactive ADMIN role does not grant the audit link', async () => {
    mockSampleApi();
    sessionAs({ roles: [{ ...role('ADMIN'), active: false }] as never });
    await renderApp('/dashboard');
    await screen.findByTestId('sidebar-nav');
    expect(screen.queryByRole('link', { name: i18n.t('nav.audit') })).not.toBeInTheDocument();
  });

  it('the alerts link is hidden without MAINTENANCE:read', async () => {
    mockSampleApi();
    sessionAs({ roles: [role('CUSTOM')] as never, permissions: { WORK_ORDERS: { read: true, write: false, delete: false, approve: false } } as never });
    await renderApp('/dashboard');
    await screen.findByTestId('sidebar-nav');
    expect(screen.queryByTestId('nav-alerts-link')).not.toBeInTheDocument();
  });

  it('read-only report roles do not get the "generate report" actions', async () => {
    mockSampleApi();
    sessionAs({ roles: [role('SUPERVISOR')] as never, permissions: { REPORTS: { read: true, write: false, delete: false, approve: false } } as never });
    await renderApp('/reports');
    await screen.findByTestId('kpi-total-equipment');
    expect(screen.queryByRole('button', { name: new RegExp(i18n.t('reports.generate')) })).not.toBeInTheDocument();
    expect(screen.queryByTestId('export-pdf-btn')).not.toBeInTheDocument();
  });
});

describe('C-07 second review: evidence/signature UI follows SIGNATURES permissions', () => {
  const perms = (p: Record<string, Partial<Record<'read' | 'write' | 'delete' | 'approve', boolean>>>) =>
    Object.fromEntries(Object.entries(p).map(([k, v]) => [k, { read: false, write: false, delete: false, approve: false, ...v }]));

  it('without SIGNATURES:read the evidence and signature tabs are not shown', async () => {
    mockSampleApi();
    sessionAs({ roles: [role('OPERATOR')] as never, permissions: perms({ WORK_ORDERS: { read: true } }) as never });
    const userEvent = (await import('@testing-library/user-event')).default;
    await renderApp('/work-orders');
    await userEvent.click((await screen.findAllByTestId('wo-view-btn'))[0]);
    await screen.findByTestId('wo-tab-activities');
    expect(screen.queryByTestId('wo-tab-evidences')).not.toBeInTheDocument();
    expect(screen.queryByTestId('wo-tab-signatures')).not.toBeInTheDocument();
  });

  it('with SIGNATURES:read only, no capture or signing actions are offered', async () => {
    mockSampleApi();
    sessionAs({
      roles: [role('EXTERNAL_CLIENT')] as never,
      permissions: perms({ WORK_ORDERS: { read: true, write: true }, SIGNATURES: { read: true } }) as never,
    });
    const userEvent = (await import('@testing-library/user-event')).default;
    await renderApp('/work-orders');
    await userEvent.click((await screen.findAllByTestId('wo-view-btn'))[0]);
    await userEvent.click(await screen.findByTestId('wo-tab-evidences'));
    expect(screen.queryByTestId('camera-evidence-capture')).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId('wo-tab-signatures'));
    expect(screen.queryByRole('button', { name: /Firmar en Pantalla/ })).not.toBeInTheDocument();
  });
});

describe('Incidents are reachable from the menu (C-26)', () => {
  const perm = { read: true, write: true, delete: false, approve: false };

  it('an OPERATOR with INCIDENTS:write sees the incidents link and opens the page', async () => {
    mockSampleApi();
    sessionAs({ roles: [role('OPERATOR')] as never, permissions: { INCIDENTS: perm } as never });
    await renderApp('/dashboard');
    await screen.findByTestId('sidebar-nav');
    const link = await screen.findByRole('link', { name: i18n.t('nav.incidents') });
    expect(link).toHaveAttribute('href', '/incidents');
  });

  it('the incidents link is hidden without INCIDENTS:read', async () => {
    mockSampleApi();
    sessionAs({ roles: [role('CUSTOM')] as never, permissions: { WORK_ORDERS: perm } as never });
    await renderApp('/dashboard');
    await screen.findByTestId('sidebar-nav');
    expect(screen.queryByRole('link', { name: i18n.t('nav.incidents') })).not.toBeInTheDocument();
  });
});
