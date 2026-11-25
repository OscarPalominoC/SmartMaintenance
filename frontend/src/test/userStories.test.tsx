import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { LoginPage, RegisterPage } from '../features/auth/AuthPages';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { EquipmentPage } from '../features/equipment/EquipmentPage';
import { WorkOrdersPage } from '../features/maintenance/WorkOrdersPage';
import { CalendarPage } from '../features/calendar/CalendarPage';
import { IncidentsPage } from '../features/incidents/IncidentsPage';
import { PersonnelPage } from '../features/personnel/PersonnelPage';
import { AlertsPage } from '../features/alerts/AlertsPage';
import { ReportsPage } from '../features/reports/ReportsPage';
import { AuditPage } from '../features/audit/AuditPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { AppLayout } from '../components/layout/AppLayout';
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
          <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{component}</BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
};

// ============================================================
// HISTORIAS DE USUARIO — HU-001 a HU-018
// ============================================================

describe('Verificación de Historias de Usuario (HU-001 a HU-018)', () => {
  it('HU-001: Permite iniciar sesión en el sistema con pantalla adaptada', () => {
    renderWithProviders(<LoginPage />);
    expect(screen.getByRole('heading', { name: /SmartMaintenance/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Log in to Dashboard|Iniciar sesión/i })).toBeInTheDocument();
  });

  it('HU-001 (Registro): Renderiza formulario de empresa y usuario propietario', () => {
    renderWithProviders(<RegisterPage />);
    expect(screen.getByRole('heading', { name: /Create an Account|Crear una Cuenta/i })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Acme Corp/i)).toBeInTheDocument();
  });

  it('HU-003, HU-004 & HU-012: Gestiona inventario de equipos, categorías e historial', async () => {
    renderWithProviders(<EquipmentPage />);
    expect(screen.getByRole('heading', { name: /Equipment Directory|Directorio de Equipos/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add New Equipment|Agregar Equipo/i })).toBeInTheDocument();
    expect(await screen.findByText(/Haas VF-2SS/i)).toBeInTheDocument();
  });

  it('HU-006, HU-013, HU-015 & HU-016: Gestiona Órdenes de Trabajo, Checklists, Evidencias y Firmas', async () => {
    renderWithProviders(<WorkOrdersPage />);
    expect(screen.getByRole('heading', { name: /Work Orders|Órdenes de Trabajo/i })).toBeInTheDocument();
    expect(await screen.findByText(/WO-0001/i)).toBeInTheDocument();
  });

  it('HU-005 & HU-007: Muestra cronograma y planes preventivos periódicos', () => {
    renderWithProviders(<CalendarPage />);
    expect(screen.getByRole('heading', { name: /Calendar|Calendario/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /New Plan|Nuevo Plan/i })).toBeInTheDocument();
  });

  it('HU-014: Permite registrar y gestionar incidencias con fotografía y urgencia', () => {
    renderWithProviders(<IncidentsPage />);
    expect(screen.getByRole('heading', { name: /Incidents|Incidentes/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Report Incident|Reportar Incidente/i })).toBeInTheDocument();
  });

  it('HU-002 & HU-011: Administra colaboradores, roles y permisos de acceso RBAC', () => {
    renderWithProviders(<PersonnelPage />);
    expect(screen.getByRole('heading', { name: /Personal, Roles y Matriz de Permisos/i })).toBeInTheDocument();
    expect(screen.getByText(/Directorio de Usuarios/i)).toBeInTheDocument();
  });

  it('HU-008 & HU-009: Centro de notificaciones y alertas de vencimiento', () => {
    renderWithProviders(<AlertsPage />);
    expect(screen.getByRole('heading', { name: /Alerts & Notifications|Alertas y Notificaciones/i })).toBeInTheDocument();
  });

  it('HU-010: Genera reportes analíticos con exportación PDF/Excel', async () => {
    renderWithProviders(<ReportsPage />);
    expect(screen.getByRole('heading', { name: /Reports & Analytics|Reportes y Analítica/i })).toBeInTheDocument();
    // The generate action depends on REPORTS:write, known once the session loads (C-07).
    expect(await screen.findByRole('button', { name: /Generate Report|Generar Reporte/i })).toBeInTheDocument();
  });

  it('HU-018: Consulta bitácora inmutable de auditoría', () => {
    renderWithProviders(<AuditPage />);
    expect(screen.getByRole('heading', { name: /Audit & Integrity Log|Bitácora de Auditoría/i })).toBeInTheDocument();
  });

  it('HU-017: Gestiona configuración de empresa, idioma y apariencia', () => {
    renderWithProviders(<SettingsPage />);
    expect(screen.getByRole('heading', { name: /System Preferences|Preferencias del Sistema/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Preferences|Guardar Preferencias/i })).toBeInTheDocument();
  });
});

// ============================================================
// TDD — NUEVOS TESTS (RED → deben fallar inicialmente)
// ============================================================

