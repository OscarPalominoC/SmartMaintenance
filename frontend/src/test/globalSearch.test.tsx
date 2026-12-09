/**
 * C-16 (RF-11): global search with a typed response, debounce, keyboard navigation and
 * links that open the record.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { searchApi, workOrdersApi } from '../lib/api/services';
import { GlobalSearchModal } from '../components/common/GlobalSearchModal';
import { WorkOrdersPage } from '../features/maintenance/WorkOrdersPage';
import type { GlobalSearchResult } from '../types/domain';
import { mockOwnerSession } from './fixtures/authSession';
import { mockSampleApi, SAMPLE_WORK_ORDERS } from './fixtures/sampleApi';

const Location: React.FC = () => {
  const location = useLocation();
  return <span data-testid="location">{location.pathname + location.search}</span>;
};

const renderAt = (ui: React.ReactNode, path = '/dashboard') =>
  render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            {ui}
            <Routes>
              <Route path="*" element={<Location />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );

const RESULT: GlobalSearchResult = {
  equipments: [{ id: 3, title: 'TURB-1 - Turbina', subtitle: null, type: 'EQUIPMENT', url: '/equipment/3/history' }],
  work_orders: [{ id: 9, title: 'OT #9 - Cambio de turbina', type: 'WORK_ORDER', url: '/work-orders?id=9' }],
  incidents: [],
  users: [{ id: 4, title: 'Turbino Pérez', subtitle: 'turbino@x.co', type: 'USER', url: '/personnel?id=4' }],
};

beforeEach(async () => {
  mockOwnerSession();
  await i18n.changeLanguage('es');
});
afterEach(() => vi.restoreAllMocks());

describe('GlobalSearchModal', () => {
  it('waits for the user to stop typing and sends one trimmed query', async () => {
    const search = vi.spyOn(searchApi, 'search').mockResolvedValue(RESULT);
    renderAt(<GlobalSearchModal isOpen onClose={vi.fn()} />);
    await userEvent.type(await screen.findByTestId('global-search-input'), '  turb ');
    await screen.findAllByRole('option');
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith('turb');
  });

  it('shows every group, users included, and no invented examples', async () => {
    vi.spyOn(searchApi, 'search').mockResolvedValue(RESULT);
    renderAt(<GlobalSearchModal isOpen onClose={vi.fn()} />);
    expect(screen.queryByText('Haas VF-2SS')).not.toBeInTheDocument();
    await userEvent.type(await screen.findByTestId('global-search-input'), 'turb');
    const options = await screen.findAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([
      expect.stringContaining('TURB-1'),
      expect.stringContaining('OT #9'),
      expect.stringContaining('Turbino Pérez'),
    ]);
  });

  it('moves with the arrow keys and opens the active result with Enter', async () => {
    vi.spyOn(searchApi, 'search').mockResolvedValue(RESULT);
    const onClose = vi.fn();
    renderAt(<GlobalSearchModal isOpen onClose={onClose} />);
    const input = await screen.findByTestId('global-search-input');
    await userEvent.type(input, 'turb');
    const options = await screen.findAllByRole('option');
    expect(input).toHaveAttribute('role', 'combobox');
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(options[1]).toHaveAttribute('aria-selected', 'true');
    expect(input).toHaveAttribute('aria-activedescendant', options[1].id);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' }); // wraps to the first
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(input, { key: 'ArrowUp' }); // wraps to the last
    expect(options[2]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByTestId('location')).toHaveTextContent('/personnel?id=4');
    expect(onClose).toHaveBeenCalled();
  });

  it('closes with Escape', async () => {
    const onClose = vi.fn();
    renderAt(<GlobalSearchModal isOpen onClose={onClose} />);
    fireEvent.keyDown(await screen.findByTestId('global-search-input'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});

describe('Opening a work order from a search result', () => {
  it('/work-orders?id=N opens that order', async () => {
    mockSampleApi();
    vi.spyOn(workOrdersApi, 'getReviews').mockResolvedValue([]);
    const target = SAMPLE_WORK_ORDERS[1];
    const activities = vi.spyOn(workOrdersApi, 'getActivities');
    renderAt(<WorkOrdersPage />, `/work-orders?id=${target.id}`);
    await waitFor(() => expect(activities).toHaveBeenCalledWith(target.id));
    expect(await screen.findByTestId('wo-tab-activities')).toBeInTheDocument();
  });
});
