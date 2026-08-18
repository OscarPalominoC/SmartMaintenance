"""Repository package exports."""

from app.repositories.audit import AuditRepository
from app.repositories.base import Repository
from app.repositories.categories import CategoryRepository
from app.repositories.companies import CompanyRepository
from app.repositories.equipment import EquipmentRepository
from app.repositories.incidents import IncidentRepository
from app.repositories.maintenance import (
    MaintenanceCalendarRepository,
    MaintenancePlanRepository,
    MaintenanceTypeRepository,
)
from app.repositories.reports import ReportRepository
from app.repositories.roles import RoleRepository
from app.repositories.technical_specs import TechnicalSpecRepository
from app.repositories.users import UserRepository
from app.repositories.work_orders import (
    DigitalSignatureRepository,
    EvidenceRepository,
    WorkOrderActivityRepository,
    WorkOrderRepository,
)

__all__ = [
    "AuditRepository",
    "CategoryRepository",
    "CompanyRepository",
    "DigitalSignatureRepository",
    "EquipmentRepository",
    "EvidenceRepository",
    "IncidentRepository",
    "MaintenanceCalendarRepository",
    "MaintenancePlanRepository",
    "MaintenanceTypeRepository",
    "ReportRepository",
    "Repository",
    "RoleRepository",
    "TechnicalSpecRepository",
    "UserRepository",
    "WorkOrderActivityRepository",
    "WorkOrderRepository",
]
