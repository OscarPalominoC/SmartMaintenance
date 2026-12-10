import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import '../lib/i18n';
import i18n from '../lib/i18n';
import { AuthProvider } from '../app/providers/AuthProvider';
import { ToastProvider } from '../app/providers/ToastProvider';
import { ThemeProvider } from '../app/providers/ThemeProvider';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { SupervisorDashboard } from '../features/dashboard/SupervisorDashboard';
import { WorkshopLeadDashboard } from '../features/dashboard/WorkshopLeadDashboard';
import { TechnicianDashboard } from '../features/dashboard/TechnicianDashboard';
import { MachineOperatorDashboard } from '../features/dashboard/MachineOperatorDashboard';
import { ExecutiveAuditDashboard } from '../features/dashboard/ExecutiveAuditDashboard';
import { WorkOrdersPage } from '../features/maintenance/WorkOrdersPage';
import { ProfilePage } from '../features/settings/ProfilePage';
import { AppLayout } from '../components/layout/AppLayout';
import { GlobalSearchModal } from '../components/common/GlobalSearchModal';

// Mock API services for deterministic unit testing
vi.mock('../lib/api/services', () => ({
  // Explicit authenticated owner (C-03: the app no longer fabricates one from a demo token).
  authApi: {
    getMe: vi.fn().mockResolvedValue({
      id: 1, company_id: 1, first_name: 'Carlos', last_name: 'Gómez', email: 'owner@test.local',
      is_owner: true, active: true, created_at: '2026-08-01T10:00:00',
    }),
    logout: vi.fn().mockResolvedValue(undefined),
  },
  companyApi: {
    getMe: vi.fn().mockResolvedValue({ id: 1, name: 'Empresa de Pruebas S.A.S.', active: true, created_at: '' }),
  },
  reportsApi: {
    getDashboardMetrics: vi.fn().mockResolvedValue({
      total_equipment: 10,
      active_equipment: 8,
      open_work_orders: 3,
      in_progress_work_orders: 2,
      completed_work_orders: 15,
      open_incidents: 1,
      overdue_maintenances: 0,
      preventive_compliance_rate: 96.5,
      mttr_hours: 2.4,
    }),
    generate: vi.fn().mockResolvedValue({ id: 1 }),
    download: vi.fn().mockResolvedValue(undefined),
  },
  workOrdersApi: {
    getAll: vi.fn().mockResolvedValue([
      { id: 1, company_id: 1, equipment_id: 1, technician_id: 4, priority: 'HIGH', status: 'IN_PROGRESS', description: 'Cambio de husillo y calibración', estimated_hours: 4.5, scheduled_date: '2026-09-01' },
      { id: 2, company_id: 1, equipment_id: 2, technician_id: 4, priority: 'CRITICAL', status: 'OPEN', description: 'Fuga de aceite y sobrepresión', estimated_hours: 2.0, scheduled_date: '2026-09-02' },
      { id: 3, company_id: 1, equipment_id: 1, technician_id: 4, priority: 'MEDIUM', status: 'IN_REVIEW', description: 'Inspección de guías lineales', estimated_hours: 1.5, scheduled_date: '2026-09-03' },
      { id: 4, company_id: 1, equipment_id: 2, technician_id: 4, priority: 'LOW', status: 'COMPLETED', description: 'Limpieza periódica de intercambiador', estimated_hours: 3.0, scheduled_date: '2026-09-04' },
    ]),
    getActivities: vi.fn().mockResolvedValue([]),
    getEvidences: vi.fn().mockResolvedValue([]),
    getSignatures: vi.fn().mockResolvedValue([]),
    update: vi.fn().mockResolvedValue({ id: 1, status: 'IN_PROGRESS' }),
    create: vi.fn().mockResolvedValue({ id: 99, status: 'OPEN' }),
  },
  equipmentApi: {
    getAll: vi.fn().mockResolvedValue([
      { id: 1, company_id: 1, name: 'Haas CNC VF-2', code: 'CNC-01', brand: 'Haas', model: 'VF-2', location: 'Taller Mecanizado', status: 'ACTIVE', criticality: 'HIGH', created_at: '' },
      { id: 2, company_id: 1, name: 'Compresor Atlas Copco', code: 'CMP-02', brand: 'Atlas Copco', model: 'GA 37', location: 'Cuarto Compresores', status: 'MAINTENANCE', criticality: 'CRITICAL', created_at: '' },
    ]),
  },
  usersApi: {
    getAll: vi.fn().mockResolvedValue([
      { id: 4, company_id: 1, email: 'tecnico@empresa.com', first_name: 'Carlos', last_name: 'Mendoza', is_owner: false, is_active: true, created_at: '' },
    ]),
    getTechniciansWorkload: vi.fn().mockResolvedValue([
      { id: 4, first_name: 'Carlos', last_name: 'Mendoza', active_orders_count: 2, availability: 'BUSY' },
    ]),
    update: vi.fn().mockResolvedValue({ id: 1, first_name: 'Admin', last_name: 'User' }),
    changePassword: vi.fn().mockResolvedValue({ message: 'Success' }),
  },
  incidentsApi: {
    getAll: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue({ id: 1 }),
  },
  auditApi: {
    getPage: vi.fn().mockResolvedValue({ data: [], meta: { page: 1, size: 50, total: 0, pages: 1 }, links: { self: '', first: '', last: '', prev: null, next: null } }),
  },
  notificationsApi: {
    getAll: vi.fn().mockResolvedValue([
      { id: 1, company_id: 1, user_id: 1, title: 'OT #1 Asignada', message: 'Se le ha asignado una nueva orden de trabajo', type: 'WORK_ORDER', read: false, created_at: new Date().toISOString() },
    ]),
    markRead: vi.fn().mockResolvedValue({ message: 'Read' }),
    markAllRead: vi.fn().mockResolvedValue({ message: 'All read' }),
  },
  searchApi: {
    search: vi.fn().mockResolvedValue({
      equipments: [{ id: 1, title: 'Haas CNC VF-2', subtitle: 'CNC-01', type: 'EQUIPMENT', url: '/equipment' }],
      work_orders: [],
      incidents: [],
      users: [],
    }),
  },
  maintenanceApi: {
    getTypes: vi.fn().mockResolvedValue([{ id: 1, name: 'Preventivo' }, { id: 2, name: 'Correctivo' }]),
    getPlans: vi.fn().mockResolvedValue([]),
    getCalendar: vi.fn().mockResolvedValue([]),
  },
}));

