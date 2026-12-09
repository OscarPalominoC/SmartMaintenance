/**
 * Test-only API double with sample data (C-05 / H-02).
 *
 * These records used to live inside the pages as "fallback" data shown whenever
 * the API failed — production then displayed invented equipment and orders and
 * hid real errors. They now exist only here: tests that render pages without a
 * backend must mock the services explicitly.
 */
import { vi } from 'vitest';
import {
  alertsApi,
  auditApi,
  categoriesApi,
  equipmentApi,
  incidentsApi,
  maintenanceApi,
  notificationsApi,
  permissionsApi,
  reportsApi,
  rolesApi,
  usersApi,
  workOrdersApi,
} from '../../lib/api/services';
import type {
  PageMeta,
  Paginated,
  Category,
  Incident,
  Equipment,
  EquipmentSpec,
  MaintenanceType,
  User,
  WorkOrder,
  WorkOrderActivity,
  WorkOrderEvidence,
} from '../../types/domain';

/** A one-page envelope (C-24) for mocking getPage(). */
export function pageOf<T>(data: T[], meta: Partial<PageMeta> = {}): Paginated<T> {
  const size = meta.size ?? 50;
  const total = meta.total ?? data.length;
  const pages = meta.pages ?? Math.max(1, Math.ceil(total / size));
  const page = meta.page ?? 1;
  return {
    data,
    meta: { page, size, total, pages },
    links: { self: '', first: '', last: '', prev: page > 1 ? 'prev' : null, next: page < pages ? 'next' : null },
  };
}

export const SAMPLE_EQUIPMENT: Equipment[] = [
  { id: 1, company_id: 1, category_id: 1, code: 'MAC-001', name: 'Haas VF-2SS', brand: 'Haas Automation', model: 'VF-2SS', serial_number: 'HAAS-9982', location: 'Taller de Mecanizado', status: 'ACTIVE', criticality: 'HIGH', created_at: '', acquisition_date: '2023-05-12' },
  { id: 2, company_id: 1, category_id: 2, code: 'CNV-102', name: 'Banda Transportadora C2', brand: 'FlexLink', model: 'X45', serial_number: 'FL-4521', location: 'Línea de Ensamble A', status: 'MAINTENANCE', criticality: 'HIGH', created_at: '', acquisition_date: '2022-11-01' },
  { id: 3, company_id: 1, category_id: 3, code: 'HVAC-004', name: 'Torre de Enfriamiento Unit 4', brand: 'Trane', model: 'CTA-500', serial_number: 'TR-0043', location: 'Terraza Sector Este', status: 'OUT_OF_SERVICE', criticality: 'MEDIUM', created_at: '', acquisition_date: '2021-08-20' },
  { id: 4, company_id: 1, category_id: 4, code: 'VEH-041', name: 'Montacargas Eléctrico F-01', brand: 'Toyota', model: '8FBE20', serial_number: 'TY-8831', location: 'Almacén Central', status: 'ACTIVE', criticality: 'MEDIUM', created_at: '', acquisition_date: '2024-02-10' },
  { id: 5, company_id: 1, category_id: 1, code: 'PMP-002', name: 'Bomba de Alta Presión P-2', brand: 'Grundfos', model: 'CRN 32-4', serial_number: 'GF-3200', location: 'Sala de Calderas', status: 'DECOMMISSIONED', criticality: 'LOW', created_at: '', acquisition_date: '2020-03-15' },
] as Equipment[];

export const SAMPLE_CATEGORIES: Category[] = [
  { id: 1, company_id: 1, code: 'CNC', name: 'Máquinas CNC' },
  { id: 2, company_id: 1, code: 'CNV', name: 'Transportadores' },
  { id: 3, company_id: 1, code: 'HVAC', name: 'Climatización y Frío' },
  { id: 4, company_id: 1, code: 'VEH', name: 'Vehículos de Planta' },
] as Category[];

export const SAMPLE_SPEC = (equipmentId: number): EquipmentSpec =>
  ({
    id: 1,
    equipment_id: equipmentId,
    manufacturer: 'Fabricante Industrial',
    power: '15 kW (20 HP)',
    voltage: '220V / 440V Trifásico',
    current: '45 A',
    capacity: '500 kg/h',
    weight: '1,250 kg',
    manual_url: 'https://docs.example.com/manuals/sample.pdf',
    notes: 'Requiere lubricación ISO VG 68 cada 500 horas.',
  }) as EquipmentSpec;

const role = (id: number, code: string, name: string) => ({ id, company_id: 1, code, name, system: true, active: true });

