export type EquipmentStatus = 'ACTIVE' | 'MAINTENANCE' | 'OUT_OF_SERVICE' | 'DECOMMISSIONED';
export type Criticality = 'LOW' | 'MEDIUM' | 'HIGH';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type WorkOrderStatus = 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'IN_REVIEW' | 'COMPLETED' | 'CANCELLED';
/** SKIPPED: decided not to do it, with a reason; neither done nor overdue (C-45). */
export type CalendarStatus = 'PENDING' | 'OVERDUE' | 'COMPLETED' | 'SKIPPED';
export type IncidentStatus = 'OPEN' | 'IN_PROGRESS' | 'CLOSED';
export type Urgency = 'LOW' | 'MEDIUM' | 'HIGH';
/** EXCEPTION: exceptional closure by the owner or an ADMIN, without selfie (C-32). */
export type SignatureType = 'TECHNICIAN' | 'SUPERVISOR' | 'CLIENT' | 'EXCEPTION';
/** LIVE: in-app camera; FALLBACK: the device picker, which may offer the gallery (C-40). */
export type EvidenceSource = 'LIVE' | 'FALLBACK';
export type AuditAction =
  | 'INSERT'
  | 'UPDATE'
  | 'DELETE'
  | 'LOGIN'
  | 'LOGOUT'
  | 'DOWNLOAD'
  | 'PERMISSION_CHANGE'
  | 'DEACTIVATE'
  | 'REACTIVATE'
  | 'STATUS_CHANGE';

export interface Company {
  id: number;
  name: string;
  nit?: string;
  address?: string;
  phone?: string;
  email?: string;
  logo?: string;
  owner_id?: number;
  active: boolean;
  created_at: string;
}

export interface User {
  id: number;
  company_id: number;
  first_name: string;
  last_name?: string;
  email: string;
  phone?: string;
  is_owner: boolean;
  active: boolean;
  last_login: string | null;
  created_at: string;
  /** Daily alert email on/off (C-14); true when absent. */
  email_alerts?: boolean;
  /** Language of the emails the user receives. */
  language?: 'es' | 'en';
  role_id?: number;
  role_ids?: number[];
  roles?: Role[];
  permissions?: Record<string, { read: boolean; write: boolean; delete: boolean; approve: boolean }>;
}

export interface UserPreferencesPayload {
  email_alerts?: boolean;
  language?: 'es' | 'en';
}

export interface Role {
  id: number;
  company_id: number;
  code: string;
  name: string;
  description?: string;
  system: boolean;
  active: boolean;
}

export interface PermissionModule {
  id: number;
  code: string;
  name: string;
}

export interface Permission {
  id: number;
  module_id: number;
  code: string;
  read?: boolean;
  write?: boolean;
  delete?: boolean;
  approve?: boolean;
  name?: string;
}

export interface Category {
  id: number;
  company_id: number;
  code: string;
  name: string;
  description?: string;
}

export interface Equipment {
  id: number;
  company_id: number;
  category_id?: number;
  code: string;
  name: string;
  brand?: string;
  model?: string;
  serial_number?: string;
  location?: string;
  acquisition_date?: string;
  status: EquipmentStatus;
  criticality: Criticality;
  created_at: string;
}

export interface EquipmentSpec {
  id: number;
  equipment_id: number;
  manufacturer?: string;
  power?: string;
  voltage?: string;
  current?: string;
  capacity?: string;
  weight?: string;
  manual_url?: string;
  notes?: string;
}

export interface MaintenanceType {
  id: number;
  code: string;
  name: string;
  /** null: a global type available to every company; otherwise the owning company. */
  company_id?: number | null;
}

export interface MaintenancePlan {
  id: number;
  equipment_id: number;
  maintenance_type_id: number;
  frequency_days: number;
  description?: string;
  active: boolean;
}

export interface CalendarEvent {
  id: number;
  plan_id: number;
  scheduled_date: string;
  status: CalendarStatus;
  skip_reason?: string | null;
}

/** PATCH /maintenance/calendar/{id}: COMPLETED is refused, it comes from the approval (C-44). */
export interface CalendarUpdatePayload {
  status?: Exclude<CalendarStatus, 'COMPLETED'>;
  scheduled_date?: string;
  /** Required with SKIPPED, 10 to 500 characters. */
  reason?: string;
}

export interface WorkOrder {
  id: number;
  company_id: number;
  equipment_id: number;
  maintenance_type_id?: number | null;
  technician_id?: number | null;
  requester_id?: number | null;
  priority: Priority;
  status: WorkOrderStatus;
  description?: string;
  notes?: string | null;
  estimated_hours?: number | null;
  created_at: string;
  scheduled_date?: string | null;
  start_date?: string | null;
  completion_date?: string | null;
  /** Reviewer who approved the closure (C-27). */
  closed_by?: number | null;
  /** Closed by the owner/admin without a selfie (no camera). */
  exceptional_close?: boolean;
  /** Preventive calendar occurrence this order executes (C-28). */
  calendar_id?: number | null;
}

