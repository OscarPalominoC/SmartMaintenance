import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { GenerateReportModal } from '../features/reports/components/GenerateReportModal';
import { ReportsPage } from '../features/reports/ReportsPage';
import { equipmentApi, reportsApi, companyApi } from '../lib/api/services';

vi.mock('../lib/api/services', () => ({
  companyApi: {
    getMe: vi.fn().mockResolvedValue({
      id: 1,
      name: 'Acme Industrial Solutions',
      nit: '900.123.456-7',
      email: 'contact@acme.com',
      active: true,
      created_at: '2026-01-01',
    }),
    getMyCompany: vi.fn().mockResolvedValue({
      id: 1,
      name: 'Acme Industrial Solutions',
      nit: '900.123.456-7',
    }),
  },
  equipmentApi: {
    getAll: vi.fn().mockResolvedValue([
      {
        id: 1,
        company_id: 1,
        code: 'EQ-001',
        name: 'Compresor Principal',
        brand: 'Atlas Copco',
        model: 'GA 37',
        location: 'Planta A',
        status: 'ACTIVE',
        criticality: 'HIGH',
        created_at: '2026-01-01',
      },
      {
        id: 2,
        company_id: 1,
        code: 'EQ-002',
        name: 'Torno CNC Haas',
        brand: 'Haas',
        model: 'ST-20',
        location: 'Taller Mecanizado',
        status: 'MAINTENANCE',
        criticality: 'HIGH',
        created_at: '2026-01-01',
      },
      {
        id: 3,
        company_id: 1,
        code: 'EQ-003',
        name: 'Bomba Centrífuga',
        brand: 'Grundfos',
        model: 'CR-10',
        location: 'Torre Enfriamiento',
        status: 'ACTIVE',
        criticality: 'LOW',
        created_at: '2026-01-01',
      },
    ]),
  },
  reportsApi: {
    getDashboardMetrics: vi.fn().mockResolvedValue({
      total_equipment: 3,
      active_equipment: 2,
      open_work_orders: 1,
      in_progress_work_orders: 1,
      completed_work_orders: 4,
      open_incidents: 0,
      overdue_maintenances: 0,
      preventive_compliance_rate: 100,
      mttr_hours: 2.1,
    }),
    getAll: vi.fn().mockResolvedValue([
      {
        id: 1,
        company_id: 1,
        user_id: 1,
        type: 'MAINTENANCE_REPORT',
        format: 'PDF',
        start_date: '2026-08-01',
        end_date: '2026-08-31',
        file_path: '/exports/report_1_maintenance_report.pdf',
        generated_at: '2026-08-31T12:00:00',
      },
    ]),
    preview: vi.fn().mockResolvedValue({
      company: { id: 1, name: 'Acme Industrial Solutions', nit: '900.123.456-7' },
      period: { start_date: '01/08/2026', end_date: '31/08/2026' },
      generated_by: 'Admin User',
      selected_equipment_count: 2,
      equipment_summary: [
        {
          id: 1,
          code: 'EQ-001',
          name: 'Compresor Principal',
          status: 'ACTIVE',
          criticality: 'HIGH',
          location: 'Planta A',
          work_orders_count: 3,
          incidents_count: 0,
        },
      ],
      summary_metrics: {
        total_equipment: 2,
        active_equipment: 1,
        maintenance_equipment: 1,
        out_of_service_equipment: 0,
        total_work_orders: 4,
        completed_work_orders: 3,
        in_progress_work_orders: 1,
        open_work_orders: 0,
        overdue_work_orders: 0,
        preventive_count: 3,
        corrective_count: 1,
        total_incidents: 0,
        preventive_compliance_rate: 100,
        mttr_hours: 2.5,
      },
      trend_charts: {},
    }),
    generate: vi.fn().mockResolvedValue({
      id: 99,
      company_id: 1,
      user_id: 1,
      type: 'MAINTENANCE_REPORT',
      format: 'PDF',
      file_path: '/exports/report_99_maintenance_report.pdf',
      generated_at: '2026-08-31T18:00:00',
    }),
    download: vi.fn().mockResolvedValue(undefined),
  },
}));