export const SAMPLE_USERS: User[] = [
  { id: 1, first_name: 'Carlos', last_name: 'Gómez', email: 'owner@test.local', is_owner: true, active: true, company_id: 1, created_at: '', last_login: null, roles: [role(1, 'OWNER', 'Propietario')] },
  { id: 2, first_name: 'Roberto', last_name: 'Sánchez', email: 'jefe.taller@test.local', is_owner: false, active: true, company_id: 1, created_at: '', last_login: null, roles: [role(3, 'WORKSHOP_MANAGER', 'Jefe de Taller / Mantenimiento')] },
  { id: 3, first_name: 'Diana', last_name: 'Restrepo', email: 'supervisor@test.local', is_owner: false, active: true, company_id: 1, created_at: '', last_login: null, roles: [role(4, 'SUPERVISOR', 'Supervisor de Planta')] },
  { id: 4, first_name: 'Mateo', last_name: 'Hernández', email: 'tecnico1@test.local', is_owner: false, active: true, company_id: 1, created_at: '', last_login: null, roles: [role(5, 'FIELD_TECHNICIAN', 'Técnico de Mantenimiento')] },
  { id: 5, first_name: 'Juan', last_name: 'Pérez', email: 'operario1@test.local', is_owner: false, active: true, company_id: 1, created_at: '', last_login: null, roles: [role(6, 'OPERATOR', 'Operario de Maquinaria')] },
] as User[];

export const SAMPLE_WORK_ORDERS: WorkOrder[] = [
  { id: 1, company_id: 1, equipment_id: 1, maintenance_type_id: 1, technician_id: 4, priority: 'HIGH', status: 'IN_PROGRESS', description: 'Reemplazo preventivo de filtros y verificación de ejes', notes: 'Revisión periódica requerida', created_at: '', scheduled_date: '2026-08-20' },
  { id: 2, company_id: 1, equipment_id: 2, maintenance_type_id: 2, technician_id: 4, priority: 'CRITICAL', status: 'ASSIGNED', description: 'Sobrecalentamiento excesivo de motor y vibración', notes: 'Posible daño en devanados', created_at: '', scheduled_date: '2026-08-18' },
  { id: 3, company_id: 1, equipment_id: 3, maintenance_type_id: 1, priority: 'HIGH', status: 'OPEN', description: 'Fuga de refrigerante detectada en torre', notes: 'Verificar sellos mecánicos', created_at: '', scheduled_date: '2026-08-19' },
] as WorkOrder[];

export const SAMPLE_MAINTENANCE_TYPES: MaintenanceType[] = [
  { id: 1, code: 'PREV', name: 'Mantenimiento Preventivo' },
  { id: 2, code: 'CORR', name: 'Mantenimiento Correctivo' },
  { id: 3, code: 'PRED', name: 'Mantenimiento Predictivo' },
] as MaintenanceType[];

export const SAMPLE_ACTIVITIES = (orderId: number): WorkOrderActivity[] =>
  [
    { id: 1, order_id: orderId, description: 'Inspeccionar conexiones eléctricas y térmicas', completed: true, date: '2026-08-20' },
    { id: 2, order_id: orderId, description: 'Limpiar filtros de admisión y sustituir junta tórica', completed: false, date: null },
  ] as WorkOrderActivity[];

export const SAMPLE_EVIDENCES = (orderId: number): WorkOrderEvidence[] =>
  [
    { id: 1, order_id: orderId, user_id: 1, stage: 'BEFORE', description: 'Estado inicial del rotor', uploaded_at: '2026-08-20', url: '/evidences/1/file' },
  ] as WorkOrderEvidence[];

export const SAMPLE_INCIDENTS: Incident[] = [
  {
    id: 4,
    company_id: 1,
    equipment_id: 1,
    reporter_id: 2,
    urgency: 'HIGH',
    status: 'OPEN',
    description: 'Sobrecalentamiento excesivo del motor con disparo térmico',
    photo: 'data:image/png;base64,iVBORw0KGgo=',
    reported_at: '2026-08-16T19:30:00',
  },
] as Incident[];

let nextId = 1000;
const echo = <T extends object>(payload: T) => ({ id: nextId++, company_id: 1, created_at: new Date().toISOString(), ...payload });

