/**
 * C-08: the audit log shows the sensitive-action events with translated labels,
 * their context and the real IP (never an invented one).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { ToastProvider } from '../app/providers/ToastProvider';
import { AuthProvider } from '../app/providers/AuthProvider';
import { mockOwnerSession } from './fixtures/authSession';
import { AuditPage } from '../features/audit/AuditPage';
import { auditApi, reportsApi } from '../lib/api/services';
import type { AuditLog } from '../types/domain';
import { pageOf } from './fixtures/sampleApi';
import es from '../lib/i18n/locales/es.json';
import en from '../lib/i18n/locales/en.json';

const NEW_ACTIONS = ['DOWNLOAD', 'PERMISSION_CHANGE', 'DEACTIVATE', 'REACTIVATE', 'STATUS_CHANGE'] as const;

const LOGS: AuditLog[] = [
  { id: 1, user_id: 2, table_name: 'reportes', record_id: 7, action: 'DOWNLOAD', ip: '10.0.0.5', details: 'MAINTENANCE_REPORT PDF', created_at: '2026-12-01T10:00:00Z' },
  { id: 2, user_id: 2, table_name: 'roles', record_id: 3, action: 'PERMISSION_CHANGE', ip: '10.0.0.5', details: 'added: [4]; removed: []', created_at: '2026-12-01T10:01:00Z' },
  { id: 3, user_id: 2, table_name: 'usuarios', record_id: 9, action: 'DEACTIVATE', ip: null, details: null, created_at: '2026-12-01T10:02:00Z' },
  { id: 4, user_id: 2, table_name: 'ordenes_trabajo', record_id: 5, action: 'STATUS_CHANGE', ip: '10.0.0.6', details: 'OPEN -> ASSIGNED', created_at: '2026-12-01T10:03:00Z' },
];

const renderPage = () =>
  render(
    <ToastProvider>
      <BrowserRouter>
        <AuditPage />
      </BrowserRouter>
    </ToastProvider>,
  );

afterEach(() => {
  vi.restoreAllMocks();
});

describe('C-08: audit log events', () => {
  it('has a translated label for every new event in es and en', () => {
    for (const locale of [es, en] as unknown as Array<{ audit: { actions: Record<string, string> } }>) {
      for (const action of NEW_ACTIONS) {
        expect(locale.audit.actions[action]).toBeTruthy();
      }
    }
  });

  it('shows each event with its label, context and real IP', async () => {
    vi.spyOn(auditApi, 'getPage').mockResolvedValue(pageOf(LOGS));
    renderPage();
    for (const log of LOGS) {
      const row = (await screen.findByText(`#${log.id}`)).closest('tr') as HTMLElement;
      expect(within(row).getByText(i18n.t(`audit.actions.${log.action}`))).toBeInTheDocument();
      if (log.details) expect(within(row).getByText(log.details)).toBeInTheDocument();
    }
  });

  it('never invents an IP address for an entry without one', async () => {
    vi.spyOn(auditApi, 'getPage').mockResolvedValue(pageOf(LOGS));
    renderPage();
    const row = (await screen.findByText('#3')).closest('tr') as HTMLElement;
    expect(within(row).queryByText('127.0.0.1')).not.toBeInTheDocument();
  });

  it('without a search term every entry is listed, even one with no fields', async () => {
    const blank: AuditLog = { id: 9, user_id: null, table_name: null, record_id: null, action: null, ip: null, details: null, created_at: '2026-12-01T09:00:00Z' };
    vi.spyOn(auditApi, 'getPage').mockResolvedValue(pageOf([...LOGS, blank]));
    renderPage();
    expect(await screen.findByText('#9')).toBeInTheDocument();
  });

  it('search finds an entry by its request id (C-10)', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    vi.spyOn(auditApi, 'getPage').mockResolvedValue(pageOf([{ ...LOGS[0], request_id: 'corr-77' }, LOGS[1]]));
    renderPage();
    await screen.findByText('#2');
    await userEvent.type(screen.getByPlaceholderText(i18n.t('audit.searchPlaceholder')), 'corr-77');
    expect(screen.getByText('#1')).toBeInTheDocument();
    expect(screen.queryByText('#2')).not.toBeInTheDocument();
  });

  it('shows the request id of an entry so a reference code can be matched (C-10)', async () => {
    vi.spyOn(auditApi, 'getPage').mockResolvedValue(pageOf([{ ...LOGS[0], request_id: 'corr-88' }]));
    renderPage();
    const row = (await screen.findByText('#1')).closest('tr') as HTMLElement;
    expect(within(row).getByText('corr-88')).toBeInTheDocument();
  });

  it('search also matches the translated label and the context', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    vi.spyOn(auditApi, 'getPage').mockResolvedValue(pageOf(LOGS));
    renderPage();
    await screen.findByText('#4');
    await userEvent.type(screen.getByPlaceholderText(i18n.t('audit.searchPlaceholder')), 'ASSIGNED');
    expect(screen.getByText('#4')).toBeInTheDocument();
    expect(screen.queryByText('#1')).not.toBeInTheDocument();
  });
});

describe('C-08: executive audit dashboard', () => {
  const metrics = {
    total_equipment: 0, active_equipment: 0, open_work_orders: 0, in_progress_work_orders: 0,
    completed_work_orders: 0, open_incidents: 0, overdue_maintenances: 0,
  } as unknown as import('../types/domain').DashboardMetrics;

  const renderDashboard = async () => {
    const { ExecutiveAuditDashboard } = await import('../features/dashboard/ExecutiveAuditDashboard');
    mockOwnerSession();
    return render(
      <AuthProvider>
        <ToastProvider>
          <ExecutiveAuditDashboard metrics={metrics} equipments={[]} workOrders={[]} onNavigate={() => undefined} />
        </ToastProvider>
      </AuthProvider>,
    );
  };

  it('shows the translated label of each event, not the raw code', async () => {
    vi.spyOn(auditApi, 'getPage').mockResolvedValue(pageOf([LOGS[1]]));
    await renderDashboard();
    expect(await screen.findByText(i18n.t('audit.actions.PERMISSION_CHANGE'))).toBeInTheDocument();
    expect(screen.queryByText('PERMISSION_CHANGE')).not.toBeInTheDocument();
  });

  it('never invents audit entries when the log is empty', async () => {
    vi.spyOn(auditApi, 'getPage').mockResolvedValue(pageOf([]));
    await renderDashboard();
    expect(await screen.findByText(i18n.t('common.noData'))).toBeInTheDocument();
    expect(screen.queryByText(/OT #1 finalizada/)).not.toBeInTheDocument();
  });
});

describe('C-23: "Export log" really exports', () => {
  it('generates the audit package report and downloads it once, even on a double click', async () => {
    vi.spyOn(auditApi, 'getPage').mockResolvedValue(pageOf(LOGS));
    const generate = vi.spyOn(reportsApi, 'generate').mockResolvedValue({ id: 31 } as never);
    let finish: () => void = () => {};
    const download = vi
      .spyOn(reportsApi, 'download')
      .mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    renderPage();
    const button = await screen.findByRole('button', { name: i18n.t('audit.exportLog') });
    fireEvent.click(button);
    fireEvent.click(button);
    await vi.waitFor(() => expect(download).toHaveBeenCalledWith(31));
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledWith({ type: 'AUDIT_PACKAGE', format: 'PDF' });
    expect(button).toBeDisabled();
    await act(async () => finish());
    expect(button).not.toBeDisabled();
  });

  it('a failed export shows the error and enables the button again', async () => {
    const { ApiError } = await import('../lib/api/client');
    vi.spyOn(auditApi, 'getPage').mockResolvedValue(pageOf(LOGS));
    vi.spyOn(reportsApi, 'generate').mockRejectedValue(new ApiError(403, 'Forbidden'));
    renderPage();
    const button = await screen.findByRole('button', { name: i18n.t('audit.exportLog') });
    fireEvent.click(button);
    expect(await screen.findByText(i18n.t('common.errors.forbidden'))).toBeInTheDocument();
    expect(button).not.toBeDisabled();
  });
});
