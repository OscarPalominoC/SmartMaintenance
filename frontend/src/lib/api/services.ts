import { apiClient } from './client';
import {
  Equipment,
  EquipmentSpec,
  EquipmentHistory,
  Category,
  MaintenanceType,
  MaintenancePlan,
  CalendarEvent,
  WorkOrder,
  WorkOrderActivity,
  WorkOrderEvidence,
  WorkOrderSignature,
  Incident,
  User,
  Role,
  Permission,
  PermissionModule,
  Company,
  DashboardMetrics,
  AlertNotification,
  ReportItem,
  AuditLog,
  AuthTokens
} from '../../types/domain';

// --- AUTH API ---
export const authApi = {
  login: (data: { email: string; password: string }) =>
    apiClient<AuthTokens>('/auth/login', { method: 'POST', body: JSON.stringify(data) }),

  register: (data: {
    company: { name: string; nit?: string; address?: string; phone?: string; email?: string };
    first_name: string;
    last_name?: string;
    email: string;
    password: string;
  }) => apiClient<AuthTokens>('/auth/register', { method: 'POST', body: JSON.stringify(data) }),

  refresh: (refreshToken: string) =>
    apiClient<AuthTokens>('/auth/refresh', { method: 'POST', body: JSON.stringify({ refresh_token: refreshToken }) }),

  logout: () => apiClient<{ message: string }>('/auth/logout', { method: 'POST' }),

  getMe: () => apiClient<User>('/auth/me'),
};

// --- COMPANY API ---
export const companyApi = {
  getMe: () => apiClient<Company>('/companies/me'),
  updateMe: (data: Partial<Company>) =>
    apiClient<Company>('/companies/me', { method: 'PATCH', body: JSON.stringify(data) }),
};

