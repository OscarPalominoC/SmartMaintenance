"""Pydantic request and response schemas for SmartMaintenance."""

from datetime import date, datetime
from typing import Annotated, Any, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    computed_field,
    field_validator,
    model_validator,
)

from app.enums import (
    AuditAction,
    CalendarStatus,
    Criticality,
    EquipmentStatus,
    EvidenceStage,
    IncidentStatus,
    Priority,
    ReviewDecision,
    SignatureType,
    Urgency,
    WorkOrderStatus,
)


def _unique_ids(values: list[int]) -> list[int]:
    """Reject repeated ids: they would break the unique join rows with a 500 (C-09)."""
    if len(set(values)) != len(values):
        raise ValueError("ids must not be repeated")
    return values


UniqueIds = Annotated[list[int], AfterValidator(_unique_ids)]


class ValidationIssue(BaseModel):
    """One invalid field of a 422: never the submitted value (C-10)."""

    loc: list[str | int]
    msg: str
    type: str


class ProblemDetail(BaseModel):
    """
    RFC 7807 error body of every 4xx/5xx (C-10, documented in OpenAPI since C-11).
    `detail` is a readable text, or the field list of a 422 (also in `errors`).
    """

    type: str = "about:blank"
    title: str
    status: int
    detail: str | list[ValidationIssue] | None = None
    instance: str | None = None
    request_id: str | None = None
    errors: list[ValidationIssue] | None = None


class StrictModel(BaseModel):
    """Base for request payloads: unknown fields are a 422, never silently ignored (C-09)."""

    model_config = ConfigDict(extra="forbid")


# --- Pagination (C-24) ---


class PageMeta(BaseModel):
    """Position of a page in a listing."""

    page: int
    size: int
    total: int
    pages: int


class PageLinks(BaseModel):
    """Relative links between the pages of a listing (prev/next null at the ends)."""

    self: str
    first: str
    last: str
    prev: str | None
    next: str | None


class Page[ItemT](BaseModel):
    """Envelope of a paginated listing: at most 100 items per response."""

    data: list[ItemT]
    meta: PageMeta
    links: PageLinks


def _reject_null(cls: type[BaseModel], value: object) -> object:
    if value is None:
        raise ValueError("must not be null: omit the field to leave it unchanged")
    return value


def not_null(*fields: str) -> Any:
    """
    Validator for ``*Update`` fields backed by NOT NULL columns: omitting the field
    leaves it unchanged, an explicit null is a 422 (never a database error).
    """
    return field_validator(*fields, mode="before")(_reject_null)


def _strip(cls: type[BaseModel], value: object) -> object:
    """Leading/trailing spaces never make a value different (e.g. company names)."""
    return value.strip() if isinstance(value, str) else value


def _blank_to_none(cls: type[BaseModel], value: object) -> object:
    """A blank optional text (e.g. NIT) is stored as no value."""
    if isinstance(value, str):
        return value.strip() or None
    return value


class ORMModel(BaseModel):
    """Base response model enabling ORM mode."""

    model_config = ConfigDict(from_attributes=True)


# --- Company Schemas ---


class CompanyCreate(StrictModel):
    """Payload for registering a new tenant company."""

    name: str = Field(min_length=2, max_length=150)
    nit: str | None = Field(default=None, max_length=30)
    address: str | None = None
    phone: str | None = Field(default=None, max_length=30)
    email: EmailStr | None = None
    normalize_nit = field_validator("nit", mode="before")(_blank_to_none)
    strip_name = field_validator("name", mode="before")(_strip)


class CompanyUpdate(StrictModel):
    """Fields to update in a tenant company."""

    name: str | None = Field(default=None, min_length=2, max_length=150)
    nit: str | None = Field(default=None, max_length=30)
    address: str | None = None
    phone: str | None = Field(default=None, max_length=30)
    email: EmailStr | None = None
    logo: str | None = None
    active: bool | None = None

    check_not_null = not_null("name", "active")
    normalize_nit = field_validator("nit", mode="before")(_blank_to_none)
    strip_name = field_validator("name", mode="before")(_strip)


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


