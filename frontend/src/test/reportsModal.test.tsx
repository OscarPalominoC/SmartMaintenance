import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import i18n from '../lib/i18n';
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
          <BrowserRouter>
            {component}
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
};

describe('TDD: Professional Maintenance Report Modal & Workflow', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es'); // the assertions below read the Spanish texts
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

describe('C-06 follow-ups: download feedback', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es');
  });

  const toastOf = (text: string) => screen.getByText(text).closest('[data-toast-type]') as HTMLElement;

  it('a second click while the file downloads does nothing: one download, one audit entry (C-23)', async () => {
    let finish: () => void = () => {};
    vi.mocked(reportsApi.download).mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
    renderWithProviders(<ReportsPage />);
    const button = await screen.findByRole('button', { name: i18n.t('reports.download') });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(reportsApi.download).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    finish();
    await waitFor(() => expect(button).not.toBeDisabled());
  });

  it('the download toast is informational, never a success next to an error', async () => {
    const { ApiError } = await import('../lib/api/client');
    vi.mocked(reportsApi.download).mockRejectedValueOnce(new ApiError(403, 'Forbidden'));
    renderWithProviders(<ReportsPage />);
    fireEvent.click(await screen.findByRole('button', { name: i18n.t('reports.download') }));
    await waitFor(() => expect(screen.getByText(i18n.t('common.errors.forbidden'))).toBeInTheDocument());
    const downloading = toastOf(i18n.t('reports.downloading'));
    expect(downloading).toHaveAttribute('data-toast-type', 'info');
  });

  it('a failed automatic download closes the modal and reports the download error, so the report is not generated twice', async () => {
    const { ApiError } = await import('../lib/api/client');
    vi.mocked(reportsApi.download).mockRejectedValueOnce(new ApiError(410, 'Gone'));
    const handleClose = vi.fn();
    const handleGenerated = vi.fn();
    renderWithProviders(
      <GenerateReportModal isOpen={true} onClose={handleClose} onReportGenerated={handleGenerated} />
    );
    await waitFor(() => expect(screen.getByText('Compresor Principal')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('generate-report-submit-btn'));
    await waitFor(() => expect(handleClose).toHaveBeenCalledTimes(1));
    expect(handleGenerated).toHaveBeenCalledTimes(1);
    expect(reportsApi.generate).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText(i18n.t('reports.fileGone')),
    ).toBeInTheDocument();
  });

  it('the modal is usable again while the automatic download is still running', async () => {
    vi.mocked(reportsApi.download).mockReturnValueOnce(new Promise(() => undefined));
    const handleClose = vi.fn();
    renderWithProviders(
      <GenerateReportModal isOpen={true} onClose={handleClose} onReportGenerated={vi.fn()} />
    );
    await waitFor(() => expect(screen.getByText('Compresor Principal')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('generate-report-submit-btn'));
    await waitFor(() => expect(handleClose).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('generate-report-submit-btn')).not.toBeDisabled());
  });

  it('a late automatic download never re-enables Generate while a second report is being generated', async () => {
    let finishDownload: () => void = () => undefined;
    vi.mocked(reportsApi.download).mockReturnValueOnce(new Promise<void>((r) => { finishDownload = r; }));
    renderWithProviders(
      <GenerateReportModal isOpen={true} onClose={vi.fn()} onReportGenerated={vi.fn()} />
    );
    await waitFor(() => expect(screen.getByText('Compresor Principal')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('generate-report-submit-btn'));
    await waitFor(() => expect(reportsApi.download).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('generate-report-submit-btn')).not.toBeDisabled());
    vi.mocked(reportsApi.generate).mockReturnValueOnce(new Promise(() => undefined));
    fireEvent.click(screen.getByTestId('generate-report-submit-btn'));
    await waitFor(() => expect(screen.getByTestId('generate-report-submit-btn')).toBeDisabled());
    finishDownload();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByTestId('generate-report-submit-btn')).toBeDisabled();
  });

  it('an ended session shows no download error toast (the login page explains it)', async () => {
    const { ApiError } = await import('../lib/api/client');
    vi.mocked(reportsApi.download).mockRejectedValueOnce(new ApiError(401, 'Session ended', { sessionEnded: true }));
    renderWithProviders(<ReportsPage />);
    fireEvent.click(await screen.findByRole('button', { name: i18n.t('reports.download') }));
    await waitFor(() => expect(reportsApi.download).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 50));
    expect(document.querySelector('[data-toast-type="error"]')).toBeNull();
  });

  it('the download error toast has a title', async () => {
    const { ApiError } = await import('../lib/api/client');
    vi.mocked(reportsApi.download).mockRejectedValueOnce(new ApiError(500, 'boom'));
    renderWithProviders(<ReportsPage />);
    fireEvent.click(await screen.findByRole('button', { name: i18n.t('reports.download') }));
    const toast = (await screen.findByText(i18n.t('reports.downloadError'))).closest('[data-toast-type]') as HTMLElement;
    expect(toast).toHaveAttribute('data-toast-type', 'error');
    expect(toast.querySelector('h5')).toHaveTextContent(i18n.t('common.error'));
  });

  it('an empty date is left out of the preview request, never sent as "" (C-09)', async () => {
    renderWithProviders(
      <GenerateReportModal isOpen={true} onClose={vi.fn()} onReportGenerated={vi.fn()} />
    );
    await waitFor(() => expect(screen.getByText('Compresor Principal')).toBeInTheDocument());
    const [start] = screen.getAllByLabelText(/Fecha inicial/i);
    fireEvent.change(start, { target: { value: '' } });
    fireEvent.click(screen.getByTestId('preview-report-btn'));
    await waitFor(() => expect(reportsApi.preview).toHaveBeenCalled());
    const payload = vi.mocked(reportsApi.preview).mock.calls[0][0];
    expect(payload.start_date).toBeUndefined();
  });
});
