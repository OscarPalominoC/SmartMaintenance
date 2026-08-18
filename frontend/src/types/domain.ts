export type EquipmentStatus = 'ACTIVE' | 'MAINTENANCE' | 'OUT_OF_SERVICE' | 'DECOMMISSIONED';
export type Criticality = 'LOW' | 'MEDIUM' | 'HIGH';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type WorkOrderStatus = 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type CalendarStatus = 'PENDING' | 'OVERDUE' | 'COMPLETED';
export type IncidentStatus = 'OPEN' | 'IN_PROGRESS' | 'CLOSED';
export type Urgency = 'LOW' | 'MEDIUM' | 'HIGH';
export type SignatureType = 'TECHNICIAN' | 'SUPERVISOR' | 'CLIENT';
export type AuditAction = 'INSERT' | 'UPDATE' | 'DELETE' | 'LOGIN' | 'LOGOUT';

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
  read: boolean;
  write: boolean;
  delete: boolean;
  approve: boolean;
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
}

export interface WorkOrder {
  id: number;
  company_id: number;
  equipment_id: number;
  maintenance_type_id?: number;
  technician_id?: number;
  requester_id?: number;
  priority: Priority;
  status: WorkOrderStatus;
  description?: string;
  notes?: string | null;
  created_at: string;
  scheduled_date?: string | null;
  start_date?: string | null;
  completion_date?: string | null;
}

export interface WorkOrderActivity {
  id: number;
  order_id: number;
  description: string;
  completed: boolean;
  date?: string | null;
}

export interface WorkOrderEvidence {
  id: number;
  order_id: number;
  user_id: number;
  file_path: string;
  description?: string;
  uploaded_at: string;
}

export interface WorkOrderSignature {
  id: number;
  order_id: number;
  user_id: number;
  type: SignatureType;
  signature: string;
  signed_at: string;
}

export interface Incident {
  id: number;
  company_id: number;
  equipment_id: number;
  reporter_id: number;
  urgency: Urgency;
  status: IncidentStatus;
  description?: string;
  photo?: string;
  reported_at: string;
}

export interface EquipmentHistory {
  equipment: Equipment;
  spec?: EquipmentSpec;
  work_orders: WorkOrder[];
  incidents: Incident[];
}

export interface ReportItem {
  id: number;
  company_id: number;
  user_id: number;
  type: string;
  start_date?: string;
  end_date?: string;
  file_path: string;
  generated_at: string;
}

export interface DashboardMetrics {
  total_equipment: number;
  active_equipment: number;
  open_work_orders: number;
  in_progress_work_orders: number;
  completed_work_orders: number;
  open_incidents: number;
  overdue_maintenances: number;
}

export interface AuditLog {
  id: number;
  user_id: number;
  table_name: string;
  record_id: number;
  action: AuditAction;
  ip: string;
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