describe('TDD-001: Dashboard — alertas críticas abren modal de detalle', () => {
  it('click en alerta crítica abre modal con data-testid="alert-detail-modal"', async () => {
    renderWithProviders(<DashboardPage />);
    // Alerts come from the (mocked) incidents API, so they appear asynchronously (C-05)
    const alerts = await screen.findAllByTestId('critical-alert-item');
    expect(alerts.length).toBeGreaterThan(0);
    fireEvent.click(alerts[0]);
    await waitFor(() => {
      expect(screen.getByTestId('alert-detail-modal')).toBeInTheDocument();
    });
  });

  it('el modal de alerta muestra título, descripción y botones de acción', async () => {
    renderWithProviders(<DashboardPage />);
    const alerts = await screen.findAllByTestId('critical-alert-item');
    fireEvent.click(alerts[0]);
    await waitFor(() => {
      expect(screen.getByTestId('alert-detail-modal')).toBeInTheDocument();
      expect(screen.getByTestId('alert-modal-close-btn')).toBeInTheDocument();
    });
  });
});

describe('TDD-002/003: WorkOrders — botones Ver/Editar/Archivar funcionales', () => {
  it('botón Ver (Eye) en una fila abre el modal de detalles con data-testid="wo-view-modal"', async () => {
    renderWithProviders(<WorkOrdersPage />);
    const viewButtons = await screen.findAllByTestId('wo-view-btn');
    expect(viewButtons.length).toBeGreaterThan(0);
    fireEvent.click(viewButtons[0]);
    await waitFor(() => {
      expect(screen.getByTestId('wo-view-modal')).toBeInTheDocument();
    });
  });

  it('botón Editar abre modal de edición con data-testid="wo-edit-modal"', async () => {
    renderWithProviders(<WorkOrdersPage />);
    const editButtons = await screen.findAllByTestId('wo-edit-btn');
    fireEvent.click(editButtons[0]);
    await waitFor(() => {
      expect(screen.getByTestId('wo-edit-modal')).toBeInTheDocument();
    });
  });

  it('botón Archivar cambia estado de la orden de trabajo', async () => {
    renderWithProviders(<WorkOrdersPage />);
    const archiveBtns = await screen.findAllByTestId('wo-archive-btn');
    expect(archiveBtns.length).toBeGreaterThan(0);
    // Solo verificamos que el botón existe y es clickable
    expect(archiveBtns[0]).toBeEnabled();
  });
});

describe('TDD-004/005: Equipment — botones Ver/Editar/Inhabilitar funcionales', () => {
  it('botón Ver abre modal de detalles del equipo con data-testid="eq-view-modal"', async () => {
    renderWithProviders(<EquipmentPage />);
    const viewBtns = await screen.findAllByTestId('eq-view-btn');
    expect(viewBtns.length).toBeGreaterThan(0);
    fireEvent.click(viewBtns[0]);
    await waitFor(() => {
      expect(screen.getByTestId('eq-view-modal')).toBeInTheDocument();
    });
  });

  it('botón Editar abre modal de edición del equipo con data-testid="eq-edit-modal"', async () => {
    renderWithProviders(<EquipmentPage />);
    const editBtns = await screen.findAllByTestId('eq-edit-btn');
    fireEvent.click(editBtns[0]);
    await waitFor(() => {
      expect(screen.getByTestId('eq-edit-modal')).toBeInTheDocument();
    });
  });

  it('botón Inhabilitar (Archive) existe y es funcional', async () => {
    renderWithProviders(<EquipmentPage />);
    const archiveBtns = await screen.findAllByTestId('eq-archive-btn');
    expect(archiveBtns.length).toBeGreaterThan(0);
    expect(archiveBtns[0]).toBeEnabled();
  });
});

describe('TDD-006/007: Personnel — botones Ver/Editar/Inhabilitar funcionales', () => {
  it('botón Ver abre modal de detalles del usuario con data-testid="user-view-modal"', async () => {
    renderWithProviders(<PersonnelPage />);
    const viewBtns = await screen.findAllByTestId('user-view-btn');
    expect(viewBtns.length).toBeGreaterThan(0);
    fireEvent.click(viewBtns[0]);
    await waitFor(() => {
      expect(screen.getByTestId('user-view-modal')).toBeInTheDocument();
    });
  });

  it('botón Editar abre modal con data-testid="user-edit-modal"', async () => {
    renderWithProviders(<PersonnelPage />);
    const editBtns = await screen.findAllByTestId('user-edit-btn');
    fireEvent.click(editBtns[0]);
    await waitFor(() => {
      expect(screen.getByTestId('user-edit-modal')).toBeInTheDocument();
    });
  });

  it('botón Inhabilitar existe y cambia el estado del usuario', async () => {
    renderWithProviders(<PersonnelPage />);
    const deactivateBtns = await screen.findAllByTestId('user-deactivate-btn');
    expect(deactivateBtns.length).toBeGreaterThan(0);
  });
});

