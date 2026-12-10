import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { EquipmentPage } from '../features/equipment/EquipmentPage';
import { mockOwnerSession, mockRoleSession } from './fixtures/authSession';
import { mockSampleApi } from './fixtures/sampleApi';

afterEach(() => vi.restoreAllMocks());

const renderPage = () => {
  mockSampleApi();
  return render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <EquipmentPage />
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>,
  );
};

const WRITE_CONTROLS = ['manage-categories-btn', 'eq-add-btn', 'eq-edit-btn', 'eq-archive-btn'];

// The server answers 403 to every write without EQUIPMENT:write; the page must not offer them.
describe('EquipmentPage write controls follow EQUIPMENT:write', () => {
  it('a read-only role sees the equipment and its sheet, but no write control', async () => {
    mockRoleSession(7, 'OPERATOR', { EQUIPMENT: { read: true } });
    renderPage();
    const views = await screen.findAllByTestId('eq-view-btn');
    for (const id of WRITE_CONTROLS) expect(screen.queryAllByTestId(id)).toHaveLength(0);

    fireEvent.click(views[0]);
    expect(await screen.findByTestId('eq-spec-section')).toBeInTheDocument();
    expect(screen.queryByTestId('eq-spec-edit-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('eq-view-edit-btn')).not.toBeInTheDocument();
  });

  it('a role with EQUIPMENT:write gets every write control, sheet editing included', async () => {
    mockRoleSession(8, 'WORKSHOP_MANAGER', { EQUIPMENT: { read: true, write: true } });
    renderPage();
    const views = await screen.findAllByTestId('eq-view-btn');
    for (const id of WRITE_CONTROLS) expect(screen.queryAllByTestId(id).length).toBeGreaterThan(0);

    fireEvent.click(views[0]);
    expect(await screen.findByTestId('eq-spec-edit-btn')).toBeInTheDocument();
    expect(screen.getByTestId('eq-view-edit-btn')).toBeInTheDocument();
  });

  it('the owner keeps every write control', async () => {
    mockOwnerSession();
    renderPage();
    await screen.findAllByTestId('eq-view-btn');
    for (const id of WRITE_CONTROLS) expect(screen.queryAllByTestId(id).length).toBeGreaterThan(0);
  });
});
