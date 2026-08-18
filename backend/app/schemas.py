"""Pydantic request and response schemas for SmartMaintenance."""

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.enums import (
    AuditAction,
    CalendarStatus,
    Criticality,
    EquipmentStatus,
    IncidentStatus,
    Priority,
    SignatureType,
    Urgency,
    WorkOrderStatus,
)


class ORMModel(BaseModel):
    """Base response model enabling ORM mode."""

    model_config = ConfigDict(from_attributes=True)


# --- Company Schemas ---


class CompanyCreate(BaseModel):
    """Payload for registering a new tenant company."""

    name: str = Field(min_length=2, max_length=150)
    nit: str | None = Field(default=None, max_length=30)
    address: str | None = None
    phone: str | None = Field(default=None, max_length=30)
    email: EmailStr | None = None


class CompanyUpdate(BaseModel):
    """Fields to update in a tenant company."""

    name: str | None = Field(default=None, min_length=2, max_length=150)
    nit: str | None = Field(default=None, max_length=30)
    address: str | None = None
    phone: str | None = Field(default=None, max_length=30)
    email: EmailStr | None = None
    logo: str | None = None
    active: bool | None = None


class CompanyRead(ORMModel):
    """Representation of a tenant company."""

    id: int
    name: str
    nit: str | None
    address: str | None
    phone: str | None
    email: EmailStr | None
    logo: str | None
    owner_id: int | None
    active: bool
    created_at: datetime


# --- Auth Schemas ---