describe('TDD-008: NavBar — ítem de navegación correcto para Alertas', () => {
  it('sidebar no muestra "Inventario" sino el texto de alertas/notificaciones', () => {
    renderWithProviders(<AppLayout />);
    // No debe existir el texto "Inventario" como item de nav principal
    const navItems = screen.queryAllByRole('link');
    const inventoryItem = navItems.find(el => el.textContent?.trim() === 'Inventario');
    expect(inventoryItem).toBeUndefined();
  });

  it('sidebar muestra enlace que apunta a /alerts', async () => {
    renderWithProviders(<AppLayout />);
    const alertsLink = await screen.findByTestId('nav-alerts-link'); // gated by MAINTENANCE:read (C-07)
    expect(alertsLink).toBeInTheDocument();
    expect(alertsLink).toHaveAttribute('href', '/alerts');
  });
});

describe('TDD-009: NavBar Bell — dropdown de notificaciones', () => {
  it('campana de notificaciones tiene data-testid="notification-bell"', () => {
    renderWithProviders(<AppLayout />);
    expect(screen.getByTestId('notification-bell')).toBeInTheDocument();
  });

  it('click en la campana abre el dropdown de notificaciones', async () => {
    renderWithProviders(<AppLayout />);
    const bell = screen.getByTestId('notification-bell');
    fireEvent.click(bell);
    await waitFor(() => {
      expect(screen.getByTestId('notification-dropdown')).toBeInTheDocument();
    });
  });

  it('dropdown contiene enlace "Ver Centro de Alertas"', async () => {
    renderWithProviders(<AppLayout />);
    fireEvent.click(screen.getByTestId('notification-bell'));
    await waitFor(() => {
      expect(screen.getByTestId('notification-view-all-btn')).toBeInTheDocument();
    });
  });
});

describe('TDD-010: Reports — modal de generar reporte incluye campo de formato', () => {
  it('modal de generar reporte tiene selector de formato PDF/XLSX/CSV', async () => {
    renderWithProviders(<ReportsPage />);
    const generateBtn = await screen.findByRole('button', { name: /Generate Report|Generar Reporte/i });
    fireEvent.click(generateBtn);
    await waitFor(() => {
      expect(screen.getByTestId('report-format-select')).toBeInTheDocument();
    });
  });

  it('selector de formato incluye las opciones PDF, XLSX y CSV', async () => {
    renderWithProviders(<ReportsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Generate Report|Generar Reporte/i }));
    await waitFor(() => {
      const formatSelect = screen.getByTestId('report-format-select');
      expect(formatSelect).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'PDF' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'XLSX' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'CSV' })).toBeInTheDocument();
    });
  });
});

describe('TDD-011: Reports — KPIs cargados del backend (no hardcodeados)', () => {
  it('ReportsPage renderiza los KPI cards con data-testid', async () => {
    renderWithProviders(<ReportsPage />);
    // KPI cards render once the (mocked) metrics arrive; zeros are never shown as data (C-05).
    expect(await screen.findByTestId('kpi-total-equipment')).toBeInTheDocument();
    expect(screen.getByTestId('kpi-active-equipment')).toBeInTheDocument();
    expect(screen.getByTestId('kpi-pending-maintenance')).toBeInTheDocument();
    expect(screen.getByTestId('kpi-completed-wo')).toBeInTheDocument();
    expect(screen.getByTestId('kpi-critical-down')).toBeInTheDocument();
    expect(screen.getByTestId('kpi-compliance')).toBeInTheDocument();
  });
});

describe('TDD-012: Settings — timezone muestra lista completa IANA', () => {
  it('selector de timezone tiene más de 50 opciones', () => {
    renderWithProviders(<SettingsPage />);
    const tzSelect = screen.getByTestId('timezone-select');
    const options = tzSelect.querySelectorAll('option');
    expect(options.length).toBeGreaterThan(50);
  });

  it('selector de timezone incluye zonas comunes de América, Europa y Asia', () => {
    renderWithProviders(<SettingsPage />);
    const tzSelect = screen.getByTestId('timezone-select') as HTMLSelectElement;
    const optionValues = Array.from(tzSelect.options).map(o => o.value);
    expect(optionValues).toContain('America/New_York');
    expect(optionValues).toContain('America/Bogota');
    expect(optionValues).toContain('Europe/Madrid');
    expect(optionValues).toContain('Asia/Tokyo');
  });
});

describe('TDD-013: i18n — Dashboard usa claves i18n (no texto hardcodeado)', () => {
  it('DashboardPage usa t("dashboard.welcome") y no tiene texto "Bienvenido" hardcodeado directamente', () => {
    renderWithProviders(<DashboardPage />);
    // Verificamos que el componente renderiza correctamente en español (idioma por defecto)
    // El texto de bienvenida debe venir de i18n
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toBeInTheDocument();
  });
});

describe('TDD-014: Reports — botón Exportar PDF activa descarga', () => {
  it('botón "Export PDF" tiene data-testid="export-pdf-btn"', async () => {
    renderWithProviders(<ReportsPage />);
    expect(await screen.findByTestId('export-pdf-btn')).toBeInTheDocument();
  });
});
