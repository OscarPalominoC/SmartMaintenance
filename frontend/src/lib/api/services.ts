import {
  apiClient,
  apiFetch,
  requestLogout,
  requestTokenRefresh,
  revokeOrphanPair,
  runSessionChange,
  sameSessionOwner,
  throwIfNotOk,
} from './client';
import { tokenStorage } from '../auth/tokenStorage';
import { reportDownloadFilename } from './downloadFilename';
import {
  ActivityUpdatePayload,
  CalendarStatus,
  CalendarUpdatePayload,
  CalendarEventCreatePayload,
  CategoryCreatePayload,
  CategoryUpdatePayload,
  CompanyUpdatePayload,
  EquipmentCreatePayload,
  EquipmentUpdatePayload,
  EvidenceSource,
  EvidenceStage,
  IncidentCreatePayload,
  IncidentUpdatePayload,
  LoginPayload,
  MaintenancePlanCreatePayload,
  MaintenancePlanUpdatePayload,
  MaintenanceTypeCreatePayload,
  PasswordChangePayload,
  RegisterPayload,
  RoleCreatePayload,
  RoleUpdatePayload,
  SignatureCreatePayload,
  TechnicalSpecPayload,
  UserCreatePayload,
  UserUpdatePayload,
  WorkOrderCreatePayload,
  WorkOrderUpdatePayload,
  PasswordChangeResult,
  Equipment,
  EquipmentSpec,
  EquipmentHistory,
  EquipmentHistoryFilters,
  Category,
  MaintenanceType,
  MaintenancePlan,
  CalendarEvent,
  WorkOrder,
  WorkOrderApproval,
  WorkOrderActivity,
  WorkOrderEvidence,
  WorkOrderReview,
  WorkOrderSignature,
  Incident,
  IncidentConversion,
  IncidentConvertPayload,
  User,
  Role,
  Permission,
  PermissionModule,
  Company,
  DashboardMetrics,
  AlertNotification,
  ReportItem,
  ReportGenerateRequest,
  ReportPreviewData,
  AuditLog,
  Paginated,
  AuthTokens,
  DemoAccounts,
  UserPreferencesPayload,
  GlobalSearchResult,
} from '../../types/domain';


// --- PAGINATION (C-24) ---
/** Largest page the API serves. */
export const MAX_PAGE_SIZE = 100;
/** getAll() stops here: at most MAX_PAGES x MAX_PAGE_SIZE items for a select or a dashboard. */
export const MAX_PAGES = 50;

function getPageOf<T>(endpoint: string, page = 1, size = 50): Promise<Paginated<T>> {
  return apiClient<Paginated<T>>(endpoint, { params: { 'page[number]': page, 'page[size]': size } });
}

/** Every page of a listing, in order, with the largest page size (bounded by MAX_PAGES). */
async function getAllPagesOf<T>(endpoint: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await getPageOf<T>(endpoint, page, MAX_PAGE_SIZE);
    items.push(...result.data);
    if (page >= result.meta.pages || result.data.length === 0) break;
  }
  return items;
}

// --- AUTH API ---
export const authApi = {
  login: (data: LoginPayload) =>
    apiClient<AuthTokens>('/auth/login', { method: 'POST', body: JSON.stringify(data) }),

  getDemoAccounts: () => apiClient<DemoAccounts>('/auth/demo-accounts'),

  register: (data: RegisterPayload) =>
    apiClient<AuthTokens>('/auth/register', { method: 'POST', body: JSON.stringify(data) }),

  refresh: (refreshToken: string) => requestTokenRefresh(refreshToken) as Promise<AuthTokens>,

  // Sends the refresh token so the server revokes it (C-04).
  logout: (refreshToken?: string | null) => requestLogout(refreshToken),
  /** Revoke an abandoned pair (fire and forget), e.g. a login whose session could not load. */
  revokePair: (refreshToken: string) => revokeOrphanPair(refreshToken),

  getMe: () => apiClient<User>('/auth/me'),
  /** Recovery link by email (C-13): the server answers the same for any address. */
  forgotPassword: (email: string) =>
    apiClient<{ message: string }>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),
  resetPassword: (token: string, newPassword: string) =>
    apiClient<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, new_password: newPassword }),
    }),
  /** The signed-in user's own preferences (C-14): alert emails and their language. */
  updatePreferences: (data: UserPreferencesPayload) =>
    apiClient<User>('/auth/me/preferences', { method: 'PATCH', body: JSON.stringify(data) }),
};

