import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { SettingsPage } from '../features/settings/SettingsPage';
import { EquipmentPage } from '../features/equipment/EquipmentPage';
import { WorkOrdersPage } from '../features/maintenance/WorkOrdersPage';
import { PersonnelPage } from '../features/personnel/PersonnelPage';
import { IncidentsPage } from '../features/incidents/IncidentsPage';
import { mockOwnerSession } from './fixtures/authSession';
import { mockSampleApi } from './fixtures/sampleApi';

// Spies installed by mockOwnerSession must not leak between tests.
afterEach(() => vi.restoreAllMocks());

// Helper wrapper for full provider tree
const renderWithProviders = (component: React.ReactNode) => {
  mockOwnerSession();
  mockSampleApi();
  return render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>{component}</BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
};

// ============================================================
// TDD: FULL DATABASE PROPERTIES COVERAGE IN FRONTEND
// ============================================================

describe('TDD-DB-001: SettingsPage — Company Profile Management (empresas)', () => {
  it('renders company profile section with NIT, Address, Phone, Email, Logo fields for Owner', async () => {
    renderWithProviders(<SettingsPage />);
    const companyTab = await screen.findByTestId('tab-company-profile');
    expect(companyTab).toBeInTheDocument();
    fireEvent.click(companyTab);

    expect(await screen.findByTestId('company-profile-section')).toBeInTheDocument();
    expect(screen.getByTestId('company-name-input')).toBeInTheDocument();
    expect(screen.getByTestId('company-nit-input')).toBeInTheDocument();
    expect(screen.getByTestId('company-address-input')).toBeInTheDocument();
    expect(screen.getByTestId('company-phone-input')).toBeInTheDocument();
    expect(screen.getByTestId('company-email-input')).toBeInTheDocument();
  });

  it('allows saving company profile updates when owner', async () => {
    renderWithProviders(<SettingsPage />);
    const companyTab = await screen.findByTestId('tab-company-profile');
    fireEvent.click(companyTab);

    const saveBtn = await screen.findByTestId('save-company-btn');
    expect(saveBtn).toBeInTheDocument();
    fireEvent.click(saveBtn);
  });
});

describe('TDD-DB-002: EquipmentPage — Serial Number, Acquisition Date, Category & Tech Specs (equipos & fichas_tecnicas)', () => {
  it('equipment form includes serial_number, acquisition_date and category_id', async () => {
    renderWithProviders(<EquipmentPage />);
    // Write controls wait for the signed-in user's permissions.
    const addBtn = await screen.findByRole('button', { name: /Add New Equipment|Agregar Equipo/i });
    fireEvent.click(addBtn);

    await waitFor(() => {
      expect(screen.getByTestId('eq-form-serial')).toBeInTheDocument();
      expect(screen.getByTestId('eq-form-acquisition-date')).toBeInTheDocument();
      expect(screen.getByTestId('eq-form-category')).toBeInTheDocument();
    });
  });

  it('equipment detail modal includes Technical Specs section/button', async () => {
    renderWithProviders(<EquipmentPage />);
    const viewBtns = await screen.findAllByTestId('eq-view-btn');
    fireEvent.click(viewBtns[0]);

    await waitFor(() => {
      expect(screen.getByTestId('eq-view-modal')).toBeInTheDocument();
      expect(screen.getByTestId('eq-spec-section')).toBeInTheDocument();
    });
  });

  it('renders category management modal button', async () => {
    renderWithProviders(<EquipmentPage />);
    expect(await screen.findByTestId('manage-categories-btn')).toBeInTheDocument();
  });
});

describe('TDD-DB-003: WorkOrdersPage — Checklist Activities, Evidences, Signatures & Full Details (orden_actividades, evidencias, firmas_digitales)', () => {
  it('work order view modal provides tabs for Details, Checklist, Evidences and Signatures', async () => {
    renderWithProviders(<WorkOrdersPage />);
    const viewBtns = await screen.findAllByTestId('wo-view-btn');
    fireEvent.click(viewBtns[0]);

    await waitFor(() => {
      expect(screen.getByTestId('wo-view-modal')).toBeInTheDocument();
      expect(screen.getByTestId('wo-tab-activities')).toBeInTheDocument();
      expect(screen.getByTestId('wo-tab-evidences')).toBeInTheDocument();
      expect(screen.getByTestId('wo-tab-signatures')).toBeInTheDocument();
    });
  });

  it('work order form includes maintenance type, equipment, technician and notes fields', async () => {
    renderWithProviders(<WorkOrdersPage />);
    const addBtn = await screen.findByTestId('create-wo-btn');
    fireEvent.click(addBtn);

    await waitFor(() => {
      expect(screen.getByTestId('wo-form-equipment')).toBeInTheDocument();
      expect(screen.getByTestId('wo-form-technician')).toBeInTheDocument();
      expect(screen.getByTestId('wo-form-maint-type')).toBeInTheDocument();
      expect(screen.getByTestId('wo-form-notes')).toBeInTheDocument();
    });
  });

  it('editing a work order pre-populates the assigned technician in the technician dropdown', async () => {
    renderWithProviders(<WorkOrdersPage />);
    const editBtns = await screen.findAllByTestId('wo-edit-btn');
    fireEvent.click(editBtns[0]); // First work order has technician_id: 4

    await waitFor(() => {
      expect(screen.getByTestId('wo-edit-modal')).toBeInTheDocument();
      const techSelect = screen.getByTestId('wo-form-technician') as HTMLSelectElement;
      expect(techSelect).toBeInTheDocument();
      expect(techSelect.value).toBe('4');
    });
  });

  it('technician dropdown excludes Owner/Propietario from available maintenance staff', async () => {
    renderWithProviders(<WorkOrdersPage />);
    const addBtn = await screen.findByTestId('create-wo-btn');
    fireEvent.click(addBtn);

    await waitFor(() => {
      const techSelect = screen.getByTestId('wo-form-technician') as HTMLSelectElement;
      expect(techSelect).toBeInTheDocument();
      const optionsText = Array.from(techSelect.options).map((o) => o.text);
      expect(optionsText.some((text) => text.includes('Carlos Gómez'))).toBe(false);
      expect(optionsText.some((text) => text.includes('Mateo Hernández'))).toBe(true);
    });
  });
});

describe('TDD-DB-004: PersonnelPage — User Role Assignment (usuarios_roles)', () => {
  it('user create modal includes role selection dropdown', async () => {
    renderWithProviders(<PersonnelPage />);
    const addBtn = await screen.findByTestId('create-user-btn');
    fireEvent.click(addBtn);

    await waitFor(() => {
      expect(screen.getByTestId('user-form-role')).toBeInTheDocument();
    });
  });
});

describe('TDD-DB-005: IncidentsPage — Convert Incident to Work Order', () => {
  it('incident card includes action to generate a Work Order', async () => {
    renderWithProviders(<IncidentsPage />);
    expect(await screen.findByTestId('convert-to-wo-btn-4')).toBeInTheDocument();
  });
});