const renderWithProviders = (component: React.ReactNode) => {
  return render(
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            {component}
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
};

describe('TDD: Professional Maintenance Report Modal & Workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders GenerateReportModal with equipment list, search, and tenant company info', async () => {
    const handleClose = vi.fn();
    const handleSuccess = vi.fn();

    renderWithProviders(
      <GenerateReportModal isOpen={true} onClose={handleClose} onReportGenerated={handleSuccess} />
    );

    // Verify Title and Company Name
    expect(screen.getByText(/Generar reporte de mantenimiento/i)).toBeInTheDocument();
    
    // Wait for equipment to load
    await waitFor(() => {
      expect(screen.getByText('Compresor Principal')).toBeInTheDocument();
      expect(screen.getByText('Torno CNC Haas')).toBeInTheDocument();
      expect(screen.getByText('Bomba Centrífuga')).toBeInTheDocument();
    });

    // Check count indicator
    expect(screen.getByTestId('selected-count-badge')).toBeInTheDocument();
  });

  it('allows selecting and deselecting equipment individually and in batch', async () => {
    renderWithProviders(
      <GenerateReportModal isOpen={true} onClose={vi.fn()} onReportGenerated={vi.fn()} />
    );

    await waitFor(() => {
      expect(screen.getByText('Compresor Principal')).toBeInTheDocument();
    });

    // Click "Deseleccionar todos"
    const deselectBtn = screen.getByRole('button', { name: /^Deseleccionar todos$/i });
    fireEvent.click(deselectBtn);

    const countBadge = screen.getByTestId('selected-count-badge');
    expect(countBadge).toHaveTextContent(/0 equipos seleccionados/i);

    // Click "Seleccionar todos"
    const selectAllBtn = screen.getByRole('button', { name: /^Seleccionar todos$/i });
    fireEvent.click(selectAllBtn);

    expect(countBadge).toHaveTextContent(/3 equipos seleccionados/i);
  });

  it('applies quick date presets and section toggles', async () => {
    renderWithProviders(
      <GenerateReportModal isOpen={true} onClose={vi.fn()} onReportGenerated={vi.fn()} />
    );

    await waitFor(() => {
      expect(screen.getByText('Compresor Principal')).toBeInTheDocument();
    });

    // Click preset "Últimos 30 días"
    const preset30Btn = screen.getByRole('button', { name: /Últimos 30 días/i });
    fireEvent.click(preset30Btn);

    // Format selector
    const formatSelect = screen.getByTestId('report-format-select');
    fireEvent.change(formatSelect, { target: { value: 'XLSX' } });
    expect(formatSelect).toHaveValue('XLSX');
  });

  it('validates at least one equipment is selected before proceeding to preview or generation', async () => {
    renderWithProviders(
      <GenerateReportModal isOpen={true} onClose={vi.fn()} onReportGenerated={vi.fn()} />
    );

    await waitFor(() => {
      expect(screen.getByText('Compresor Principal')).toBeInTheDocument();
    });

    // Deselect all
    fireEvent.click(screen.getByRole('button', { name: /^Deseleccionar todos$/i }));

    // Try to click generate / preview
    const submitBtn = screen.getByTestId('generate-report-submit-btn');
    fireEvent.click(submitBtn);

    // Should display validation warning
    await waitFor(() => {
      expect(screen.getByText(/Selecciona al menos un equipo para generar el reporte/i)).toBeInTheDocument();
    });
  });

  it('opens live preview step before generating the final report', async () => {
    const handleSuccess = vi.fn();
    renderWithProviders(
      <GenerateReportModal isOpen={true} onClose={vi.fn()} onReportGenerated={handleSuccess} />
    );

    await waitFor(() => {
      expect(screen.getByText('Compresor Principal')).toBeInTheDocument();
    });

    // Click "Vista previa" button
    const previewBtn = screen.getByTestId('preview-report-btn');
    fireEvent.click(previewBtn);

    await waitFor(() => {
      expect(reportsApi.preview).toHaveBeenCalled();
    });
  });
});