/** Mock every read endpoint with sample data and make mutations echo their payload. */
export function mockSampleApi(): void {
  vi.spyOn(equipmentApi, 'getAll').mockResolvedValue(SAMPLE_EQUIPMENT);
  vi.spyOn(equipmentApi, 'getSpec').mockImplementation(async (id: number) => SAMPLE_SPEC(id));
  vi.spyOn(equipmentApi, 'create').mockImplementation(async (p) => echo(p) as unknown as Equipment);
  vi.spyOn(equipmentApi, 'update').mockImplementation(async (id, p) => ({ ...SAMPLE_EQUIPMENT.find((e) => e.id === id), ...p, id }) as Equipment);
  vi.spyOn(equipmentApi, 'upsertSpec').mockImplementation(async (id, p) => ({ ...SAMPLE_SPEC(id), ...p }) as EquipmentSpec);
  vi.spyOn(categoriesApi, 'getAll').mockResolvedValue(SAMPLE_CATEGORIES);
  vi.spyOn(categoriesApi, 'create').mockImplementation(async (p) => echo(p) as unknown as Category);

  vi.spyOn(workOrdersApi, 'getAll').mockResolvedValue(SAMPLE_WORK_ORDERS);
  vi.spyOn(workOrdersApi, 'create').mockImplementation(async (p) => echo(p) as unknown as WorkOrder);
  vi.spyOn(workOrdersApi, 'update').mockImplementation(async (id, p) => ({ ...SAMPLE_WORK_ORDERS.find((w) => w.id === id), ...p, id }) as WorkOrder);
  vi.spyOn(workOrdersApi, 'getActivities').mockImplementation(async (id: number) => SAMPLE_ACTIVITIES(id));
  vi.spyOn(workOrdersApi, 'getEvidences').mockImplementation(async (id: number) => SAMPLE_EVIDENCES(id));
  vi.spyOn(workOrdersApi, 'getSignatures').mockResolvedValue([]);
  vi.spyOn(workOrdersApi, 'addActivity').mockImplementation(async (id, p) => ({ id: nextId++, order_id: id, completed: false, date: null, ...(p as object) }) as WorkOrderActivity);
  vi.spyOn(workOrdersApi, 'updateActivity').mockImplementation(async (_o, a, p) => ({ id: a, ...(p as object) }) as unknown as WorkOrderActivity);
  vi.spyOn(workOrdersApi, 'uploadEvidences').mockImplementation(async (id, stage, files) =>
    files.map(() => {
      const evId = nextId++;
      return { id: evId, order_id: id, user_id: 1, stage, uploaded_at: '', url: `/evidences/${evId}/file` } as WorkOrderEvidence;
    }),
  );
  vi.spyOn(workOrdersApi, 'getEvidenceBlob').mockResolvedValue(new Blob(['x'], { type: 'image/webp' }));

  vi.spyOn(usersApi, 'getAll').mockResolvedValue(SAMPLE_USERS);
  vi.spyOn(usersApi, 'getTechniciansWorkload').mockResolvedValue([]);
  vi.spyOn(maintenanceApi, 'getTypes').mockResolvedValue(SAMPLE_MAINTENANCE_TYPES);
  vi.spyOn(maintenanceApi, 'getPlans').mockResolvedValue([]);
  vi.spyOn(maintenanceApi, 'getCalendar').mockResolvedValue([]);
  vi.spyOn(incidentsApi, 'getAll').mockResolvedValue(SAMPLE_INCIDENTS);
  vi.spyOn(incidentsApi, 'create').mockImplementation(async (p) => echo(p) as unknown as Incident);
  vi.spyOn(incidentsApi, 'update').mockImplementation(async (id, p) => ({ ...SAMPLE_INCIDENTS.find((i) => i.id === id), ...p, id }) as Incident);
  vi.spyOn(incidentsApi, 'convert').mockImplementation(async (id) => {
    const orderId = nextId++;
    return {
      incident: { ...SAMPLE_INCIDENTS.find((i) => i.id === id), id, status: 'CLOSED', work_order_id: orderId } as Incident,
      work_order: { ...SAMPLE_WORK_ORDERS[0], id: orderId } as WorkOrder,
    };
  });
  vi.spyOn(alertsApi, 'getAll').mockResolvedValue([]);
  vi.spyOn(auditApi, 'getPage').mockResolvedValue(pageOf([]));
  vi.spyOn(notificationsApi, 'getAll').mockResolvedValue([]);
  vi.spyOn(reportsApi, 'getAll').mockResolvedValue([]);
  vi.spyOn(reportsApi, 'getDashboardMetrics').mockResolvedValue({
    total_equipment: SAMPLE_EQUIPMENT.length,
    active_equipment: 2,
    open_work_orders: 1,
    in_progress_work_orders: 1,
    completed_work_orders: 0,
    open_incidents: 1,
    overdue_maintenances: 0,
  } as never);
  vi.spyOn(rolesApi, 'getAll').mockResolvedValue([]);
  vi.spyOn(permissionsApi, 'getAll').mockResolvedValue([]);
  vi.spyOn(permissionsApi, 'getModules').mockResolvedValue([]);
}