/** Approval response: the next preventive occurrence it scheduled, if any (C-28). */
export interface WorkOrderApproval extends WorkOrder {
  next_maintenance: CalendarEvent | null;
}

/** A closure decision kept in the work order history (C-27). */
export interface WorkOrderReview {
  id: number;
  order_id: number;
  reviewer_id: number;
  decision: 'APPROVED' | 'REJECTED';
  reason?: string | null;
  created_at: string;
}

export interface WorkOrderActivity {
  id: number;
  order_id: number;
  description: string;
  completed: boolean;
  date?: string | null;
}

/** Moment a photo documents (C-15): start or end of the work. */
export type EvidenceStage = 'BEFORE' | 'AFTER';

export interface WorkOrderEvidence {
  id: number;
  order_id: number;
  user_id: number;
  stage: EvidenceStage;
  description?: string | null;
  mime?: string | null;
  size_bytes?: number | null;
  width?: number | null;
  height?: number | null;
  source?: EvidenceSource | null;
  /** Minutes between the photo's EXIF date and the upload; null without EXIF (C-40). */
  exif_age_minutes?: number | null;
  uploaded_at: string;
  /** API path (relative to /api/v1) that serves the photo to an authenticated user. */
  url: string;
}

export interface WorkOrderSignature {
  id: number;
  order_id: number;
  user_id: number;
  type: SignatureType;
  signature: string;
  signed_at: string;
  /** The approval signature carries a selfie, served apart to allowed roles (C-27). */
  has_selfie?: boolean;
  /** CLIENT signatures: who signed on the technician's device (C-30). */
  signer_name?: string | null;
  signer_document?: string | null;
}

export interface Incident {
  id: number;
  company_id: number;
  equipment_id: number;
  reporter_id: number;
  urgency: Urgency;
  status: IncidentStatus;
  description?: string;
  reported_at: string;
  /** Work order the incident became (C-29); set once, when it is converted. */
  work_order_id?: number | null;
}

/** POST /incidents/{id}/convert (C-29): the closed incident and its new work order. */
export interface IncidentConversion {
  incident: Incident;
  work_order: WorkOrder;
}

export interface IncidentConvertPayload {
  technician_id?: number | null;
  maintenance_type_id?: number | null;
}

/** One entry of an equipment timeline (C-12). */
export interface EquipmentHistoryEvent {
  kind: 'WORK_ORDER' | 'INCIDENT';
  id: number;
  occurred_at: string;
  status: string;
  description?: string | null;
  /** Work order priority or incident urgency. */
  priority?: string | null;
  activities_total: number;
  activities_completed: number;
  evidence_count: number;
}

export interface EquipmentHistoryFilters {
  date_from?: string;
  date_to?: string;
  type?: EquipmentHistoryEvent['kind'];
}

export interface EquipmentHistory {
  equipment: Equipment;
  spec?: EquipmentSpec;
  work_orders: WorkOrder[];
  incidents: Incident[];
  /** Work orders and incidents merged, newest first. */
  timeline: EquipmentHistoryEvent[];
}

export interface ReportGenerateRequest {
  type: string;
  format?: 'PDF' | 'XLSX' | 'CSV' | string;
  equipment_ids?: number[];
  start_date?: string;
  end_date?: string;
  sections?: string[];
  include_charts?: boolean;
}

export interface EquipmentReportSummary {
  id: number;
  code: string;
  name: string;
  brand?: string | null;
  model?: string | null;
  location?: string | null;
  status: string;
  criticality: string;
  last_maintenance_date?: string | null;
  next_maintenance_date?: string | null;
  work_orders_count: number;
  incidents_count: number;
}

export interface ReportSummaryMetrics {
  total_equipment: number;
  active_equipment: number;
  maintenance_equipment: number;
  out_of_service_equipment: number;
  total_work_orders: number;
  completed_work_orders: number;
  in_progress_work_orders: number;
  open_work_orders: number;
  overdue_work_orders: number;
  preventive_count: number;
  corrective_count: number;
  total_incidents: number;
  preventive_compliance_rate: number;
  /** Null when the selection has no repairs (C-25). */
  mttr_hours: number | null;
}

export interface ReportPreviewData {
  company: {
    id: number;
    name: string;
    nit: string;
    address?: string;
    phone?: string;
    email?: string;
  };
  period: {
    start_date: string;
    end_date: string;
  };
  generated_by: string;
  selected_equipment_count: number;
  equipment_summary: EquipmentReportSummary[];
  summary_metrics: ReportSummaryMetrics;
  trend_charts: {
    by_type?: Array<{ label: string; value: number }>;
    by_status?: Array<{ label: string; value: number }>;
    incidents_by_equipment?: Array<{ label: string; value: number }>;
    interventions_by_equipment?: Array<{ label: string; value: number }>;
    compliance?: {
      compliance_rate: number;
      completed: number;
      in_progress: number;
      overdue: number;
    };
  };
}

