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


class EvidenceStage(StrEnum):
    """Moment of a work order a photo documents (C-15): start or end."""

    BEFORE = "BEFORE"
    AFTER = "AFTER"