// --- COMPANY API ---
export const companyApi = {
  getMe: () => apiClient<Company>('/companies/me'),
  updateMe: (data: CompanyUpdatePayload) =>
    apiClient<Company>('/companies/me', { method: 'PATCH', body: JSON.stringify(data) }),
  getMyCompany: () => apiClient<Company>('/companies/me'),
  updateMyCompany: (data: CompanyUpdatePayload) =>
    apiClient<Company>('/companies/me', { method: 'PATCH', body: JSON.stringify(data) }),
};

export const companiesApi = companyApi;

// --- USERS & ROLES API ---
export const usersApi = {
  getAll: () => apiClient<User[]>('/users'),
  getById: (id: number) => apiClient<User>(`/users/${id}`),
  create: (data: UserCreatePayload) =>
    apiClient<User>('/users', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: number, data: UserUpdatePayload) =>
    apiClient<User>(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: (id: number) => apiClient<void>(`/users/${id}`, { method: 'DELETE' }),
  deactivate: (id: number) => apiClient<User>(`/users/${id}/deactivate`, { method: 'PATCH' }),
  // The server ends every other session and returns a fresh pair for this device (C-04).
  changePassword: (data: PasswordChangePayload) =>
    runSessionChange(async (startedWith) => {
      const result = await apiClient<PasswordChangeResult>('/users/me/password', {
        method: 'POST',
        body: JSON.stringify(data),
        partOfSessionChange: true,
      });
      const current = tokenStorage.getRefreshToken();
      // Logged out (or the session was otherwise replaced) meanwhile: never sign back in.
      // A renewal of the same session meanwhile is fine; a logout or another login is not.
      if (!current || !(current === startedWith || sameSessionOwner(current, startedWith))) {
        revokeOrphanPair(result.refresh_token);
        return result;
      }
      tokenStorage.setTokens(result.access_token, result.refresh_token);
      return result;
    }),
  getTechniciansWorkload: () => apiClient<Array<{ user_id: number; name: string; email: string; active_orders: number; is_available: boolean }>>('/users/technicians-workload'),
};

export const rolesApi = {
  getAll: () => apiClient<Role[]>('/roles'),
  getById: (id: number) => apiClient<Role>(`/roles/${id}`),
  create: (data: RoleCreatePayload) =>
    apiClient<Role>('/roles', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: number, data: RoleUpdatePayload) =>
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
  create: (data: CategoryCreatePayload) =>
    apiClient<Category>('/categories', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: number, data: CategoryUpdatePayload) =>
    apiClient<Category>(`/categories/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: (id: number) => apiClient<void>(`/categories/${id}`, { method: 'DELETE' }),
};

// --- EQUIPMENT API ---
export const equipmentApi = {
  /** One page (C-24). */
  getPage: (page = 1, size = 50) => getPageOf<Equipment>('/equipment', page, size),
  /** Every page joined (selects, dashboards), bounded by MAX_PAGES. */
  getAll: () => getAllPagesOf<Equipment>('/equipment'),
  getById: (id: number) => apiClient<Equipment>(`/equipment/${id}`),
  create: (data: EquipmentCreatePayload) =>
    apiClient<Equipment>('/equipment', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: number, data: EquipmentUpdatePayload) =>
    apiClient<Equipment>(`/equipment/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: (id: number) => apiClient<void>(`/equipment/${id}`, { method: 'DELETE' }),

  getSpec: (id: number) => apiClient<EquipmentSpec>(`/equipment/${id}/spec`),
  upsertSpec: (id: number, data: TechnicalSpecPayload) =>
    apiClient<EquipmentSpec>(`/equipment/${id}/spec`, { method: 'PUT', body: JSON.stringify(data) }),

  getHistory: (id: number, filters: EquipmentHistoryFilters = {}) => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    const query = params.toString();
    return apiClient<EquipmentHistory>(`/equipment/${id}/history${query ? `?${query}` : ''}`);
  },
};

// --- MAINTENANCE & CALENDAR API ---
export const maintenanceApi = {
  getTypes: () => apiClient<MaintenanceType[]>('/maintenance/types'),
  createType: (data: MaintenanceTypeCreatePayload) =>
    apiClient<MaintenanceType>('/maintenance/types', { method: 'POST', body: JSON.stringify(data) }),

  getPlans: () => apiClient<MaintenancePlan[]>('/maintenance/plans'),
  getPlanById: (id: number) => apiClient<MaintenancePlan>(`/maintenance/plans/${id}`),
  createPlan: (data: MaintenancePlanCreatePayload) =>
    apiClient<MaintenancePlan>('/maintenance/plans', { method: 'POST', body: JSON.stringify(data) }),
  updatePlan: (id: number, data: MaintenancePlanUpdatePayload) =>
    apiClient<MaintenancePlan>(`/maintenance/plans/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),

  getCalendar: () => apiClient<CalendarEvent[]>('/maintenance/calendar'),
  createCalendarEvent: (data: CalendarEventCreatePayload) =>
    apiClient<CalendarEvent>('/maintenance/calendar', { method: 'POST', body: JSON.stringify(data) }),
  updateCalendarStatus: (id: number, status: CalendarStatus) =>
    apiClient<CalendarEvent>(`/maintenance/calendar/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  /** Skip with a reason, or reschedule (C-45). COMPLETED only comes from the approval. */
  updateCalendar: (id: number, payload: CalendarUpdatePayload) =>
    apiClient<CalendarEvent>(`/maintenance/calendar/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
};

// --- WORK ORDERS API ---
export const workOrdersApi = {
  /** One page (C-24). */
  getPage: (page = 1, size = 50) => getPageOf<WorkOrder>('/work-orders', page, size),
  /** Every page joined (selects, dashboards), bounded by MAX_PAGES. */
  getAll: () => getAllPagesOf<WorkOrder>('/work-orders'),
  getById: (id: number) => apiClient<WorkOrder>(`/work-orders/${id}`),
  create: (data: WorkOrderCreatePayload) =>
    apiClient<WorkOrder>('/work-orders', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: number, data: WorkOrderUpdatePayload) =>
    apiClient<WorkOrder>(`/work-orders/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),

  getActivities: (orderId: number) => apiClient<WorkOrderActivity[]>(`/work-orders/${orderId}/activities`),
  addActivity: (orderId: number, data: { description: string } | string) =>
    apiClient<WorkOrderActivity>(`/work-orders/${orderId}/activities`, {
      method: 'POST',
      body: JSON.stringify(typeof data === 'string' ? { description: data } : data),
    }),
  updateActivity: (orderId: number, activityId: number, data: ActivityUpdatePayload) =>
    apiClient<WorkOrderActivity>(`/work-orders/${orderId}/activities/${activityId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  getEvidences: (orderId: number) => apiClient<WorkOrderEvidence[]>(`/work-orders/${orderId}/evidences`),
  /** Start/end photos as taken (C-15): one multipart request, all or nothing on the server. */
  uploadEvidences: (orderId: number, stage: EvidenceStage, files: Blob[], source?: EvidenceSource) => {
    const body = new FormData();
    body.append('stage', stage);
    if (source) body.append('source', source);
    files.forEach((file, index) => body.append('files', file, file instanceof File ? file.name : `photo-${index + 1}.jpg`));
    return apiClient<WorkOrderEvidence[]>(`/work-orders/${orderId}/evidences`, { method: 'POST', body });
  },
  /** The photo bytes, with the same authentication and renewal as any other call. */
  getEvidenceBlob: async (evidence: Pick<WorkOrderEvidence, 'url'>) => {
    const res = await apiFetch(evidence.url, { headers: { Accept: 'image/*' } });
    await throwIfNotOk(res);
    return res.blob();
  },
  deleteEvidence: (orderId: number, evidenceId: number) =>
    apiClient<void>(`/work-orders/${orderId}/evidences/${evidenceId}`, { method: 'DELETE' }),

  // --- Closure review (C-27) ---
  /** The assigned technician says the work is done: IN_PROGRESS -> IN_REVIEW. */
  /** The executor signs that the work is done; the order goes to review (IN_PROGRESS -> IN_REVIEW). */
  submit: (orderId: number, signature: string) =>
    apiClient<WorkOrder>(`/work-orders/${orderId}/submit`, { method: 'POST', body: JSON.stringify({ signature }) }),
  /** A reviewer closes the order with the pad signature (PNG) and a selfie taken now. */
  approve: (orderId: number, signature: Blob, selfie: Blob, notes?: string) => {
    const body = new FormData();
    body.append('signature', signature, 'signature.png');
    body.append('selfie', selfie, 'selfie.jpg');
    if (notes && notes.trim()) body.append('notes', notes.trim());
    // The reviewer accepted the selfie processing notice in the modal; the server audits it.
    body.append('consent', 'true');
    return apiClient<WorkOrderApproval>(`/work-orders/${orderId}/approve`, { method: 'POST', body });
  },
  reject: (orderId: number, reason: string) =>
    apiClient<WorkOrder>(`/work-orders/${orderId}/reject`, { method: 'POST', body: JSON.stringify({ reason }) }),
  /** Owner/admin closure without a camera: signature plus a justification. */
  approveException: (orderId: number, signature: Blob, justification: string) => {
    const body = new FormData();
    body.append('signature', signature, 'signature.png');
    body.append('justification', justification.trim());
    return apiClient<WorkOrderApproval>(`/work-orders/${orderId}/approve-exception`, { method: 'POST', body });
  },
  getReviews: (orderId: number) => apiClient<WorkOrderReview[]>(`/work-orders/${orderId}/reviews`),
  getSelfieBlob: async (signatureId: number) => {
    const res = await apiFetch(`/signatures/${signatureId}/selfie`, { headers: { Accept: 'image/*' } });
    await throwIfNotOk(res);
    return res.blob();
  },

  getSignatures: (orderId: number) => apiClient<WorkOrderSignature[]>(`/work-orders/${orderId}/signatures`),
  addSignature: (orderId: number, data: SignatureCreatePayload) =>
    apiClient<WorkOrderSignature>(`/work-orders/${orderId}/signatures`, { method: 'POST', body: JSON.stringify(data) }),
};

// --- INCIDENTS API ---
export const incidentsApi = {
  /** One page (C-24). */
  getPage: (page = 1, size = 50) => getPageOf<Incident>('/incidents', page, size),
  /** Every page joined (selects, dashboards), bounded by MAX_PAGES. */
  getAll: () => getAllPagesOf<Incident>('/incidents'),
  getById: (id: number) => apiClient<Incident>(`/incidents/${id}`),
  create: (data: IncidentCreatePayload) =>
    apiClient<Incident>('/incidents', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: number, data: IncidentUpdatePayload) =>
    apiClient<Incident>(`/incidents/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  /** C-29: creates the work order and closes the incident in one transaction. */
  convert: (id: number, data?: IncidentConvertPayload) =>
    apiClient<IncidentConversion>(`/incidents/${id}/convert`, {
      method: 'POST',
      ...(data ? { body: JSON.stringify(data) } : {}),
    }),
};

// --- REPORTS & DASHBOARD API ---
export const reportsApi = {
  getDashboardMetrics: () => apiClient<DashboardMetrics>('/reports/dashboard'),
  /** One page (C-24). */
  getPage: (page = 1, size = 50) => getPageOf<ReportItem>('/reports', page, size),
  /** Every page joined (selects, dashboards), bounded by MAX_PAGES. */
  getAll: () => getAllPagesOf<ReportItem>('/reports'),
  preview: (data: ReportGenerateRequest) =>
    apiClient<ReportPreviewData>('/reports/preview', { method: 'POST', body: JSON.stringify(data) }),
  generate: (data: ReportGenerateRequest) =>
    apiClient<ReportItem>('/reports', { method: 'POST', body: JSON.stringify(data) }),
  download: async (id: number) => {
    // Same authentication and session renewal as every other call (C-04).
    const res = await apiFetch(`/reports/${id}/download`, { headers: { Accept: '*/*' } });
    await throwIfNotOk(res);
    const blob = await res.blob();
    const localUrl = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = localUrl;
    // The server chooses the name; the parsing lives in a pure, tested helper (C-06).
    const filename = reportDownloadFilename(id, res.headers.get('content-disposition'), res.headers.get('content-type'));
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Some browsers read the blob after click() returns: revoke a moment later.
    setTimeout(() => window.URL.revokeObjectURL(localUrl), 1000);
  }
};

// --- ALERTS API ---
export const alertsApi = {
  getAll: () => apiClient<AlertNotification[]>('/alerts'),
};

// --- AUDIT API ---
export const auditApi = {
  /** One page of the audit log, newest first (C-24): it grows without bound, so never all of it. */
  getPage: (page = 1, size = 50) => getPageOf<AuditLog>('/audit', page, size),
};

// --- NOTIFICATIONS API ---
export const notificationsApi = {
  getAll: () => apiClient<Array<{ id: number; company_id: number; user_id: number; title: string; message: string; type: string; read: boolean; created_at: string }>>('/notifications'),
  markRead: (id: number) => apiClient<unknown>(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllRead: () => apiClient<void>('/notifications/mark-all-read', { method: 'POST' }),
};

// --- GLOBAL SEARCH API ---
export const searchApi = {
  search: (q: string) => apiClient<GlobalSearchResult>(`/search?q=${encodeURIComponent(q)}`),
};

