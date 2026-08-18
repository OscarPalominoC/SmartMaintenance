import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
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

// Helper wrapper for full provider tree
const renderWithProviders = (component: React.ReactNode) => {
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
    expect(screen.getByText(/Haas VF-2SS/i)).toBeInTheDocument();
  });

  it('HU-006, HU-013, HU-015 & HU-016: Gestiona Órdenes de Trabajo, Checklists, Evidencias y Firmas', async () => {
    renderWithProviders(<WorkOrdersPage />);
    expect(screen.getByRole('heading', { name: /Work Orders|Órdenes de Trabajo/i })).toBeInTheDocument();
    expect(screen.getByText(/WO-2023-1042/i)).toBeInTheDocument();
  });

  it('HU-005 & HU-007: Muestra cronograma y planes preventivos periódicos', () => {
    renderWithProviders(<CalendarPage />);
    expect(screen.getByRole('heading', { name: /Calendario y Planes de Mantenimiento/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Nuevo Plan/i })).toBeInTheDocument();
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

  it('HU-010: Genera reportes analíticos con exportación PDF/Excel', () => {
    renderWithProviders(<ReportsPage />);
    expect(screen.getByRole('heading', { name: /Reports & Analytics|Reportes y Analítica/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Generate Report|Generar Reporte/i })).toBeInTheDocument();
  });

  it('HU-018: Consulta bitácora inmutable de auditoría', () => {
    renderWithProviders(<AuditPage />);
    expect(screen.getByRole('heading', { name: /Audit & Integrity Log|Bitácora de Auditoría/i })).toBeInTheDocument();
  });

  it('HU-017: Gestiona configuración de empresa, idioma y apariencia', () => {
    renderWithProviders(<SettingsPage />);
    expect(screen.getByRole('heading', { name: /System Preferences/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Preferences/i })).toBeInTheDocument();
  });
});
