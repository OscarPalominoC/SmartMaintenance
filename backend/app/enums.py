"""Domain enumerations persisted as PostgreSQL native enums."""

from enum import StrEnum


class EquipmentStatus(StrEnum):
    """Allowed operational states for equipment."""

    ACTIVE = "ACTIVE"
    MAINTENANCE = "MAINTENANCE"
    OUT_OF_SERVICE = "OUT_OF_SERVICE"
    DECOMMISSIONED = "DECOMMISSIONED"


class Criticality(StrEnum):
    """Equipment business criticality."""

    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"


class Priority(StrEnum):
    """Work-order urgency."""

    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class WorkOrderStatus(StrEnum):
    """Valid work-order lifecycle states."""

    OPEN = "OPEN"
    ASSIGNED = "ASSIGNED"
    IN_PROGRESS = "IN_PROGRESS"
    IN_REVIEW = "IN_REVIEW"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class CalendarStatus(StrEnum):
    """Valid planned-maintenance states."""

    PENDING = "PENDING"
    OVERDUE = "OVERDUE"
    COMPLETED = "COMPLETED"
    # Will not be done (e.g. the equipment was retired): needs a reason and is audited.
    # Neither fulfilled nor overdue for the preventive compliance KPI.
    SKIPPED = "SKIPPED"


class IncidentStatus(StrEnum):
    """Valid incident lifecycle states."""

    OPEN = "OPEN"
    IN_PROGRESS = "IN_PROGRESS"
    CLOSED = "CLOSED"


class Urgency(StrEnum):
    """Incident urgency."""

    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"


class SignatureType(StrEnum):
    """Actor that provides a work-order signature."""

    TECHNICIAN = "TECHNICIAN"
    SUPERVISOR = "SUPERVISOR"
    CLIENT = "CLIENT"
    # Exceptional closure by the owner or an ADMIN, without a selfie (C-27, C-32).
    EXCEPTION = "EXCEPTION"


class AuditAction(StrEnum):
    """Audited actions."""

    INSERT = "INSERT"
    UPDATE = "UPDATE"
    DELETE = "DELETE"
    LOGIN = "LOGIN"
    LOGOUT = "LOGOUT"
    # Sensitive actions (C-08).
    DOWNLOAD = "DOWNLOAD"
    PERMISSION_CHANGE = "PERMISSION_CHANGE"
    DEACTIVATE = "DEACTIVATE"
    REACTIVATE = "REACTIVATE"
    STATUS_CHANGE = "STATUS_CHANGE"
    # Closure without selfie by an owner or admin (C-27): highlighted in the audit trail.
    EXCEPTIONAL_CLOSE = "EXCEPTIONAL_CLOSE"


class EvidenceSource(StrEnum):
    """How a photo was taken (C-40): the in-app live camera, or the device picker."""

    LIVE = "LIVE"
    FALLBACK = "FALLBACK"


class EvidenceStage(StrEnum):
    """Moment of a work order a photo documents (C-15): start or end."""

    BEFORE = "BEFORE"
    AFTER = "AFTER"


class ReviewDecision(StrEnum):
    """Outcome of a work order closure review (C-27)."""

    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