class RegisterRequest(BaseModel):
    """Payload for full tenant registration with owner account."""

    company: CompanyCreate
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str | None = Field(default=None, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    """Payload for authenticating a user."""

    email: EmailStr
    password: str


class RefreshRequest(BaseModel):
    """Refresh token payload."""

    refresh_token: str


class TokenPair(BaseModel):
    """Tokens issued after successful login/registration."""

    access_token: str
    refresh_token: str
    token_type: str = "bearer"


# --- User Schemas ---


class UserCreate(BaseModel):
    """Payload to create a new user within a tenant."""

    first_name: str = Field(min_length=1, max_length=100)
    last_name: str | None = Field(default=None, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    phone: str | None = Field(default=None, max_length=30)


class UserUpdate(BaseModel):
    """Payload to modify existing user details."""

    first_name: str | None = Field(default=None, min_length=1, max_length=100)
    last_name: str | None = Field(default=None, max_length=100)
    phone: str | None = Field(default=None, max_length=30)
    active: bool | None = None


class PasswordChangeRequest(BaseModel):
    """Payload to change user password."""

    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class UserRead(ORMModel):
    """Response model for a user."""

    id: int
    company_id: int
    first_name: str
    last_name: str | None
    email: EmailStr
    phone: str | None
    is_owner: bool
    active: bool
    last_login: datetime | None
    created_at: datetime


# --- Module & Permission Schemas ---


class ModuleRead(ORMModel):
    """Module response model."""

    id: int
    code: str
    name: str


class PermissionRead(ORMModel):
    """Permission response model."""

    id: int
    module_id: int
    code: str
    read: bool
    write: bool
    delete: bool
    approve: bool


class RoleCreate(BaseModel):
    """Payload to create a custom role."""

    code: str = Field(pattern=r"^[A-Z0-9_]+$", max_length=50)
    name: str = Field(min_length=1, max_length=100)
    description: str | None = None


class RoleUpdate(BaseModel):
    """Payload to update custom role attributes."""

    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = None
    active: bool | None = None


class RoleRead(ORMModel):
    """Role representation."""

    id: int
    company_id: int
    code: str
    name: str
    description: str | None
    system: bool
    active: bool


class AssignPermissionsRequest(BaseModel):
    """Payload to assign a set of permission IDs to a role."""

    permission_ids: list[int]


# --- Category Schemas ---


class CategoryCreate(BaseModel):
    """Payload for equipment category creation."""

    code: str = Field(min_length=1, max_length=50)
    name: str = Field(min_length=1, max_length=100)
    description: str | None = None


class CategoryUpdate(BaseModel):
    """Payload to update an equipment category."""

    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = None


class CategoryRead(ORMModel):
    """Equipment category response representation."""

    id: int
    company_id: int
    code: str
    name: str
    description: str | None


# --- Equipment Schemas ---


class EquipmentCreate(BaseModel):
    """Payload for registering equipment."""

    category_id: int | None = None
    code: str = Field(min_length=1, max_length=50)
    name: str = Field(min_length=1, max_length=150)
    brand: str | None = None
    model: str | None = None
    serial_number: str | None = None
    location: str | None = None
    acquisition_date: date | None = None
    status: EquipmentStatus = EquipmentStatus.ACTIVE
    criticality: Criticality = Criticality.MEDIUM


class EquipmentUpdate(BaseModel):
    """Payload to update equipment fields."""

    category_id: int | None = None
    name: str | None = Field(default=None, min_length=1, max_length=150)
    brand: str | None = None
    model: str | None = None
    serial_number: str | None = None
    location: str | None = None
    acquisition_date: date | None = None
    status: EquipmentStatus | None = None
    criticality: Criticality | None = None


class EquipmentRead(ORMModel):
    """Equipment response representation."""

    id: int
    company_id: int
    category_id: int | None
    code: str
    name: str
    brand: str | None
    model: str | None
    serial_number: str | None
    location: str | None
    acquisition_date: date | None
    status: EquipmentStatus
    criticality: Criticality
    created_at: datetime


# --- Technical Specs Schemas ---


class TechnicalSpecCreate(BaseModel):
    """Payload for adding technical datasheet to an equipment asset."""

    manufacturer: str | None = Field(default=None, max_length=150)
    power: str | None = Field(default=None, max_length=50)
    voltage: str | None = Field(default=None, max_length=50)
    current: str | None = Field(default=None, max_length=50)
    capacity: str | None = Field(default=None, max_length=50)
    weight: str | None = Field(default=None, max_length=50)
    manual_url: str | None = None
    notes: str | None = None


class TechnicalSpecUpdate(BaseModel):
    """Payload for updating technical datasheet."""

    manufacturer: str | None = None
    power: str | None = None
    voltage: str | None = None
    current: str | None = None
    capacity: str | None = None
    weight: str | None = None
    manual_url: str | None = None
    notes: str | None = None


class TechnicalSpecRead(ORMModel):
    """Technical datasheet response representation."""

    id: int
    equipment_id: int
    manufacturer: str | None
    power: str | None
    voltage: str | None
    current: str | None
    capacity: str | None
    weight: str | None
    manual_url: str | None
    notes: str | None


# --- Maintenance Types & Plans & Calendar Schemas ---


class MaintenanceTypeCreate(BaseModel):
    """Payload for adding a maintenance type catalog entry."""

    code: str = Field(min_length=1, max_length=50)
    name: str = Field(min_length=1, max_length=100)


class MaintenanceTypeRead(ORMModel):
    """Maintenance type response model."""

    id: int
    code: str
    name: str | None


class MaintenancePlanCreate(BaseModel):
    """Payload for creating a maintenance plan."""

    equipment_id: int
    maintenance_type_id: int
    frequency_days: int = Field(gt=0)
    description: str | None = None


class MaintenancePlanUpdate(BaseModel):
    """Payload for updating a maintenance plan."""

    frequency_days: int | None = Field(default=None, gt=0)
    description: str | None = None
    active: bool | None = None


class MaintenancePlanRead(ORMModel):
    """Maintenance plan response model."""

    id: int
    equipment_id: int
    maintenance_type_id: int
    frequency_days: int | None
    description: str | None
    active: bool


class MaintenanceCalendarCreate(BaseModel):
    """Payload to schedule a calendar maintenance occurrence."""

    plan_id: int
    scheduled_date: date


class MaintenanceCalendarUpdate(BaseModel):
    """Payload to update calendar occurrence state."""

    status: CalendarStatus


class MaintenanceCalendarRead(ORMModel):
    """Calendar occurrence response representation."""

    id: int
    plan_id: int
    scheduled_date: date
    status: CalendarStatus


# --- Work Orders & Activities & Evidences & Signatures Schemas ---


class WorkOrderCreate(BaseModel):
    """Payload to create a new work order."""

    equipment_id: int
    maintenance_type_id: int | None = None
    technician_id: int | None = None
    priority: Priority = Priority.MEDIUM
    description: str | None = None
    scheduled_date: datetime | None = None


class WorkOrderUpdate(BaseModel):
    """Payload to update work order attributes or transition state."""

    technician_id: int | None = None
    priority: Priority | None = None
    status: WorkOrderStatus | None = None
    description: str | None = None
    notes: str | None = None
    scheduled_date: datetime | None = None
    start_date: datetime | None = None
    completion_date: datetime | None = None


class WorkOrderRead(ORMModel):
    """Work order response representation."""

    id: int
    company_id: int
    equipment_id: int
    maintenance_type_id: int | None
    technician_id: int | None
    requester_id: int | None
    priority: Priority
    status: WorkOrderStatus
    description: str | None
    notes: str | None
    created_at: datetime
    scheduled_date: datetime | None
    start_date: datetime | None
    completion_date: datetime | None


class ActivityCreate(BaseModel):
    """Payload to add a checklist activity to a work order."""

    description: str = Field(min_length=1)


class ActivityUpdate(BaseModel):
    """Payload to update activity state."""

    description: str | None = None
    completed: bool | None = None


class ActivityRead(ORMModel):
    """Work order activity checklist item response."""

    id: int
    order_id: int
    description: str
    completed: bool
    date: datetime | None


class EvidenceCreate(BaseModel):
    """Payload for uploading evidence file details."""

    file_path: str = Field(min_length=1)
    description: str | None = None


class EvidenceRead(ORMModel):
    """Work order evidence response representation."""

    id: int
    order_id: int
    user_id: int
    file_path: str
    description: str | None
    uploaded_at: datetime


class SignatureCreate(BaseModel):
    """Payload to register a digital signature on a work order."""

    type: SignatureType
    signature: str = Field(min_length=1)


class SignatureRead(ORMModel):
    """Digital signature response representation."""

    id: int
    order_id: int
    user_id: int
    type: SignatureType
    signature: str
    signed_at: datetime


# --- Incidents Schemas ---


class IncidentCreate(BaseModel):
    """Payload to report an equipment incident."""

    equipment_id: int
    urgency: Urgency = Urgency.MEDIUM
    description: str | None = None
    photo: str | None = None


class IncidentUpdate(BaseModel):
    """Payload to modify incident urgency or status."""

    urgency: Urgency | None = None
    status: IncidentStatus | None = None
    description: str | None = None
    photo: str | None = None


class IncidentRead(ORMModel):
    """Equipment incident response representation."""

    id: int
    company_id: int
    equipment_id: int
    reporter_id: int | None
    urgency: Urgency
    status: IncidentStatus
    description: str | None
    photo: str | None
    reported_at: datetime


class EquipmentHistoryRead(BaseModel):
    """Consolidated history representation for an equipment asset."""

    equipment: EquipmentRead
    spec: TechnicalSpecRead | None = None
    work_orders: list[WorkOrderRead] = []
    incidents: list[IncidentRead] = []


# --- Reports & Dashboard Schemas ---


class ReportCreate(BaseModel):
    """Payload to generate a report."""

    type: str = Field(min_length=1, max_length=50)
    start_date: date | None = None
    end_date: date | None = None


class ReportRead(ORMModel):
    """Generated report metadata response."""

    id: int
    company_id: int
    user_id: int | None
    type: str | None
    start_date: date | None
    end_date: date | None
    file_path: str | None
    generated_at: datetime


class DashboardStats(BaseModel):
    """Executive KPI metrics for the tenant dashboard."""

    total_equipment: int
    active_equipment: int
    open_work_orders: int
    in_progress_work_orders: int
    completed_work_orders: int
    open_incidents: int
    overdue_maintenances: int


# --- Audit Schemas ---


class AuditLogRead(ORMModel):
    """Audited event representation."""

    id: int
    user_id: int | None
    table_name: str | None
    record_id: int | None
    action: AuditAction | None
    ip: str | None
    created_at: datetime


# --- Alert Schemas ---


class AlertRead(BaseModel):
    """Notification alert for upcoming or overdue maintenance."""

    id: int
    title: str
    message: str
    type: str
    scheduled_date: date
    equipment_code: str
    equipment_name: str

