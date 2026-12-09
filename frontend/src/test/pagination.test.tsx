/**
 * C-24: the long listings come in pages of at most 100 ({data, meta, links}).
 * - services.ts: getPage(n, size) asks for one page; getAll() walks every page (selects,
 *   dashboards) with page[size]=100 and a hard cap on the number of requests.
 * - Tables show an accessible paginator; the audit log pages on the server.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { auditApi, equipmentApi } from '../lib/api/services';
import { tokenStorage } from '../lib/auth/tokenStorage';
import { Pagination } from '../components/ui/Pagination';
import { EquipmentPage } from '../features/equipment/EquipmentPage';
import { AuditPage } from '../features/audit/AuditPage';
import { mockOwnerSession } from './fixtures/authSession';
import { mockSampleApi, pageOf, SAMPLE_EQUIPMENT } from './fixtures/sampleApi';
import type { AuditLog, Equipment, Paginated } from '../types/domain';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const envelope = <T,>(data: T[], page: number, size: number, total: number): Paginated<T> => {
  const pages = Math.max(1, Math.ceil(total / size));
  return {
    data,
    meta: { page, size, total, pages },
    links: { self: '', first: '', last: '', prev: page > 1 ? 'p' : null, next: page < pages ? 'n' : null },
  };
};

const pageParam = (url: string, name: 'number' | 'size') =>
  Number(new URL(url, 'http://x').searchParams.get(`page[${name}]`));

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

describe('C-24: services', () => {
  beforeEach(() => tokenStorage.setTokens('access'));
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clearTokens();
  });

  it('getPage asks for one page with page[number] and page[size]', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, envelope([], 2, 25, 30)));
    const page = await equipmentApi.getPage(2, 25);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(pageParam(url, 'number')).toBe(2);
    expect(pageParam(url, 'size')).toBe(25);
    expect(page.meta.pages).toBe(2);
  });

  it('getAll walks every page with the largest page size and joins them', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const n = pageParam(String(input), 'number');
      return json(200, envelope([{ id: n }], n, 100, 3 * 100));
    });
    const all = await equipmentApi.getAll();
    expect(all.map((e) => e.id)).toEqual([1, 2, 3]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls.every(([input]) => pageParam(String(input), 'size') === 100)).toBe(true);
  });

  it('getAll never makes more than 50 requests', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const n = pageParam(String(input), 'number');
      return json(200, envelope([{ id: n }], n, 100, 1_000_000));
    });
    const all = await equipmentApi.getAll();
    expect(fetchMock).toHaveBeenCalledTimes(50);
    expect(all).toHaveLength(50);
  });
});

describe('C-24: Pagination component', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
  });

  it('is a labelled navigation that moves between pages and disables the ends', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<Pagination page={1} pages={3} onChange={onChange} />);
    const nav = screen.getByRole('navigation', { name: i18n.t('common.pagination.label') });
    expect(within(nav).getByText(i18n.t('common.pagination.status', { page: 1, pages: 3 }))).toBeInTheDocument();
    const prev = within(nav).getByRole('button', { name: i18n.t('common.pagination.previous') });
    const next = within(nav).getByRole('button', { name: i18n.t('common.pagination.next') });
    expect(prev).toBeDisabled();
    await userEvent.click(next);
    expect(onChange).toHaveBeenCalledWith(2);
    rerender(<Pagination page={3} pages={3} onChange={onChange} />);
    expect(screen.getByRole('button', { name: i18n.t('common.pagination.next') })).toBeDisabled();
  });

  it('is hidden when everything fits in one page', () => {
    render(<Pagination page={1} pages={1} onChange={() => {}} />);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});

describe('C-24: tables page their rows', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
    mockOwnerSession();
    mockSampleApi();
  });
  afterEach(() => vi.restoreAllMocks());

  it('equipment shows 25 rows per page and the next page shows the rest', async () => {
    const many: Equipment[] = Array.from({ length: 30 }, (_, i) => ({
      ...SAMPLE_EQUIPMENT[0],
      id: 1000 + i,
      code: `EQ-${String(i).padStart(3, '0')}`,
      name: `Equipo ${i}`,
    }));
    vi.mocked(equipmentApi.getAll).mockResolvedValue(many);
    providers(<EquipmentPage />);
    expect(await screen.findByText('EQ-000')).toBeInTheDocument();
    expect(screen.getAllByTestId('eq-view-btn')).toHaveLength(25);
    await userEvent.click(screen.getByRole('button', { name: i18n.t('common.pagination.next') }));
    expect(await screen.findByText('EQ-029')).toBeInTheDocument();
    expect(screen.getAllByTestId('eq-view-btn')).toHaveLength(5);
    expect(screen.queryByText('EQ-000')).not.toBeInTheDocument();
  });

  it('the audit log asks the server for the next page', async () => {
    const log = (id: number): AuditLog => ({
      id, user_id: 1, table_name: 'equipos', record_id: id, action: 'UPDATE', ip: null, details: null, created_at: '2026-12-01T10:00:00Z',
    });
    const getPage = vi.spyOn(auditApi, 'getPage').mockImplementation(async (page = 1) =>
      page === 1 ? pageOf([log(60), log(59)], { page: 1, size: 50, total: 52 }) : pageOf([log(2)], { page: 2, size: 50, total: 52 }),
    );
    providers(<AuditPage />);
    expect(await screen.findByText('#60')).toBeInTheDocument();
    expect(getPage).toHaveBeenLastCalledWith(1, 50);
    await userEvent.click(screen.getByRole('button', { name: i18n.t('common.pagination.next') }));
    expect(await screen.findByText('#2')).toBeInTheDocument();
    expect(getPage).toHaveBeenLastCalledWith(2, 50);
    await waitFor(() => expect(screen.queryByText('#60')).not.toBeInTheDocument());
  });
});