const renderWithProviders = (component: React.ReactNode) => {
  localStorage.setItem('sm_access_token', 'test-access-token');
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

import { Equipment, WorkOrder, User } from '../types/domain';

const mockEquipments: Equipment[] = [
  { id: 1, company_id: 1, name: 'Haas CNC VF-2', code: 'CNC-01', brand: 'Haas', model: 'VF-2', location: 'Taller Mecanizado', status: 'ACTIVE', criticality: 'HIGH', created_at: '' },
  { id: 2, company_id: 1, name: 'Compresor Atlas Copco', code: 'CMP-02', brand: 'Atlas Copco', model: 'GA 37', location: 'Cuarto Compresores', status: 'MAINTENANCE', criticality: 'HIGH', created_at: '' },
];

const mockWorkOrders: WorkOrder[] = [
  { id: 1, company_id: 1, equipment_id: 1, technician_id: 4, priority: 'HIGH', status: 'IN_PROGRESS', description: 'Cambio de husillo y calibración', estimated_hours: 4.5, scheduled_date: '2026-09-01', created_at: '' },
  { id: 2, company_id: 1, equipment_id: 2, technician_id: 4, priority: 'CRITICAL', status: 'OPEN', description: 'Fuga de aceite y sobrepresión', estimated_hours: 2.0, scheduled_date: '2026-09-02', created_at: '' },
  { id: 3, company_id: 1, equipment_id: 1, technician_id: 4, priority: 'MEDIUM', status: 'IN_REVIEW', description: 'Inspección de guías lineales', estimated_hours: 1.5, scheduled_date: '2026-09-03', created_at: '' },
  { id: 4, company_id: 1, equipment_id: 2, technician_id: 4, priority: 'LOW', status: 'COMPLETED', description: 'Limpieza periódica de intercambiador', estimated_hours: 3.0, scheduled_date: '2026-09-04', created_at: '' },
];

const mockTechnicians: User[] = [
  { id: 4, company_id: 1, email: 'tecnico@empresa.com', first_name: 'Carlos', last_name: 'Mendoza', is_owner: false, is_active: true, created_at: '' } as unknown as User,
];

const mockMetrics = {
  total_equipment: 10,
  active_equipment: 8,
  open_work_orders: 3,
  in_progress_work_orders: 2,
  completed_work_orders: 15,
  open_incidents: 1,
  overdue_maintenances: 0,
  preventive_compliance_rate: 96.5,
  mttr_hours: 2.4,
};

describe('Nuevas Historias de Usuario (HU-011 a HU-042)', () => {
  beforeEach(() => {
    i18n.changeLanguage('es');
  });

  /* ─────────────────────────────────────────────────────────────
     HU-011 a HU-014: Supervisor de Planta
  ────────────────────────────────────────────────────────────── */
  it('HU-011 a HU-014: Supervisor Dashboard muestra KPIs operativos, tasa de cumplimiento y equipos críticos', () => {
    renderWithProviders(
      <SupervisorDashboard
        metrics={mockMetrics}
        equipments={mockEquipments}
        workOrders={mockWorkOrders}
        incidents={[]}
        onNavigate={vi.fn()}
      />
    );

    expect(screen.getByTestId('supervisor-dashboard')).toBeInTheDocument();
    expect(screen.getByText(/96.5%/i)).toBeInTheDocument();
    expect(screen.getByText(/Haas CNC VF-2/i)).toBeInTheDocument();
  });

  /* ─────────────────────────────────────────────────────────────
     HU-015 a HU-020: Jefe de Taller & Kanban
  ────────────────────────────────────────────────────────────── */
  it('HU-015 a HU-017: Workshop Lead Dashboard muestra pipeline y carga de técnicos', () => {
    renderWithProviders(
      <WorkshopLeadDashboard
        metrics={mockMetrics}
        workOrders={mockWorkOrders}
        technicians={mockTechnicians}
        onNavigate={vi.fn()}
        onCreateWorkOrder={vi.fn()}
      />
    );

    expect(screen.getByTestId('workshop-dashboard')).toBeInTheDocument();
    expect(screen.getByText(/Disponibilidad y Carga de Técnicos/i)).toBeInTheDocument();
  });

  it('HU-018: Tablero Kanban interactivo con 5 estados en WorkOrdersPage', async () => {
    renderWithProviders(<WorkOrdersPage />);

    // Toggle to Kanban view
    const kanbanBtn = screen.getByTestId('view-kanban-btn');
    fireEvent.click(kanbanBtn);

    expect(await screen.findByTestId('kanban-board')).toBeInTheDocument();
    expect(screen.getByText(/En Ejecución/i)).toBeInTheDocument();
    expect(screen.getByText(/En Revisión/i)).toBeInTheDocument();
    expect(screen.getByText(/Completada/i)).toBeInTheDocument();
  });

  /* ─────────────────────────────────────────────────────────────
     HU-021 a HU-027: Técnico de Mantenimiento
  ────────────────────────────────────────────────────────────── */
  it('HU-021 a HU-027: Technician Dashboard permite ver órdenes asignadas y modal de ejecución', () => {
    renderWithProviders(
      <TechnicianDashboard
        currentUserId={4}
        workOrders={mockWorkOrders}
        equipments={mockEquipments}
        onRefresh={vi.fn()}
        onNavigate={vi.fn()}
      />
    );

    expect(screen.getByTestId('technician-dashboard')).toBeInTheDocument();
    expect(screen.getByText(/Cambio de husillo y calibración/i)).toBeInTheDocument();
    expect(screen.getByTestId('resume-wo-1')).toBeInTheDocument();
  });

  /* ─────────────────────────────────────────────────────────────
     HU-028 a HU-031: Operario de Máquina
  ────────────────────────────────────────────────────────────── */
  it('HU-028 a HU-031: Machine Operator Dashboard permite reportar anomalías rápidamente', () => {
    renderWithProviders(
      <MachineOperatorDashboard
        equipments={mockEquipments}
        incidents={[]}
        onRefresh={vi.fn()}
      />
    );

    expect(screen.getByTestId('machine-operator-dashboard')).toBeInTheDocument();
    expect(screen.getByTestId('report-failure-form')).toBeInTheDocument();
    expect(screen.getByTestId('submit-failure-btn')).toBeInTheDocument();
  });

  /* ─────────────────────────────────────────────────────────────
     HU-032 a HU-037: Auditor / Cliente Externo
  ────────────────────────────────────────────────────────────── */
  it('HU-032 a HU-037: Executive Audit Dashboard presenta trazabilidad y botón de exportación', async () => {
    renderWithProviders(
      <ExecutiveAuditDashboard
        metrics={mockMetrics}
        equipments={mockEquipments}
        workOrders={mockWorkOrders}
        onNavigate={vi.fn()}
      />
    );

    expect(screen.getByTestId('executive-audit-dashboard')).toBeInTheDocument();
    expect(await screen.findByTestId('export-audit-btn')).toBeInTheDocument();
  });

  /* ─────────────────────────────────────────────────────────────
     Dashboard Unified View (Simulator Eliminated)
  ────────────────────────────────────────────────────────────── */
  it('DashboardPage renderiza vista unificada con KPIs y gráficos sin simulador de roles', async () => {
    renderWithProviders(<DashboardPage />);

    expect(screen.getByTestId('dashboard-page')).toBeInTheDocument();
    expect(screen.queryByTestId('role-simulator-tabs')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Panel de Control/i })).toBeInTheDocument();
  });

  /* ─────────────────────────────────────────────────────────────
     HU-038 a HU-040: Notificaciones en AppLayout
  ────────────────────────────────────────────────────────────── */
  it('HU-038 a HU-040: Centro de Notificaciones en AppLayout muestra notificaciones y marcar leídas', async () => {
    renderWithProviders(<AppLayout><div>Content</div></AppLayout>);

    const notifBell = screen.getByTestId('notification-bell');
    fireEvent.click(notifBell);

    expect(await screen.findByTestId('notification-dropdown')).toBeInTheDocument();
    expect(screen.getByTestId('notification-mark-all-btn')).toBeInTheDocument();
  });

  /* ─────────────────────────────────────────────────────────────
     Global Search (Ctrl+K)
  ────────────────────────────────────────────────────────────── */
  it('GlobalSearchModal permite búsqueda instantánea multi-entidad', async () => {
    renderWithProviders(<GlobalSearchModal isOpen={true} onClose={vi.fn()} />);

    expect(screen.getByTestId('global-search-modal')).toBeInTheDocument();
    const searchInput = screen.getByTestId('global-search-input');
    fireEvent.change(searchInput, { target: { value: 'Haas' } });
    expect(searchInput).toHaveValue('Haas');
  });

  /* ─────────────────────────────────────────────────────────────
     HU-041: Perfil y Preferencias
  ────────────────────────────────────────────────────────────── */
  it('HU-041: ProfilePage permite actualizar datos personales y cambiar idioma', () => {
    renderWithProviders(<ProfilePage />);

    expect(screen.getByTestId('profile-page')).toBeInTheDocument();
    expect(screen.getByText(/Mi Perfil y Preferencias/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Información Personal/i })).toBeInTheDocument();
  });

  /* ─────────────────────────────────────────────────────────────
     Soporte Multilenguaje (ES / EN)
  ────────────────────────────────────────────────────────────── */
  it('Soporta múltiples idiomas (Español e Inglés)', () => {
    i18n.changeLanguage('en');
    renderWithProviders(
      <SupervisorDashboard
        metrics={mockMetrics}
        equipments={mockEquipments}
        workOrders={mockWorkOrders}
        incidents={[]}
        onNavigate={vi.fn()}
      />
    );

    expect(screen.getByText(/Plant Operations Dashboard/i)).toBeInTheDocument();
    expect(screen.getByText(/Preventive Compliance/i)).toBeInTheDocument();
  });
});
