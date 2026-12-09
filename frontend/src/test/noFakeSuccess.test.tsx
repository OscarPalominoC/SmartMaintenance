/**
 * C-05 / H-02: pages must show API failures and real (possibly empty) data.
 * They used to insert invented rows when a request failed — or even when the
 * API correctly returned an empty list — so a 403/422 looked like a success.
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
import { EquipmentPage } from '../features/equipment/EquipmentPage';
import { WorkOrdersPage } from '../features/maintenance/WorkOrdersPage';
import { IncidentsPage } from '../features/incidents/IncidentsPage';
import { ApiError } from '../lib/api/client';
import { equipmentApi, incidentsApi, usersApi, workOrdersApi } from '../lib/api/services';
import { mockOwnerSession } from './fixtures/authSession';
import { mockSampleApi, pageOf, SAMPLE_EQUIPMENT, SAMPLE_WORK_ORDERS } from './fixtures/sampleApi';

const renderPage = (page: React.ReactNode) =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>{page}</BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

beforeEach(async () => {
  mockOwnerSession();
  mockSampleApi();
  await i18n.changeLanguage('es');
});
afterEach(() => vi.restoreAllMocks());

describe('EquipmentPage', () => {
  it('shows the empty state (not invented equipment) when the company has none', async () => {
    vi.mocked(equipmentApi.getAll).mockResolvedValue([]);
    renderPage(<EquipmentPage />);
    expect(await screen.findByText(i18n.t('equipment.empty'))).toBeInTheDocument();
    expect(screen.queryByText(/Haas VF-2SS/)).not.toBeInTheDocument();
  });

  it('shows an error state with retry when loading fails', async () => {
    vi.mocked(equipmentApi.getAll).mockRejectedValueOnce(new ApiError(500, 'boom'));
    renderPage(<EquipmentPage />);
    expect(await screen.findByText(i18n.t('common.errors.loadFailed'))).toBeInTheDocument();
    expect(screen.queryByText(/Haas VF-2SS/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: i18n.t('common.errors.retry') }));
    expect(await screen.findByText(/Haas VF-2SS/)).toBeInTheDocument();
  });

  it('keeps the status unchanged and shows the reason when archiving is forbidden', async () => {
    vi.mocked(equipmentApi.update).mockRejectedValue(new ApiError(403, 'Forbidden'));
    renderPage(<EquipmentPage />);
    const archiveButtons = await screen.findAllByTestId('eq-archive-btn');
    await userEvent.click(archiveButtons[0]);
    expect(await screen.findByText(i18n.t('common.errors.forbidden'))).toBeInTheDocument();
    expect(equipmentApi.update).toHaveBeenCalledWith(SAMPLE_EQUIPMENT[0].id, { status: 'DECOMMISSIONED' });
  });
});

describe('WorkOrdersPage', () => {
  it('the list footer counts the real orders, not an invented "1 to 10 of 42" (C-22)', async () => {
    renderPage(<WorkOrdersPage />);
    expect(await screen.findByTestId('wo-list-count')).toHaveTextContent(
      i18n.t('workOrders.pagination.count', { count: SAMPLE_WORK_ORDERS.length }),
    );
    expect(screen.queryByText(/42/)).not.toBeInTheDocument();
  });

  it('shows an error state (not invented orders) when loading fails', async () => {
    vi.mocked(workOrdersApi.getAll).mockRejectedValue(new ApiError(503, 'down'));
    renderPage(<WorkOrdersPage />);
    expect(await screen.findByText(i18n.t('common.errors.loadFailed'))).toBeInTheDocument();
    expect(screen.queryByText(SAMPLE_WORK_ORDERS[0].description as string)).not.toBeInTheDocument();
  });

  it('shows the reason and keeps the order when archiving is rejected', async () => {
    vi.mocked(workOrdersApi.update).mockRejectedValue(new ApiError(409, 'Invalid status transition', { detail: 'Invalid status transition' }));
    renderPage(<WorkOrdersPage />);
    const archive = await screen.findAllByTestId('wo-archive-btn');
    await userEvent.click(archive[0]);
    expect(await screen.findByText('Invalid status transition')).toBeInTheDocument();
  });
});

describe('IncidentsPage', () => {
  it('shows an error state (not invented incidents) when loading fails', async () => {
    vi.mocked(incidentsApi.getAll).mockRejectedValue(new ApiError(500, 'boom'));
    renderPage(<IncidentsPage />);
    expect(await screen.findByText(i18n.t('common.errors.loadFailed'))).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/Sobrecalentamiento excesivo del motor/)).not.toBeInTheDocument());
  });
});

describe('AlertsPage', () => {
  it('shows an error state (not invented alerts) when loading fails', async () => {
    const { AlertsPage } = await import('../features/alerts/AlertsPage');
    const { alertsApi } = await import('../lib/api/services');
    vi.mocked(alertsApi.getAll).mockRejectedValue(new ApiError(500, 'boom'));
    renderPage(<AlertsPage />);
    expect(await screen.findByText(i18n.t('common.errors.loadFailed'))).toBeInTheDocument();
    expect(screen.queryByText(/Spindle Bearing Failure/)).not.toBeInTheDocument();
  });
});

describe('PersonnelPage', () => {
  it('does not pretend a user was deactivated when the API refuses', async () => {
    const { PersonnelPage } = await import('../features/personnel/PersonnelPage');
    const { usersApi } = await import('../lib/api/services');
    vi.spyOn(usersApi, 'update').mockRejectedValue(new ApiError(403, 'Forbidden'));
    vi.spyOn(usersApi, 'deactivate').mockRejectedValue(new ApiError(403, 'Forbidden'));
    renderPage(<PersonnelPage />);
    const buttons = await screen.findAllByTestId('user-deactivate-btn');
    await userEvent.click(buttons[buttons.length - 1]);
    expect(await screen.findByText(i18n.t('common.errors.forbidden'))).toBeInTheDocument();
    expect(screen.queryByText(/localmente/)).not.toBeInTheDocument();
  });
});

describe('PermissionMatrixModal (no invented catalog, no silent permission loss)', () => {
  const role = { id: 7, company_id: 1, code: 'SUPERVISOR', name: 'Supervisor', system: true, active: true };
  const renderMatrix = async () => {
    const { PermissionMatrixModal } = await import('../features/roles/components/PermissionMatrixModal');
    return renderPage(<PermissionMatrixModal isOpen onClose={() => {}} role={role as never} />);
  };
  const catalog = [
    { id: 11, module_id: 1, code: 'USERS_READ', read: true, write: false, delete: false, approve: false },
    { id: 12, module_id: 1, code: 'USERS_WRITE', read: true, write: true, delete: false, approve: false },
  ];

  it("blocks saving when the role's current permissions cannot be loaded", async () => {
    const { permissionsApi, rolesApi } = await import('../lib/api/services');
    vi.mocked(permissionsApi.getModules).mockResolvedValue([{ id: 1, code: 'USERS', name: 'Usuarios' }] as never);
    vi.mocked(permissionsApi.getAll).mockResolvedValue(catalog as never);
    vi.spyOn(rolesApi, 'getPermissions').mockRejectedValue(new ApiError(500, 'boom'));
    const assign = vi.spyOn(rolesApi, 'assignPermissions').mockResolvedValue([] as never);
    await renderMatrix();
    expect(await screen.findByText(i18n.t('rolesPage.matrix.loadError'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /guardar|save/i })).toBeDisabled();
    expect(assign).not.toHaveBeenCalled();
  });

  it('shows the real (empty) assignment instead of pre-selecting default permissions', async () => {
    const { permissionsApi, rolesApi } = await import('../lib/api/services');
    vi.mocked(permissionsApi.getModules).mockResolvedValue([{ id: 1, code: 'USERS', name: 'Usuarios' }] as never);
    vi.mocked(permissionsApi.getAll).mockResolvedValue(catalog as never);
    vi.spyOn(rolesApi, 'getPermissions').mockResolvedValue([]);
    await renderMatrix();
    await waitFor(() => expect(screen.getByTestId('active-perms-counter')).toHaveTextContent('0'));
  });

  it('never invents permission ids when the catalog cannot be loaded', async () => {
    const { permissionsApi, rolesApi } = await import('../lib/api/services');
    vi.mocked(permissionsApi.getModules).mockRejectedValue(new ApiError(500, 'boom'));
    vi.mocked(permissionsApi.getAll).mockRejectedValue(new ApiError(500, 'boom'));
    vi.spyOn(rolesApi, 'getPermissions').mockResolvedValue([]);
    await renderMatrix();
    expect(await screen.findByText(i18n.t('rolesPage.matrix.loadError'))).toBeInTheDocument();
    expect(screen.queryByTestId('checkbox-users-read')).not.toBeInTheDocument();
  });
});

describe('SettingsPage', () => {
  it('reports a failed company save as an error, never as saved', async () => {
    const { SettingsPage } = await import('../features/settings/SettingsPage');
    const services = await import('../lib/api/services');
    vi.spyOn(services.companyApi, 'updateMyCompany').mockRejectedValue(new ApiError(422, 'Invalid NIT'));
    vi.spyOn(services.companyApi, 'getMyCompany').mockResolvedValue({ id: 1, name: 'Empresa de Pruebas S.A.S.', active: true, created_at: '' } as never);
    renderPage(<SettingsPage />);
    await userEvent.click(await screen.findByTestId('tab-company-profile'));
    await userEvent.click(await screen.findByTestId('save-company-btn'));
    expect(await screen.findByText(i18n.t('common.errors.validation'))).toBeInTheDocument();
    expect(screen.queryByText(i18n.t('settings.company.saveSuccessLocal'))).not.toBeInTheDocument();
  });
});

describe('SettingsPage company load failure', () => {
  it('blocks saving (no placeholder company data can overwrite the real one)', async () => {
    const { SettingsPage } = await import('../features/settings/SettingsPage');
    const services = await import('../lib/api/services');
    vi.spyOn(services.companyApi, 'getMyCompany').mockRejectedValue(new ApiError(503, 'down'));
    const save = vi.spyOn(services.companyApi, 'updateMyCompany').mockResolvedValue({} as never);
    renderPage(<SettingsPage />);
    await userEvent.click(await screen.findByTestId('tab-company-profile'));
    expect(await screen.findByTestId('save-company-btn')).toBeDisabled();
    expect(screen.getByTestId('company-name-input')).not.toHaveValue('SmartMaintenance Tenant');
    expect(save).not.toHaveBeenCalled();
  });
});

describe('Remaining pages never invent data', () => {
  it('Dashboard shows only API data (no invented KPIs or incidents)', async () => {
    const { DashboardPage } = await import('../features/dashboard/DashboardPage');
    const services = await import('../lib/api/services');
    vi.spyOn(services.reportsApi, 'getDashboardMetrics').mockRejectedValue(new ApiError(500, 'boom'));
    vi.mocked(services.incidentsApi.getAll).mockResolvedValue([]);
    renderPage(<DashboardPage />);
    expect(await screen.findByText(i18n.t('common.errors.server'))).toBeInTheDocument();
    expect(screen.queryByText(/Sobrecalentamiento en banda transportadora principal/)).not.toBeInTheDocument();
  });

  it('Reports list failure shows an error state, not invented reports', async () => {
    const { ReportsPage } = await import('../features/reports/ReportsPage');
    const services = await import('../lib/api/services');
    vi.mocked(services.reportsApi.getAll).mockRejectedValue(new ApiError(500, 'boom'));
    vi.spyOn(services.reportsApi, 'getDashboardMetrics').mockRejectedValue(new ApiError(500, 'boom'));
    renderPage(<ReportsPage />);
    expect((await screen.findAllByText(i18n.t('common.errors.loadFailed'))).length).toBeGreaterThan(0);
    expect(screen.queryByText(/report_1_maintenance_report/)).not.toBeInTheDocument();
  });

  it('Audit failure shows an error state, not invented logs', async () => {
    const { AuditPage } = await import('../features/audit/AuditPage');
    const services = await import('../lib/api/services');
    vi.mocked(services.auditApi.getPage).mockRejectedValue(new ApiError(403, 'Forbidden'));
    renderPage(<AuditPage />);
    expect(await screen.findByText(i18n.t('common.errors.loadFailed'))).toBeInTheDocument();
    expect(screen.queryByText('192.168.1.100')).not.toBeInTheDocument();
  });

  it('Global search failure shows no dummy results', async () => {
    const { GlobalSearchModal } = await import('../components/common/GlobalSearchModal');
    const services = await import('../lib/api/services');
    vi.spyOn(services.searchApi, 'search').mockRejectedValue(new ApiError(500, 'boom'));
    renderPage(<GlobalSearchModal isOpen onClose={() => {}} />);
    await userEvent.type(await screen.findByTestId('global-search-input'), 'zeta');
    expect(await screen.findByText(i18n.t('common.errors.server'))).toBeInTheDocument();
    expect(screen.queryByText(/Equipo - zeta/)).not.toBeInTheDocument();
  });

  it('Notification bell failure shows no invented notifications', async () => {
    const { AppLayout } = await import('../components/layout/AppLayout');
    const services = await import('../lib/api/services');
    vi.mocked(services.notificationsApi.getAll).mockRejectedValue(new ApiError(500, 'boom'));
    renderPage(<AppLayout><div>content</div></AppLayout>);
    await userEvent.click(await screen.findByTestId('notification-bell'));
    expect(screen.queryByText('OT #1 Asignada')).not.toBeInTheDocument();
  });
});

describe('CalendarPage', () => {
  it('shows an error state (not invented plans/events) when loading fails', async () => {
    const { CalendarPage } = await import('../features/calendar/CalendarPage');
    const services = await import('../lib/api/services');
    vi.mocked(services.maintenanceApi.getCalendar).mockRejectedValue(new ApiError(500, 'boom'));
    vi.mocked(services.maintenanceApi.getPlans).mockRejectedValue(new ApiError(500, 'boom'));
    renderPage(<CalendarPage />);
    expect(await screen.findByText(i18n.t('common.errors.loadFailed'))).toBeInTheDocument();
    expect(screen.queryByText(/Inspección periódica de bombas/)).not.toBeInTheDocument();
  });
});

describe('C-05 code review follow-ups', () => {
  it('roles without USERS:read get no "forbidden" toast on the dashboard (optional list)', async () => {
    const { DashboardPage } = await import('../features/dashboard/DashboardPage');
    const services = await import('../lib/api/services');
    vi.spyOn(services.reportsApi, 'getDashboardMetrics').mockResolvedValue({
      total_equipment: 0, active_equipment: 0, open_work_orders: 0, in_progress_work_orders: 0,
      completed_work_orders: 0, open_incidents: 0, overdue_maintenances: 0,
    } as never);
    vi.mocked(services.usersApi.getAll).mockRejectedValue(new ApiError(403, 'Forbidden'));
    renderPage(<DashboardPage />);
    await screen.findByTestId('dashboard-page');
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(i18n.t('common.errors.forbidden'))).not.toBeInTheDocument();
  });

  it('roles without USERS:read get no "forbidden" toast on work orders', async () => {
    vi.mocked(usersApi.getAll).mockRejectedValue(new ApiError(403, 'Forbidden'));
    renderPage(<WorkOrdersPage />);
    await screen.findAllByTestId('wo-archive-btn');
    expect(screen.queryByText(i18n.t('common.errors.forbidden'))).not.toBeInTheDocument();
  });

  it('a creating plan without maintenance type is blocked client-side', async () => {
    const { CalendarPage } = await import('../features/calendar/CalendarPage');
    const services = await import('../lib/api/services');
    const create = vi.spyOn(services.maintenanceApi, 'createPlan').mockResolvedValue({} as never);
    renderPage(<CalendarPage />);
    await userEvent.click(await screen.findByRole('button', { name: i18n.t('calendar.newPlan') }));
    const typeSelect = await screen.findByLabelText(i18n.t('calendar.planForm.type'));
    expect(typeSelect).toBeRequired();
    fireEvent.submit(typeSelect.closest('form') as HTMLFormElement);
    expect(create).not.toHaveBeenCalled();
  });

  it('a failed incident conversion changes nothing and can be retried (C-29: atomic)', async () => {
    const convert = vi.spyOn(incidentsApi, 'convert').mockRejectedValue(new ApiError(500, 'boom'));
    renderPage(<IncidentsPage />);
    await userEvent.click(await screen.findByTestId('convert-to-wo-btn-4'));
    expect(await screen.findByText(i18n.t('common.errors.server'), { exact: false })).toBeInTheDocument();
    expect(screen.getByTestId('convert-to-wo-btn-4')).toBeEnabled();
    await userEvent.click(screen.getByTestId('convert-to-wo-btn-4'));
    expect(convert).toHaveBeenCalledTimes(2);
  });

  it('a single outage produces a single toast per load', async () => {
    const services = await import('../lib/api/services');
    for (const fn of [services.workOrdersApi.getAll, services.equipmentApi.getAll, services.usersApi.getAll, services.maintenanceApi.getTypes]) {
      vi.mocked(fn).mockRejectedValue(new ApiError(0, 'Failed to fetch'));
    }
    renderPage(<WorkOrdersPage />);
    await screen.findByText(i18n.t('common.errors.loadFailed'));
    expect(screen.getAllByText(i18n.t('common.errors.network'))).toHaveLength(1);
  });

  it('Audit error state offers retry', async () => {
    const { AuditPage } = await import('../features/audit/AuditPage');
    const services = await import('../lib/api/services');
    vi.mocked(services.auditApi.getPage).mockRejectedValueOnce(new ApiError(500, 'boom')).mockResolvedValueOnce(pageOf([]));
    renderPage(<AuditPage />);
    await userEvent.click(await screen.findByRole('button', { name: i18n.t('common.errors.retry') }));
    await waitFor(() => expect(services.auditApi.getPage).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText(i18n.t('common.errors.loadFailed'))).not.toBeInTheDocument());
  });

  it('Global search shows its failure inline, not as stacked toasts', async () => {
    const { GlobalSearchModal } = await import('../components/common/GlobalSearchModal');
    const services = await import('../lib/api/services');
    vi.spyOn(services.searchApi, 'search').mockRejectedValue(new ApiError(500, 'boom'));
    renderPage(<GlobalSearchModal isOpen onClose={() => {}} />);
    await userEvent.type(await screen.findByTestId('global-search-input'), 'bomba');
    expect(await screen.findByTestId('global-search-error')).toHaveTextContent(i18n.t('common.errors.server'));
    expect(screen.getAllByText(i18n.t('common.errors.server'))).toHaveLength(1);
  });
});


describe('C-05 second code review follow-ups', () => {
  it('a network failure (fetch rejects) is reported as a connection problem, not a server error', async () => {
    const { apiClient } = await import('../lib/api/client');
    const { apiErrorKey } = await import('../lib/api/apiErrors');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    const err = await apiClient('/equipment').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(0);
    expect(apiErrorKey(err)).toBe('common.errors.network');
  });

  it('reporting an incident requires an explicit equipment choice (no silent first item / id 0)', async () => {
    renderPage(<IncidentsPage />);
    await userEvent.click(await screen.findByRole('button', { name: i18n.t('incidents.reportIncident') }));
    const select = (await screen.findByLabelText(i18n.t('incidents.table.equipment'))) as HTMLSelectElement;
    const form = select.closest('form') as HTMLFormElement;
    expect(select.value).toBe('');
    fireEvent.submit(form);
    expect(incidentsApi.create).not.toHaveBeenCalled();
  });

  it('double-clicking "convert to work order" creates a single work order', async () => {
    let resolveConvert: (v: unknown) => void = () => {};
    const convert = vi.spyOn(incidentsApi, 'convert').mockImplementation(() => new Promise((r) => { resolveConvert = r; }) as never);
    renderPage(<IncidentsPage />);
    const btn = await screen.findByTestId('convert-to-wo-btn-4');
    fireEvent.click(btn);
    fireEvent.click(btn);
    resolveConvert({ incident: { id: 4, company_id: 1, equipment_id: 1, reporter_id: 2, urgency: 'HIGH', status: 'CLOSED', description: 'x', reported_at: '', work_order_id: 90 }, work_order: { id: 90 } });
    await waitFor(() => expect(convert).toHaveBeenCalledTimes(1));
  });

  it('dashboard chart data are real values (no "|| 3" placeholders, no synthetic months)', async () => {
    const { buildStatusData, buildTrendData } = await import('../features/dashboard/dashboardCharts');
    const zero = { total_equipment: 0, active_equipment: 0, open_work_orders: 0, in_progress_work_orders: 0, completed_work_orders: 0, open_incidents: 0, overdue_maintenances: 0 };
    expect(buildStatusData(zero, i18n.getFixedT("es")).map((d) => d.value)).toEqual([0, 0, 0]);
    expect(buildTrendData(zero)).toEqual([]);
    const trends = [{ name: 'Ene', Completed: 2, Scheduled: 3 }];
    expect(buildTrendData({ ...zero, monthly_trends: trends } as never)).toEqual(trends);
  });

  it('the permission matrix never selects or saves ids that are not in the catalog', async () => {
    const { PermissionMatrixModal } = await import('../features/roles/components/PermissionMatrixModal');
    const services = await import('../lib/api/services');
    vi.mocked(services.permissionsApi.getModules).mockResolvedValue([{ id: 1, code: 'USERS', name: 'Usuarios' }] as never);
    vi.mocked(services.permissionsApi.getAll).mockResolvedValue([
      { id: 11, module_id: 1, code: 'USERS_READ', read: true, write: false, delete: false, approve: false },
    ] as never);
    vi.spyOn(services.rolesApi, 'getPermissions').mockResolvedValue([]);
    const assign = vi.spyOn(services.rolesApi, 'assignPermissions').mockResolvedValue([] as never);
    renderPage(<PermissionMatrixModal isOpen onClose={() => {}} role={{ id: 7, company_id: 1, code: 'SUPERVISOR', name: 'Supervisor', system: true, active: true } as never} />);
    expect(await screen.findByTestId('checkbox-users-write')).toBeDisabled();
    await userEvent.click(screen.getByTestId('select-all-perms-btn'));
    await userEvent.click(screen.getByTestId('save-permissions-matrix-btn'));
    await waitFor(() => expect(assign).toHaveBeenCalledWith(7, [11]));
  });

  it("a slow technical sheet response never shows in another equipment's modal", async () => {
    const resolvers: Record<number, (v: unknown) => void> = {};
    vi.mocked(equipmentApi.getSpec).mockImplementation((id: number) => new Promise((r) => { resolvers[id] = r; }) as never);
    renderPage(<EquipmentPage />);
    const views = await screen.findAllByTestId('eq-view-btn');
    await userEvent.click(views[0]); // equipment 1 (slow)
    await userEvent.click(views[1]); // equipment 2 (fast)
    resolvers[2]?.({ id: 2, equipment_id: 2, manufacturer: 'Fabricante B' });
    resolvers[1]?.({ id: 1, equipment_id: 1, manufacturer: 'Fabricante A' });
    expect(await screen.findByText('Fabricante B')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('Fabricante A')).not.toBeInTheDocument();
  });

  it('Settings offers a retry after the company failed to load', async () => {
    const { SettingsPage } = await import('../features/settings/SettingsPage');
    const services = await import('../lib/api/services');
    vi.spyOn(services.companyApi, 'getMyCompany')
      .mockRejectedValueOnce(new ApiError(503, 'down'))
      .mockResolvedValueOnce({ id: 1, name: 'Empresa Real', active: true, created_at: '' } as never);
    renderPage(<SettingsPage />);
    await userEvent.click(await screen.findByTestId('tab-company-profile'));
    await userEvent.click(await screen.findByRole('button', { name: i18n.t('common.errors.retry') }));
    await waitFor(() => expect(screen.getByTestId('save-company-btn')).not.toBeDisabled());
    expect(screen.getByTestId('company-name-input')).toHaveValue('Empresa Real');
  });

  it('Reports shows one toast for one outage', async () => {
    const { ReportsPage } = await import('../features/reports/ReportsPage');
    const services = await import('../lib/api/services');
    vi.mocked(services.reportsApi.getAll).mockRejectedValue(new ApiError(500, 'boom'));
    vi.spyOn(services.reportsApi, 'getDashboardMetrics').mockRejectedValue(new ApiError(500, 'boom'));
    renderPage(<ReportsPage />);
    (await screen.findAllByText(i18n.t('common.errors.loadFailed')))[0];
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getAllByText(i18n.t('common.errors.server'))).toHaveLength(1);
  });

  it('Global search "no results" text is translated', async () => {
    const { GlobalSearchModal } = await import('../components/common/GlobalSearchModal');
    const services = await import('../lib/api/services');
    vi.spyOn(services.searchApi, 'search').mockResolvedValue({ equipments: [], work_orders: [], incidents: [], users: [] });
    await i18n.changeLanguage('en');
    renderPage(<GlobalSearchModal isOpen onClose={() => {}} />);
    await userEvent.type(await screen.findByTestId('global-search-input'), 'zz');
    expect(await screen.findByText(i18n.t('common.searchNoResults', { query: 'zz' }))).toBeInTheDocument();
    await i18n.changeLanguage('es');
  });
});

describe('C-05 third code review follow-ups', () => {
  it('a previous search error disappears when the query is cleared', async () => {
    const { GlobalSearchModal } = await import('../components/common/GlobalSearchModal');
    const services = await import('../lib/api/services');
    vi.spyOn(services.searchApi, 'search').mockRejectedValue(new ApiError(0, 'Failed to fetch'));
    renderPage(<GlobalSearchModal isOpen onClose={() => {}} />);
    const input = await screen.findByTestId('global-search-input');
    await userEvent.type(input, 'bomba');
    await screen.findByTestId('global-search-error');
    await userEvent.clear(input);
    await waitFor(() => expect(screen.queryByTestId('global-search-error')).not.toBeInTheDocument());
  });

  it("a late response for another role never fills the current role's matrix", async () => {
    const { PermissionMatrixModal } = await import('../features/roles/components/PermissionMatrixModal');
    const services = await import('../lib/api/services');
    vi.mocked(services.permissionsApi.getModules).mockResolvedValue([{ id: 1, code: 'USERS', name: 'Usuarios' }] as never);
    vi.mocked(services.permissionsApi.getAll).mockResolvedValue([
      { id: 11, module_id: 1, code: 'USERS_READ', read: true, write: false, delete: false, approve: false },
      { id: 12, module_id: 1, code: 'USERS_WRITE', read: true, write: true, delete: false, approve: false },
    ] as never);
    let resolveAdmin: (v: unknown) => void = () => {};
    vi.spyOn(services.rolesApi, 'getPermissions').mockImplementation((roleId: number) =>
      roleId === 1
        ? (new Promise((r) => { resolveAdmin = r; }) as never)
        : (Promise.resolve([]) as never),
    );
    const admin = { id: 1, company_id: 1, code: 'ADMIN', name: 'Admin', system: true, active: true } as never;
    const operator = { id: 2, company_id: 1, code: 'OPERATOR', name: 'Operario', system: true, active: true } as never;
    const view = renderPage(<PermissionMatrixModal isOpen onClose={() => {}} role={admin} />);
    view.rerender(
      <ThemeProvider><AuthProvider><ToastProvider><BrowserRouter>
        <PermissionMatrixModal isOpen onClose={() => {}} role={operator} />
      </BrowserRouter></ToastProvider></AuthProvider></ThemeProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('active-perms-counter')).toHaveTextContent(/^0$/));
    resolveAdmin([{ id: 11 }, { id: 12 }]);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByTestId('active-perms-counter')).toHaveTextContent(/^0$/);
  });

  it('concurrent incident actions do not undo each other in the list', async () => {
    const services = await import('../lib/api/services');
    vi.mocked(incidentsApi.getAll).mockResolvedValue([
      { id: 3, company_id: 1, equipment_id: 1, reporter_id: 2, urgency: 'HIGH', status: 'OPEN', description: 'Inc 3', reported_at: '' },
      { id: 4, company_id: 1, equipment_id: 1, reporter_id: 2, urgency: 'HIGH', status: 'OPEN', description: 'Inc 4', reported_at: '' },
    ] as never);
    let finishConvert: () => void = () => {};
    vi.spyOn(services.incidentsApi, 'convert').mockImplementation(() => new Promise((r) => {
      finishConvert = () => r({
        incident: { id: 4, company_id: 1, equipment_id: 1, reporter_id: 2, urgency: 'HIGH', status: 'CLOSED', description: 'Inc 4', reported_at: '', work_order_id: 9 },
        work_order: { id: 9 },
      } as never);
    }) as never);
    vi.mocked(incidentsApi.update).mockImplementation(async (id: number) => ({ id, company_id: 1, equipment_id: 1, reporter_id: 2, urgency: 'HIGH', status: 'CLOSED', description: `Inc ${id}`, reported_at: '' }) as never);
    renderPage(<IncidentsPage />);
    await userEvent.click(await screen.findByTestId('convert-to-wo-btn-4')); // slow
    const resolveButtons = screen.getAllByRole('button').filter((b) => b.textContent?.match(/resolver|resolve/i));
    await userEvent.click(resolveButtons[0]); // resolves #3 meanwhile
    await waitFor(() => expect(screen.queryByTestId('convert-to-wo-btn-3')).not.toBeInTheDocument());
    finishConvert();
    await waitFor(() => expect(screen.queryByTestId('convert-to-wo-btn-4')).not.toBeInTheDocument());
    expect(screen.queryByTestId('convert-to-wo-btn-3')).not.toBeInTheDocument();
  });

  it('a non-string conflict detail is never shown as "[object Object]"', async () => {
    const { apiErrorMessage } = await import('../lib/api/apiErrors');
    const t = i18n.getFixedT('es');
    const err = new ApiError(409, '[object Object]', { detail: { code: 'DUPLICATE' } });
    expect(apiErrorMessage(err, t)).toBe(t('common.errors.conflict'));
  });
});

describe('C-05 fourth code review follow-ups', () => {
  it('a failed camera evidence upload keeps the captured photo for a retry', async () => {
    const { CameraEvidenceCapture } = await import('../features/maintenance/components/CameraEvidenceCapture');
    const onUpload = vi.fn().mockRejectedValue(new ApiError(413, 'too large'));
    renderPage(<CameraEvidenceCapture counts={{ BEFORE: 0, AFTER: 0 }} onUpload={onUpload} />);
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'p.png', { type: 'image/png' });
    fireEvent.change(screen.getByTestId('camera-file-input'), { target: { files: [file] } });
    await screen.findByTestId('queued-evidence');
    fireEvent.click(screen.getByTestId('confirm-upload-evidence-btn'));
    await waitFor(() => expect(onUpload).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByTestId('queued-evidence')).toBeInTheDocument();
  });

  it('equipment grid view shows the error state on load failure', async () => {
    vi.mocked(equipmentApi.getAll).mockRejectedValue(new ApiError(500, 'boom'));
    renderPage(<EquipmentPage />);
    await userEvent.click(await screen.findByTestId('eq-view-grid-btn'));
    expect(await screen.findByText(i18n.t('common.errors.loadFailed'))).toBeInTheDocument();
  });

  it('work-order kanban view shows the error state on load failure', async () => {
    vi.mocked(workOrdersApi.getAll).mockRejectedValue(new ApiError(500, 'boom'));
    renderPage(<WorkOrdersPage />);
    await userEvent.click(await screen.findByTestId('view-kanban-btn'));
    expect(await screen.findByText(i18n.t('common.errors.loadFailed'))).toBeInTheDocument();
    expect(screen.queryByTestId('kanban-board')).not.toBeInTheDocument();
  });

  it('Roles page still lists roles when the permission catalog fails', async () => {
    const { RolesPage } = await import('../features/roles/RolesPage');
    const services = await import('../lib/api/services');
    vi.mocked(services.rolesApi.getAll).mockResolvedValue([{ id: 1, company_id: 1, code: 'ADMIN', name: 'Administrador', system: true, active: true }] as never);
    vi.mocked(services.permissionsApi.getModules).mockRejectedValue(new ApiError(500, 'boom'));
    renderPage(<RolesPage />);
    expect(await screen.findByTestId('role-row-admin')).toBeInTheDocument();
  });

  it('Roles page shows an error state with retry when roles fail', async () => {
    const { RolesPage } = await import('../features/roles/RolesPage');
    const services = await import('../lib/api/services');
    vi.mocked(services.rolesApi.getAll).mockRejectedValue(new ApiError(500, 'boom'));
    renderPage(<RolesPage />);
    expect(await screen.findByRole('button', { name: i18n.t('common.errors.retry') })).toBeInTheDocument();
  });

  it('dashboard KPIs are replaced by an error state (not zeros) when metrics fail', async () => {
    const { DashboardPage } = await import('../features/dashboard/DashboardPage');
    const services = await import('../lib/api/services');
    vi.spyOn(services.reportsApi, 'getDashboardMetrics').mockRejectedValue(new ApiError(500, 'boom'));
    renderPage(<DashboardPage />);
    expect(await screen.findByTestId('dashboard-kpi-error')).toBeInTheDocument();
    expect(screen.queryByText(i18n.t('dashboard.kpi.totalEquipment'))).not.toBeInTheDocument();
  });

  it('report KPIs are replaced by an error state (not zeros) when metrics fail', async () => {
    const { ReportsPage } = await import('../features/reports/ReportsPage');
    const services = await import('../lib/api/services');
    vi.spyOn(services.reportsApi, 'getDashboardMetrics').mockRejectedValue(new ApiError(500, 'boom'));
    renderPage(<ReportsPage />);
    expect(await screen.findByTestId('reports-kpi-error')).toBeInTheDocument();
    expect(screen.queryByTestId('kpi-total-equipment')).not.toBeInTheDocument();
  });

  it('a stale search response never overwrites a newer one', async () => {
    const { GlobalSearchModal } = await import('../components/common/GlobalSearchModal');
    const services = await import('../lib/api/services');
    const rejecters: Array<(e: unknown) => void> = [];
    vi.spyOn(services.searchApi, 'search').mockImplementation((q: string) =>
      q === 'bom'
        ? (new Promise((_, reject) => rejecters.push(reject)) as never)
        : (Promise.resolve({ equipments: [{ id: 9, title: 'Bomba P-9', type: 'EQUIPMENT', url: '/equipment' }], work_orders: [], incidents: [], users: [] }) as never),
    );
    renderPage(<GlobalSearchModal isOpen onClose={() => {}} />);
    const input = await screen.findByTestId('global-search-input');
    await userEvent.type(input, 'bom');
    await new Promise((r) => setTimeout(r, 300));
    await userEvent.type(input, 'ba');
    expect(await screen.findByText('Bomba P-9')).toBeInTheDocument();
    rejecters.forEach((reject) => reject(new ApiError(500, 'late')));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('global-search-error')).not.toBeInTheDocument();
  });

  it('chart status labels are translated', async () => {
    const { buildStatusData } = await import('../features/dashboard/dashboardCharts');
    const t = i18n.getFixedT('es');
    const zero = { total_equipment: 0, active_equipment: 0, open_work_orders: 0, in_progress_work_orders: 0, completed_work_orders: 0, open_incidents: 0, overdue_maintenances: 0 };
    expect(buildStatusData(zero, t).map((d) => d.name)).toEqual([
      t('dashboard.statusOperational'),
      t('dashboard.statusMaintenance'),
      t('dashboard.statusOutOfService'),
    ]);
  });
});

describe('C-05 fifth code review follow-ups', () => {
  it('global search never gets stuck on loading when the query is cleared mid-request', async () => {
    const { GlobalSearchModal } = await import('../components/common/GlobalSearchModal');
    const services = await import('../lib/api/services');
    vi.spyOn(services.searchApi, 'search').mockImplementation(() => new Promise(() => {}) as never); // never answers
    renderPage(<GlobalSearchModal isOpen onClose={() => {}} />);
    const input = await screen.findByTestId('global-search-input');
    await userEvent.type(input, 'bomba');
    await screen.findByText(i18n.t('common.loading'));
    await userEvent.clear(input);
    await waitFor(() => expect(screen.queryByText(i18n.t('common.loading'))).not.toBeInTheDocument());
  });

  it('dashboard KPIs are not shown as zeros while metrics are still loading', async () => {
    const { DashboardPage } = await import('../features/dashboard/DashboardPage');
    const services = await import('../lib/api/services');
    vi.spyOn(services.reportsApi, 'getDashboardMetrics').mockImplementation(() => new Promise(() => {}) as never);
    renderPage(<DashboardPage />);
    expect(await screen.findByTestId('dashboard-kpi-loading')).toBeInTheDocument();
    expect(screen.queryByText(i18n.t('dashboard.kpi.totalEquipment'))).not.toBeInTheDocument();
  });

  it('report KPIs are not shown as zeros while metrics are still loading', async () => {
    const { ReportsPage } = await import('../features/reports/ReportsPage');
    const services = await import('../lib/api/services');
    vi.spyOn(services.reportsApi, 'getDashboardMetrics').mockImplementation(() => new Promise(() => {}) as never);
    renderPage(<ReportsPage />);
    expect(await screen.findByTestId('reports-kpi-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('kpi-total-equipment')).not.toBeInTheDocument();
  });

  it('the company save handler itself refuses to run after a failed load', async () => {
    const { SettingsPage } = await import('../features/settings/SettingsPage');
    const services = await import('../lib/api/services');
    vi.spyOn(services.companyApi, 'getMyCompany').mockRejectedValue(new ApiError(503, 'down'));
    const save = vi.spyOn(services.companyApi, 'updateMyCompany').mockResolvedValue({} as never);
    renderPage(<SettingsPage />);
    await userEvent.click(await screen.findByTestId('tab-company-profile'));
    const button = await screen.findByTestId('save-company-btn');
    fireEvent.submit(button.closest('form') as HTMLFormElement);
    await new Promise((r) => setTimeout(r, 20));
    expect(save).not.toHaveBeenCalled();
  });

  it('the operator never files a failure against an invented equipment id', async () => {
    const { MachineOperatorDashboard } = await import('../features/dashboard/MachineOperatorDashboard');
    const create = vi.mocked(incidentsApi.create);
    renderPage(<MachineOperatorDashboard equipments={[]} incidents={[]} onRefresh={() => {}} />);
    const form = await screen.findByTestId('report-failure-form');
    const textarea = form.querySelector('textarea') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'Ruido anormal en motor' } });
    fireEvent.submit(form);
    await new Promise((r) => setTimeout(r, 20));
    expect(create).not.toHaveBeenCalled();
  });
});