// --- USERS & ROLES API ---
export const usersApi = {
  getAll: () => apiClient<User[]>('/users'),
  getById: (id: number) => apiClient<User>(`/users/${id}`),
  create: (data: { first_name: string; last_name?: string; email: string; password: string; phone?: string }) =>
    apiClient<User>('/users', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: number, data: Partial<User>) =>
    apiClient<User>(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: (id: number) => apiClient<void>(`/users/${id}`, { method: 'DELETE' }),
  changePassword: (data: { current_password: string; new_password: string }) =>
    apiClient<{ message: string }>('/users/me/password', { method: 'POST', body: JSON.stringify(data) }),
};

export const rolesApi = {
  getAll: () => apiClient<Role[]>('/roles'),
  getById: (id: number) => apiClient<Role>(`/roles/${id}`),
  create: (data: { code: string; name: string; description?: string }) =>
    apiClient<Role>('/roles', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: number, data: Partial<Role>) =>
    apiClient<Role>(`/roles/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: (id: number) => apiClient<void>(`/roles/${id}`, { method: 'DELETE' }),
  getPermissions: (roleId: number) => apiClient<Permission[]>(`/roles/${roleId}/permissions`),
  assignPermissions: (roleId: number, permissionIds: number[]) =>
    apiClient<Permission[]>(`/roles/${roleId}/permissions`, {
      method: 'POST',
      body: JSON.stringify({ permission_ids: permissionIds }),
    }),
};

export const permissionsApi = {
  getModules: () => apiClient<PermissionModule[]>('/permissions/modules'),
  getAll: () => apiClient<Permission[]>('/permissions'),
};

// --- CATEGORIES API ---
export const categoriesApi = {
  getAll: () => apiClient<Category[]>('/categories'),
  getById: (id: number) => apiClient<Category>(`/categories/${id}`),
  create: (data: { code: string; name: string; description?: string }) =>
    apiClient<Category>('/categories', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: number, data: Partial<Category>) =>
    apiClient<Category>(`/categories/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: (id: number) => apiClient<void>(`/categories/${id}`, { method: 'DELETE' }),
};

// --- EQUIPMENT API ---
export const equipmentApi = {
  getAll: () => apiClient<Equipment[]>('/equipment'),
  getById: (id: number) => apiClient<Equipment>(`/equipment/${id}`),
  create: (data: Omit<Equipment, 'id' | 'company_id' | 'created_at'>) =>
    apiClient<Equipment>('/equipment', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: number, data: Partial<Equipment>) =>
    apiClient<Equipment>(`/equipment/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: (id: number) => apiClient<void>(`/equipment/${id}`, { method: 'DELETE' }),

  getSpec: (id: number) => apiClient<EquipmentSpec>(`/equipment/${id}/spec`),
  upsertSpec: (id: number, data: Omit<EquipmentSpec, 'id' | 'equipment_id'>) =>
    apiClient<EquipmentSpec>(`/equipment/${id}/spec`, { method: 'PUT', body: JSON.stringify(data) }),

  getHistory: (id: number) => apiClient<EquipmentHistory>(`/equipment/${id}/history`),
};

// --- MAINTENANCE & CALENDAR API ---
export const maintenanceApi = {
  getTypes: () => apiClient<MaintenanceType[]>('/maintenance/types'),
  createType: (data: { code: string; name: string }) =>
    apiClient<MaintenanceType>('/maintenance/types', { method: 'POST', body: JSON.stringify(data) }),

  getPlans: () => apiClient<MaintenancePlan[]>('/maintenance/plans'),
  getPlanById: (id: number) => apiClient<MaintenancePlan>(`/maintenance/plans/${id}`),
  createPlan: (data: { equipment_id: number; maintenance_type_id: number; frequency_days: number; description?: string }) =>
    apiClient<MaintenancePlan>('/maintenance/plans', { method: 'POST', body: JSON.stringify(data) }),
  updatePlan: (id: number, data: Partial<MaintenancePlan>) =>
    apiClient<MaintenancePlan>(`/maintenance/plans/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),

  getCalendar: () => apiClient<CalendarEvent[]>('/maintenance/calendar'),
  createCalendarEvent: (data: { plan_id: number; scheduled_date: string }) =>
    apiClient<CalendarEvent>('/maintenance/calendar', { method: 'POST', body: JSON.stringify(data) }),
  updateCalendarStatus: (id: number, status: string) =>
    apiClient<CalendarEvent>(`/maintenance/calendar/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
};

// --- WORK ORDERS API ---
export const workOrdersApi = {
  getAll: () => apiClient<WorkOrder[]>('/work-orders'),
  getById: (id: number) => apiClient<WorkOrder>(`/work-orders/${id}`),
  create: (data: {
    equipment_id: number;
    maintenance_type_id?: number;
    technician_id?: number;
    priority?: string;
    description?: string;
    scheduled_date?: string;
  }) => apiClient<WorkOrder>('/work-orders', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: number, data: Partial<WorkOrder>) =>
    apiClient<WorkOrder>(`/work-orders/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),

  getActivities: (orderId: number) => apiClient<WorkOrderActivity[]>(`/work-orders/${orderId}/activities`),
  addActivity: (orderId: number, description: string) =>
    apiClient<WorkOrderActivity>(`/work-orders/${orderId}/activities`, {
      method: 'POST',
      body: JSON.stringify({ description }),
    }),
  updateActivity: (orderId: number, activityId: number, data: { completed?: boolean; description?: string }) =>
    apiClient<WorkOrderActivity>(`/work-orders/${orderId}/activities/${activityId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  getEvidences: (orderId: number) => apiClient<WorkOrderEvidence[]>(`/work-orders/${orderId}/evidences`),
  addEvidence: (orderId: number, data: { file_path: string; description?: string }) =>
    apiClient<WorkOrderEvidence>(`/work-orders/${orderId}/evidences`, { method: 'POST', body: JSON.stringify(data) }),
  deleteEvidence: (orderId: number, evidenceId: number) =>
    apiClient<void>(`/work-orders/${orderId}/evidences/${evidenceId}`, { method: 'DELETE' }),

  getSignatures: (orderId: number) => apiClient<WorkOrderSignature[]>(`/work-orders/${orderId}/signatures`),
  addSignature: (orderId: number, data: { type: string; signature: string }) =>
    apiClient<WorkOrderSignature>(`/work-orders/${orderId}/signatures`, { method: 'POST', body: JSON.stringify(data) }),
};

// --- INCIDENTS API ---
export const incidentsApi = {
  getAll: () => apiClient<Incident[]>('/incidents'),
  getById: (id: number) => apiClient<Incident>(`/incidents/${id}`),
  create: (data: { equipment_id: number; urgency?: string; description?: string; photo?: string }) =>
    apiClient<Incident>('/incidents', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: number, data: Partial<Incident>) =>
    apiClient<Incident>(`/incidents/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
};

// --- REPORTS & DASHBOARD API ---
export const reportsApi = {
  getDashboardMetrics: () => apiClient<DashboardMetrics>('/reports/dashboard'),
  getAll: () => apiClient<ReportItem[]>('/reports'),
  generate: (data: { type: string; start_date?: string; end_date?: string }) =>
    apiClient<ReportItem>('/reports', { method: 'POST', body: JSON.stringify(data) }),
};

// --- ALERTS API ---
export const alertsApi = {
  getAll: () => apiClient<AlertNotification[]>('/alerts'),
};

// --- AUDIT API ---
export const auditApi = {
  getAll: (limit: number = 100) => apiClient<AuditLog[]>(`/audit?limit=${limit}`),
};