export interface ReportItem {
  id: number;
  company_id: number;
  user_id: number;
  type: string;
  format?: string;
  start_date?: string;
  end_date?: string;
  file_path: string;
  generated_at: string;
}

/** Tenant KPIs aggregated in SQL (C-25). Reliability KPIs are null without data. */
export interface DashboardMetrics {
  total_equipment: number;
  active_equipment: number;
  operational_equipment?: number;
  out_of_service_equipment?: number;
  in_maintenance_equipment?: number;
  open_work_orders: number;
  in_progress_work_orders: number;
  completed_work_orders: number;
  open_incidents: number;
  overdue_maintenances: number;
  upcoming_maintenances?: number;
  /** Days covered by compliance, MTTR, MTBF and availability. */
  reliability_window_days?: number;
  /** Completed / due preventive occurrences, 0..100. */
  preventive_compliance_rate?: number | null;
  mttr_hours?: number | null;
  mttr_p50_hours?: number | null;
  mttr_p90_hours?: number | null;
  mtbf_hours?: number | null;
  /** MTBF / (MTBF + MTTR), a 0..1 fraction. */
  availability?: number | null;
  repairs_count?: number;
  failures_count?: number;
  top_failing_equipment?: Array<{
    equipment_id: number;
    code: string;
    name: string;
    incidents_count: number;
  }>;
  monthly_trends?: Array<{
    /** YYYY-MM (UTC); formatted with formatMonth. */
    month: string;
    name: string;
    Completed: number;
    Scheduled: number;
  }>;
}

export interface NotificationItem {
  id: number;
  company_id: number;
  user_id: number;
  title: string;
  message: string;
  type: string;
  read: boolean;
  created_at: string;
}

export interface TechnicianWorkload {
  user_id: number;
  name: string;
  email: string;
  active_orders: number;
  is_available: boolean;
}

export interface GlobalSearchItem {
  id: number;
  title: string;
  /** Deprecated: server text in one language; compose from the fields below (C-46). */
  subtitle?: string | null;
  type: 'EQUIPMENT' | 'WORK_ORDER' | 'INCIDENT' | 'USER';
  url: string;
  status?: string | null;
  priority?: string | null;
  urgency?: string | null;
  location?: string | null;
}

export interface GlobalSearchResult {
  equipments: GlobalSearchItem[];
  work_orders: GlobalSearchItem[];
  incidents: GlobalSearchItem[];
  users: GlobalSearchItem[];
}

export interface AuditLog {
  id: number;
  user_id: number | null;
  table_name: string | null;
  record_id: number | null;
  action: AuditAction | null;
  ip: string | null;
  /** Context of the action, e.g. "OPEN -> ASSIGNED" (C-08). */
  details?: string | null;
  /** X-Request-ID of the request that produced the entry (C-10). */
  request_id?: string | null;
  created_at: string;
}

export interface AlertNotification {
  id: number;
  title: string;
  message: string;
  type: 'UPCOMING' | 'OVERDUE' | 'CRITICAL' | 'INFO';
  scheduled_date: string;
  equipment_code: string;
  equipment_name: string;
}

export interface AuthTokens {
  access_token: string;
  refresh_token: string;
  token_type: string;
}

/** POST /users/me/password: other sessions end; this device gets a fresh pair (C-04). */
export interface PasswordChangeResult {
  message: string;
  access_token: string;
  refresh_token: string;
  token_type: string;
}

// --- Request payloads (C-09) ---
// Mirror of the backend *Create/*Update DTOs in schemas.py. The API rejects any
// field that is not listed here (extra="forbid" -> 422), so keep both in sync.

/** Public demo logins (GET /auth/demo-accounts); empty while the demo is disabled. */
export interface DemoAccount {
  email: string;
  role: string;
}