class RegisterRequest(StrictModel):
    """Payload for full tenant registration with owner account."""

    company: CompanyCreate
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str | None = Field(default=None, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(StrictModel):
    """Payload for authenticating a user."""

    email: EmailStr
    password: str


class RefreshRequest(StrictModel):
    """Refresh token payload."""

    refresh_token: str


class MessageResponse(BaseModel):
    """Plain confirmation message."""

    message: str


class DemoAccountRead(BaseModel):
    """One public demo login."""

    email: str
    role: str


class DemoAccountsRead(BaseModel):
    """Public demo logins; empty (and no password) while the demo is disabled."""

    password: str | None
    accounts: list[DemoAccountRead]


class LogoutRequest(BaseModel):
    """Optional logout payload: the refresh token to revoke (C-04)."""

    model_config = ConfigDict(extra="forbid")

    refresh_token: str | None = None
    # Revoke only this token (a pair the client drops), keeping the session family alive.
    only_this_token: bool = False


class TokenPair(BaseModel):
    """Tokens issued after successful login/registration."""

    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class PasswordChangeResponse(TokenPair):
    """Password changed: other sessions end, this device gets a fresh pair (C-04)."""

    message: str


# --- User Schemas ---


class UserCreate(StrictModel):
    """Payload to create a new user within a tenant."""

    first_name: str = Field(min_length=1, max_length=100)
    last_name: str | None = Field(default=None, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    phone: str | None = Field(default=None, max_length=30)
    role_id: int | None = None
    role_ids: UniqueIds | None = None


class UserUpdate(StrictModel):
    """Payload to modify existing user details."""

    first_name: str | None = Field(default=None, min_length=1, max_length=100)
    last_name: str | None = Field(default=None, max_length=100)
    phone: str | None = Field(default=None, max_length=30)
    active: bool | None = None
    role_id: int | None = None
    role_ids: UniqueIds | None = None

    check_not_null = not_null("first_name", "active")


class ForgotPasswordRequest(StrictModel):
    """Ask for a recovery link (C-13)."""

    email: EmailStr


class ResetPasswordRequest(StrictModel):
    """Set a new password with the token of the recovery link (C-13)."""

    token: str = Field(min_length=20, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class PasswordChangeRequest(StrictModel):
    """Payload to change user password."""

    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class RoleRead(ORMModel):
    """Role representation."""

    id: int
    company_id: int
    code: str
    name: str
    description: str | None
    system: bool
    active: bool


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
    email_alerts: bool = True
    language: Literal["es", "en"] = "es"
    role_id: int | None = None
    role_ids: list[int] = []
    roles: list[RoleRead] = Field(default_factory=list)
    permissions: dict[str, dict[str, bool]] = Field(default_factory=dict)


class UserPreferencesUpdate(StrictModel):
    """The signed-in user's own preferences (C-14). Omit a field to keep it."""

    email_alerts: bool | None = None
    language: Literal["es", "en"] | None = None

    check_not_null = not_null("email_alerts", "language")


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


class RoleCreate(StrictModel):
    """Payload to create a custom role."""

    code: str = Field(pattern=r"^[A-Z0-9_]+$", max_length=50)
    name: str = Field(min_length=1, max_length=100)
    description: str | None = None
    # Granted in the same transaction (C-23): the role is never left without them.
    permission_ids: UniqueIds = Field(default_factory=list)


class RoleUpdate(StrictModel):
    """Payload to update custom role attributes."""

    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = None
    active: bool | None = None


    check_not_null = not_null("name", "active")


class AssignPermissionsRequest(StrictModel):
    """Payload to assign a set of permission IDs to a role."""

    permission_ids: UniqueIds


# --- Category Schemas ---


class CategoryCreate(StrictModel):
    """Payload for equipment category creation."""

    code: str = Field(min_length=1, max_length=50)
    name: str = Field(min_length=1, max_length=100)
    description: str | None = None


class CategoryUpdate(StrictModel):
    """Payload to update an equipment category."""

    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = None

    check_not_null = not_null("name")


class CategoryRead(ORMModel):
    """Equipment category response representation."""

    id: int
    company_id: int
    code: str
    name: str
    description: str | None


# --- Equipment Schemas ---


class EquipmentCreate(StrictModel):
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


class EquipmentUpdate(StrictModel):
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

    check_not_null = not_null("name", "status", "criticality")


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


class TechnicalSpecCreate(StrictModel):
    """Payload for adding technical datasheet to an equipment asset."""

    manufacturer: str | None = Field(default=None, max_length=150)
    power: str | None = Field(default=None, max_length=50)
    voltage: str | None = Field(default=None, max_length=50)
    current: str | None = Field(default=None, max_length=50)
    capacity: str | None = Field(default=None, max_length=50)
    weight: str | None = Field(default=None, max_length=50)
    manual_url: str | None = None
    notes: str | None = None


class TechnicalSpecUpdate(StrictModel):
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


class MaintenanceTypeCreate(StrictModel):
    """Payload for adding a maintenance type catalog entry."""

    code: str = Field(min_length=1, max_length=50)
    name: str = Field(min_length=1, max_length=100)

    @field_validator("code", mode="before")
    @classmethod
    def _normalize_code(cls, value: object) -> object:
        """Codes are compared as written: store them trimmed and upper-case (LUBE, not ' lube')."""
        return value.strip().upper() if isinstance(value, str) else value


class MaintenanceTypeRead(ORMModel):
    """Maintenance type response model."""

    id: int
    code: str
    name: str | None
    # None: a global type available to every tenant; otherwise the owning company (C-19).
    company_id: int | None = None


class MaintenancePlanCreate(StrictModel):
    """Payload for creating a maintenance plan."""

    equipment_id: int
    maintenance_type_id: int
    frequency_days: int = Field(gt=0)
    description: str | None = None


class MaintenancePlanUpdate(StrictModel):
    """Payload for updating a maintenance plan."""

    frequency_days: int | None = Field(default=None, gt=0)
    description: str | None = None
    active: bool | None = None

    check_not_null = not_null("active")


class MaintenancePlanRead(ORMModel):
    """Maintenance plan response model."""

    id: int
    equipment_id: int
    maintenance_type_id: int
    frequency_days: int | None
    description: str | None
    active: bool


class MaintenanceCalendarCreate(StrictModel):
    """Payload to schedule a calendar maintenance occurrence."""

    plan_id: int
    scheduled_date: date


class MaintenanceCalendarUpdate(StrictModel):
    """
    Change an occurrence (C-44, C-45): reschedule it, mark it OVERDUE/PENDING, or skip
    it with a reason. COMPLETED only comes from approving its work order (C-28).
    """

    status: CalendarStatus | None = None
    scheduled_date: date | None = None
    reason: str | None = Field(default=None, min_length=10, max_length=500)

    check_not_null = not_null("status", "scheduled_date")
    strip_reason = field_validator("reason", mode="before")(_strip)

    @model_validator(mode="after")
    def _something_to_change(self) -> "MaintenanceCalendarUpdate":
        if self.status is None and self.scheduled_date is None:
            raise ValueError("Send status or scheduled_date")
        if self.status == CalendarStatus.SKIPPED and not self.reason:
            raise ValueError("A skipped occurrence needs a reason (10 to 500 characters)")
        return self


class MaintenanceCalendarRead(ORMModel):
    """Calendar occurrence response representation."""

    id: int
    plan_id: int
    scheduled_date: date
    status: CalendarStatus
    skip_reason: str | None = None


# --- Work Orders & Activities & Evidences & Signatures Schemas ---


class WorkOrderCreate(StrictModel):
    """Payload to create a new work order."""

    equipment_id: int
    maintenance_type_id: int | None = None
    technician_id: int | None = None
    priority: Priority = Priority.MEDIUM
    description: str | None = None
    notes: str | None = None
    estimated_hours: float | None = None
    scheduled_date: datetime | None = None
    start_date: datetime | None = None
    completion_date: datetime | None = None
    # C-28: the preventive occurrence it executes; approving it schedules the next one.
    calendar_id: int | None = None


class WorkOrderUpdate(StrictModel):
    """Payload to update work order attributes or transition state."""

    technician_id: int | None = None
    priority: Priority | None = None
    status: WorkOrderStatus | None = None
    description: str | None = None
    notes: str | None = None
    estimated_hours: float | None = None
    scheduled_date: datetime | None = None
    start_date: datetime | None = None
    completion_date: datetime | None = None

    check_not_null = not_null("priority", "status")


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
    estimated_hours: float | None = None
    created_at: datetime
    scheduled_date: datetime | None
    start_date: datetime | None
    completion_date: datetime | None
    closed_by: int | None = None
    exceptional_close: bool = False
    calendar_id: int | None = None


class WorkOrderApprovalRead(WorkOrderRead):
    """Approved order plus the next preventive occurrence it scheduled, if any (C-28)."""

    next_maintenance: MaintenanceCalendarRead | None = None


def _real_signature_png(value: str) -> str:
    """A real, non-empty signature-pad PNG as a data URI (C-31)."""
    from app.services.images import InvalidImageError, signature_from_data_uri

    try:
        return signature_from_data_uri(value)
    except InvalidImageError as error:
        raise ValueError(str(error)) from error


class WorkOrderSubmitRequest(StrictModel):
    """The executor's signature that the work is done, sent with the request for review."""

    signature: str = Field(min_length=1)

    real_png = field_validator("signature")(_real_signature_png)


class WorkOrderRejectRequest(StrictModel):
    """Rejection of a closure request (C-27): the technician reads the reason."""

    reason: str = Field(min_length=10, max_length=500)

    strip_reason = field_validator("reason", mode="before")(_strip)


class WorkOrderReviewRead(ORMModel):
    """A closure decision kept in the history of a work order (C-27)."""

    id: int
    order_id: int
    reviewer_id: int
    decision: ReviewDecision
    reason: str | None
    created_at: datetime


class ActivityCreate(StrictModel):
    """Payload to add a checklist activity to a work order."""

    description: str = Field(min_length=1)


class ActivityUpdate(StrictModel):
    """Payload to update activity state."""

    description: str | None = None
    completed: bool | None = None

    check_not_null = not_null("description", "completed")


class ActivityRead(ORMModel):
    """Work order activity checklist item response."""

    id: int
    order_id: int
    description: str
    completed: bool
    date: datetime | None


class EvidenceRead(ORMModel):
    """
    Work order evidence (C-15). The photo itself is never in the payload: ``url`` is
    the authenticated API path that serves it (relative to /api/v1).
    """

    id: int
    order_id: int
    user_id: int
    stage: EvidenceStage
    description: str | None
    mime: str | None = None
    size_bytes: int | None = None
    width: int | None = None
    height: int | None = None
    source: str | None = None
    exif_age_minutes: int | None = None
    uploaded_at: datetime

    @computed_field  # type: ignore[prop-decorator]
    @property
    def url(self) -> str:
        return f"/evidences/{self.id}/file"


class SignatureCreate(StrictModel):
    """
    Payload to register a digital signature on a work order. The SUPERVISOR signature
    only comes from the closure approval (C-27), never from this payload.
    """

    type: Literal[SignatureType.TECHNICIAN, SignatureType.CLIENT]
    signature: str = Field(min_length=1)
    # CLIENT only (C-30): the person who signs on the technician's device.
    signer_name: str | None = Field(default=None, min_length=3, max_length=150)
    signer_document: str | None = Field(default=None, min_length=3, max_length=30)

    strip_signer = field_validator("signer_name", "signer_document", mode="before")(_strip)

    real_png = field_validator("signature")(_real_signature_png)

    @model_validator(mode="after")
    def _signer_matches_type(self) -> "SignatureCreate":
        has_signer = self.signer_name is not None or self.signer_document is not None
        if self.type == SignatureType.CLIENT and not (self.signer_name and self.signer_document):
            raise ValueError("A client signature needs signer_name and signer_document")
        if self.type == SignatureType.TECHNICIAN and has_signer:
            raise ValueError("A technician signature has no signer_name or signer_document")
        return self


class SignatureRead(ORMModel):
    """Digital signature response representation (the selfie is served apart, C-27)."""

    id: int
    order_id: int
    user_id: int
    type: SignatureType
    signature: str
    signed_at: datetime
    has_selfie: bool = False
    signer_name: str | None = None
    signer_document: str | None = None


# --- Incidents Schemas ---


class IncidentCreate(StrictModel):
    """Payload to report an equipment incident."""

    equipment_id: int
    urgency: Urgency = Urgency.MEDIUM
    description: str | None = None


class IncidentUpdate(StrictModel):
    """Payload to modify incident urgency or status."""

    urgency: Urgency | None = None
    status: IncidentStatus | None = None
    description: str | None = None

    check_not_null = not_null("urgency", "status")


class IncidentRead(ORMModel):
    """Equipment incident response representation."""

    id: int
    company_id: int
    equipment_id: int
    reporter_id: int | None
    urgency: Urgency
    status: IncidentStatus
    description: str | None
    reported_at: datetime
    work_order_id: int | None = None


class IncidentConvertRequest(StrictModel):
    """Optional details of the work order an incident becomes (C-29)."""

    technician_id: int | None = None
    maintenance_type_id: int | None = None


class IncidentConversionRead(BaseModel):
    """The closed incident and the work order created from it (C-29)."""

    incident: IncidentRead
    work_order: WorkOrderRead


class EquipmentHistoryEvent(BaseModel):
    """One entry of an equipment timeline (C-12): a work order or an incident."""

    kind: Literal["WORK_ORDER", "INCIDENT"]
    id: int
    occurred_at: datetime
    status: str
    description: str | None = None
    # Work order priority or incident urgency.
    priority: str | None = None
    activities_total: int = 0
    activities_completed: int = 0
    evidence_count: int = 0


class EquipmentHistoryRead(BaseModel):
    """Consolidated history representation for an equipment asset, newest first."""

    equipment: EquipmentRead
    spec: TechnicalSpecRead | None = None
    work_orders: list[WorkOrderRead] = []
    incidents: list[IncidentRead] = []
    timeline: list[EquipmentHistoryEvent] = []


# --- Reports & Dashboard Schemas ---


class ReportCreate(StrictModel):
    """Payload to generate a report."""

    type: str = Field(default="MAINTENANCE_REPORT", min_length=1, max_length=50)
    format: Literal["PDF", "XLSX", "CSV"] = "PDF"
    equipment_ids: list[int] | None = None
    start_date: date | None = None
    end_date: date | None = None
    sections: list[str] | None = None
    include_charts: bool = True

    @field_validator("format", mode="before")
    @classmethod
    def _uppercase_format(cls, value: object) -> object:
        """Accept 'pdf'/'xlsx'/'csv' in any case; anything else fails the Literal (422)."""
        return value.strip().upper() if isinstance(value, str) else value


class ReportRead(ORMModel):
    """Generated report metadata response."""

    id: int
    company_id: int
    user_id: int | None
    type: str | None
    format: str | None = "PDF"
    start_date: date | None
    end_date: date | None
    # Logical name ("/exports/<file>"), not a public URL: download via /reports/{id}/download.
    file_path: str | None
    generated_at: datetime


class EquipmentReportSummaryItem(BaseModel):
    """Aggregated operational summary for an equipment asset in a report."""

    id: int
    code: str
    name: str
    brand: str | None = None
    model: str | None = None
    location: str | None = None
    status: str
    criticality: str
    last_maintenance_date: str | None = None
    next_maintenance_date: str | None = None
    work_orders_count: int = 0
    incidents_count: int = 0


class ReportSummaryMetrics(BaseModel):
    """KPI metrics calculated from the selected equipment dataset."""

    total_equipment: int = 0
    active_equipment: int = 0
    maintenance_equipment: int = 0
    out_of_service_equipment: int = 0
    total_work_orders: int = 0
    completed_work_orders: int = 0
    in_progress_work_orders: int = 0
    open_work_orders: int = 0
    overdue_work_orders: int = 0
    preventive_count: int = 0
    corrective_count: int = 0
    total_incidents: int = 0
    preventive_compliance_rate: float = 0.0
    # Mean repair hours of the selected equipment and period; null without repairs (C-25).
    mttr_hours: float | None = None


class ReportPreviewResponse(BaseModel):
    """Structured preview response for report configuration UI."""

    company: dict
    period: dict
    generated_by: str
    selected_equipment_count: int
    equipment_summary: list[EquipmentReportSummaryItem] = []
    summary_metrics: ReportSummaryMetrics
    trend_charts: dict = {}



class TopFailingEquipment(BaseModel):
    """Equipment ranked by incidents in the reliability window."""

    equipment_id: int
    code: str
    name: str
    incidents_count: int


class MonthlyTrendPoint(BaseModel):
    """Completed work orders and scheduled preventive occurrences of one month."""

    month: str = Field(description="YYYY-MM (UTC); the client formats it in the active language.")
    name: str = Field(description="English month abbreviation, kept for older clients.")
    Completed: int
    Scheduled: int


class DashboardStats(BaseModel):
    """
    Tenant KPIs, aggregated in SQL (C-25).

    Counts describe the current state. Reliability KPIs cover the last
    ``reliability_window_days`` days and are null when there is no data to compute them
    (never a placeholder). Definitions: backend/docs/kpis.md.
    """

    total_equipment: int
    active_equipment: int
    operational_equipment: int = 0
    out_of_service_equipment: int = 0
    in_maintenance_equipment: int = 0
    open_work_orders: int
    in_progress_work_orders: int
    completed_work_orders: int
    open_incidents: int
    overdue_maintenances: int
    upcoming_maintenances: int = 0
    reliability_window_days: int = 90
    preventive_compliance_rate: float | None = Field(
        default=None, description="Completed / due preventive occurrences in the window, 0..100."
    )
    mttr_hours: float | None = Field(default=None, description="Mean repair hours in the window.")
    mttr_p50_hours: float | None = None
    mttr_p90_hours: float | None = None
    mtbf_hours: float | None = Field(default=None, description="Equipment hours minus repair hours, per failure.")
    availability: float | None = Field(default=None, description="MTBF / (MTBF + MTTR), a 0..1 fraction.")
    repairs_count: int = 0
    failures_count: int = 0
    top_failing_equipment: list[TopFailingEquipment] = []
    monthly_trends: list[MonthlyTrendPoint] = []


# --- Notification Schemas ---


class NotificationCreate(StrictModel):
    """Payload to create an in-app notification."""

    user_id: int
    title: str
    message: str
    type: str = "INFO"


class NotificationUpdate(StrictModel):
    """Payload to mark notification read."""

    read: bool = True

    check_not_null = not_null("read")


class NotificationRead(ORMModel):
    """Notification response schema."""

    id: int
    company_id: int
    user_id: int
    title: str
    message: str
    type: str
    read: bool
    created_at: datetime


# --- Technician Workload Schemas ---


class TechnicianWorkloadRead(BaseModel):
    """Summary of technician load and availability."""

    user_id: int
    name: str
    email: str
    active_orders: int = 0
    is_available: bool = True


# --- Global Search Schemas ---


class GlobalSearchItem(BaseModel):
    """Individual search item result."""

    id: int
    title: str
    # Deprecated: server-side text in one language. The client composes it from the
    # structured fields below (C-46).
    subtitle: str | None = None
    type: str  # EQUIPMENT, WORK_ORDER, INCIDENT, USER
    url: str
    status: str | None = None
    priority: str | None = None
    urgency: str | None = None
    location: str | None = None


class GlobalSearchResponse(BaseModel):
    """Unified search response grouped by entity."""

    equipments: list[GlobalSearchItem] = []
    work_orders: list[GlobalSearchItem] = []
    incidents: list[GlobalSearchItem] = []
    users: list[GlobalSearchItem] = []


# --- Audit Schemas ---


class AuditLogRead(ORMModel):
    """Audited event representation."""

    id: int
    user_id: int | None
    table_name: str | None
    record_id: int | None
    action: AuditAction | None
    ip: str | None
    details: str | None = None
    request_id: str | None = None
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




# --- Health Schemas ---


class HealthStatus(BaseModel):
    """Health probe response."""

    status: str
    database: str | None = None