export interface DemoAccounts {
  password: string | null;
  accounts: DemoAccount[];
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface CompanyCreatePayload {
  name: string;
  nit?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface RegisterPayload {
  company: CompanyCreatePayload;
  first_name: string;
  last_name?: string | null;
  email: string;
  password: string;
}

export interface CompanyUpdatePayload {
  name?: string;
  nit?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  logo?: string | null;
  active?: boolean;
}

export interface UserCreatePayload {
  first_name: string;
  last_name?: string | null;
  email: string;
  password: string;
  phone?: string | null;
  role_id?: number | null;
  role_ids?: number[] | null;
}

/** Fields backed by NOT NULL columns are never null in *UpdatePayload types: omit them instead (422 otherwise). */
export interface UserUpdatePayload {
  first_name?: string;
  last_name?: string | null;
  phone?: string | null;
  /** Omit to leave unchanged; null is rejected. */
  active?: boolean;
  role_id?: number | null;
  role_ids?: number[] | null;
}

export interface PasswordChangePayload {
  current_password: string;
  new_password: string;
}

export interface RoleCreatePayload {
  code: string;
  name: string;
  description?: string | null;
  /** Granted in the same transaction as the role (C-23); omit for an empty role. */
  permission_ids?: number[];
}

export interface RoleUpdatePayload {
  name?: string;
  description?: string | null;
  active?: boolean;
}

export interface CategoryCreatePayload {
  code: string;
  name: string;
  description?: string | null;
}

export interface CategoryUpdatePayload {
  name?: string;
  description?: string | null;
}

export interface EquipmentCreatePayload {
  category_id?: number | null;
  code: string;
  name: string;
  brand?: string | null;
  model?: string | null;
  serial_number?: string | null;
  location?: string | null;
  acquisition_date?: string | null;
  status?: EquipmentStatus;
  criticality?: Criticality;
}

export type EquipmentUpdatePayload = Partial<Omit<EquipmentCreatePayload, 'code'>>;

export interface TechnicalSpecPayload {
  manufacturer?: string | null;
  power?: string | null;
  voltage?: string | null;
  current?: string | null;
  capacity?: string | null;
  weight?: string | null;
  manual_url?: string | null;
  notes?: string | null;
}

export interface MaintenanceTypeCreatePayload {
  code: string;
  name: string;
}

export interface MaintenancePlanCreatePayload {
  equipment_id: number;
  maintenance_type_id: number;
  frequency_days: number;
  description?: string | null;
}

export interface MaintenancePlanUpdatePayload {
  frequency_days?: number | null;
  description?: string | null;
  active?: boolean;
}

export interface CalendarEventCreatePayload {
  plan_id: number;
  scheduled_date: string;
}

export interface WorkOrderCreatePayload {
  equipment_id: number;
  maintenance_type_id?: number | null;
  technician_id?: number | null;
  priority?: Priority;
  description?: string | null;
  notes?: string | null;
  estimated_hours?: number | null;
  scheduled_date?: string | null;
  start_date?: string | null;
  completion_date?: string | null;
  /** Preventive occurrence it executes; approving the order schedules the next one (C-28). */
  calendar_id?: number | null;
}

export interface WorkOrderUpdatePayload {
  technician_id?: number | null;
  priority?: Priority;
  status?: WorkOrderStatus;
  description?: string | null;
  notes?: string | null;
  estimated_hours?: number | null;
  scheduled_date?: string | null;
  start_date?: string | null;
  completion_date?: string | null;
}

export interface ActivityUpdatePayload {
  description?: string;
  completed?: boolean;
}

export interface SignatureCreatePayload {
  /** SUPERVISOR and EXCEPTION signatures only come from the closure (C-27, C-32). */
  type: Exclude<SignatureType, 'SUPERVISOR' | 'EXCEPTION'>;
  /** A non-blank PNG data URI from the signature pad (C-31). */
  signature: string;
  /** Required for CLIENT, absent for TECHNICIAN (C-30). */
  signer_name?: string;
  signer_document?: string;
}

export interface IncidentCreatePayload {
  equipment_id: number;
  urgency?: Urgency;
  description?: string | null;
}

export interface IncidentUpdatePayload {
  urgency?: Urgency;
  status?: IncidentStatus;
  description?: string | null;
}

/** One invalid field of a 422 (never the submitted value). Mirrors `ValidationIssue`. */
export interface ValidationIssue {
  loc: (string | number)[];
  msg: string;
  type: string;
}

/**
 * RFC 7807 body of every API error (C-10; `ProblemDetail` in the OpenAPI contract, C-11).
 * `detail` is a readable text, or the field list of a 422 (also in `errors`).
 */
export interface ProblemDetail {
  type: string;
  title: string;
  status: number;
  detail?: string | ValidationIssue[] | null;
  instance?: string | null;
  request_id?: string | null;
  errors?: ValidationIssue[] | null;
}

// --- Pagination (C-24) ---

/** Position of a page in a listing (`meta` of the envelope). */
export interface PageMeta {
  page: number;
  size: number;
  total: number;
  pages: number;
}

/** Relative links between pages; `prev`/`next` are null at the ends. */
export interface PageLinks {
  self: string;
  first: string;
  last: string;
  prev: string | null;
  next: string | null;
}

/** Envelope of GET /equipment, /work-orders, /incidents, /audit and /reports: at most 100 items. */
export interface Paginated<T> {
  data: T[];
  meta: PageMeta;
  links: PageLinks;
}
