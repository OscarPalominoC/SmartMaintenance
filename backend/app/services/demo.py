"""Public demo tenant: a sample company whose logins are published on the sign-in page.

`DemoService.ensure` is idempotent and never drops or touches other companies: the first
run creates the demo company with sample data; later runs only put the demo logins back
(published password, active, role), so a visitor who changes them does not lock out the next,
and give a sample machine its technical sheet when it has none (an edited sheet is kept).
"""

from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password_async
from app.enums import (
    CalendarStatus,
    Criticality,
    EquipmentStatus,
    IncidentStatus,
    Priority,
    Urgency,
    WorkOrderStatus,
)
from app.models import (
    Category,
    Company,
    Equipment,
    Incident,
    MaintenanceCalendar,
    MaintenancePlan,
    TechnicalSpec,
    User,
    WorkOrder,
    WorkOrderActivity,
)
from app.repositories.companies import CompanyRepository
from app.repositories.maintenance import MaintenanceTypeRepository
from app.repositories.roles import RoleRepository
from app.repositories.technical_specs import TechnicalSpecRepository
from app.repositories.users import UserRepository
from app.schemas import DemoAccountRead, DemoAccountsRead
from app.services.auth import AuthService
from app.services.maintenance import MaintenanceService
from app.services.permissions import PermissionService

DEMO_COMPANY_NAME = "Metalmecánica Demo S.A.S."
DEMO_COMPANY_NIT = "900000000-0"


@dataclass(frozen=True)
class DemoAccount:
    """One published demo login. example.com is reserved: no mail ever reaches a real inbox."""

    role: str
    email: str
    first_name: str
    last_name: str


DEMO_ACCOUNTS: tuple[DemoAccount, ...] = (
    DemoAccount("OWNER", "propietario@demo.example.com", "Carolina", "Gómez"),
    DemoAccount("WORKSHOP_MANAGER", "jefe.taller@demo.example.com", "Roberto", "Sánchez"),
    DemoAccount("SUPERVISOR", "supervisor@demo.example.com", "Diana", "Restrepo"),
    DemoAccount("FIELD_TECHNICIAN", "tecnico@demo.example.com", "Mateo", "Hernández"),
    DemoAccount("OPERATOR", "operario@demo.example.com", "Juan", "Pérez"),
    DemoAccount("EXTERNAL_CLIENT", "cliente@demo.example.com", "Laura", "Martínez"),
)

# Technical sheet of every sample machine, by equipment code. Plain nameplate values, the way a
# workshop copies them from the plate or the manufacturer's catalogue; no manual link is invented.
DEMO_SPECS: dict[str, dict[str, str]] = {
    "MAC-001": {
        "manufacturer": "Haas Automation Inc.",
        "power": "22,4 kW (30 hp) en el husillo",
        "voltage": "220 V trifásico, 60 Hz",
        "current": "50 A",
        "capacity": "Recorridos 762 × 406 × 508 mm; mesa hasta 680 kg",
        "weight": "3.400 kg",
        "notes": "Husillo de 12.000 rpm. Revisar a diario el nivel de refrigerante y de aceite de "
        "guías; cambiar los filtros del refrigerante cada 30 días.",
    },
    "CNV-102": {
        "manufacturer": "FlexLink AB",
        "power": "1,5 kW (motorreductor)",
        "voltage": "440 V trifásico, 60 Hz",
        "current": "3,2 A",
        "capacity": "Hasta 30 m/min; 25 kg por metro lineal",
        "weight": "850 kg (tramo de 18 m)",
        "notes": "Cadena de plástico de 45 mm. Verificar la tensión de la cadena y el desgaste de "
        "las guías cada semana; no lubricar la cadena con grasa.",
    },
    "HVAC-004": {
        "manufacturer": "Trane",
        "power": "15 kW (ventilador)",
        "voltage": "440 V trifásico, 60 Hz",
        "current": "24 A",
        "capacity": "500 toneladas de refrigeración",
        "weight": "6.200 kg en operación",
        "notes": "Tratamiento químico del agua mensual; limpiar el relleno y la bandeja cada "
        "trimestre. Fuera de servicio: rodamiento del ventilador por cambiar.",
    },
    "PMP-002": {
        "manufacturer": "Grundfos",
        "power": "11 kW",
        "voltage": "440 V trifásico, 60 Hz",
        "current": "18,5 A",
        "capacity": "32 m³/h a 110 m de columna",
        "weight": "165 kg",
        "notes": "Sello mecánico HQQE. No operar en seco; purgar el aire antes del arranque y "
        "revisar fugas en el sello cada semana.",
    },
    "VEH-041": {
        "manufacturer": "Toyota Material Handling",
        "power": "4,5 kW tracción / 11 kW elevación",
        "voltage": "48 V CC (batería)",
        "current": "Batería de 565 Ah",
        "capacity": "2.000 kg a 500 mm del centro de carga",
        "weight": "3.350 kg con batería",
        "notes": "Cargar la batería solo al bajar del 20 %; revisar el nivel de electrolito cada "
        "semana y las cadenas del mástil cada 250 horas.",
    },
}


class DemoService:
    """Creates, restores and lists the public demo tenant."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize DemoService.

        Args:
            session: Active database session.
        """
        self.session = session
        self.companies = CompanyRepository(session)
        self.users = UserRepository(session)
        self.roles = RoleRepository(session)

    async def ensure(self, password: str) -> bool:
        """
        Create the demo tenant if missing and restore every demo login.

        Args:
            password: Published password for every demo account.

        Returns:
            True when the demo company was created by this call.
        """
        # The command may run before the app ever started on this database.
        await PermissionService(self.session).ensure_system_catalog()
        company = await self.companies.by_nit(DEMO_COMPANY_NIT)
        created = company is None
        if company is None:
            owner = DEMO_ACCOUNTS[0]
            user = await AuthService(self.session).register(
                DEMO_COMPANY_NAME, DEMO_COMPANY_NIT, None,
                owner.first_name, owner.last_name, owner.email, password,
            )
            company = await self.companies.get(user.company_id)
            if company is None:  # pragma: no cover - just created in this transaction
                raise RuntimeError("the demo company was not created")
        await self._restore_logins(company, password)
        if created:
            await self._add_sample_data(company)
        await self._fill_missing_specs(company)
        await self.session.commit()
        return created

    async def _restore_logins(self, company: Company, password: str) -> None:
        """Every demo account exists, is active, has its role and the published password."""
        password_hash = await hash_password_async(password)
        for account in DEMO_ACCOUNTS:
            user = await self.users.by_email(account.email)
            if user is None:
                user = await self.users.add(
                    User(
                        company_id=company.id,
                        first_name=account.first_name,
                        last_name=account.last_name,
                        email=account.email,
                        password_hash=password_hash,
                        is_owner=account.role == "OWNER",
                    )
                )
            elif user.company_id != company.id:
                continue  # the address belongs to another tenant: never take it over
            user.password_hash = password_hash
            user.active = True
            role = await self.roles.by_code(company.id, account.role)
            if role is not None:
                role.active = True
                if role.id not in await self.roles.get_user_role_ids(user.id):
                    await self.roles.assign_user_role(user.id, role.id)
        await self.session.flush()

    async def _fill_missing_specs(self, company: Company) -> None:
        """Give each sample machine its technical sheet if it has none; never overwrite one."""
        missing = await TechnicalSpecRepository(self.session).equipment_without_spec(
            company.id, list(DEMO_SPECS)
        )
        self.session.add_all(
            TechnicalSpec(equipment_id=equipment_id, **DEMO_SPECS[code]) for equipment_id, code in missing
        )
        await self.session.flush()

    async def _add_sample_data(self, company: Company) -> None:
        """Equipment, a preventive plan, open work orders and incidents for the tour."""
        users = {a.role: await self.users.by_email(a.email) for a in DEMO_ACCOUNTS}
        manager, supervisor = users["WORKSHOP_MANAGER"], users["SUPERVISOR"]
        technician, operator = users["FIELD_TECHNICIAN"], users["OPERATOR"]
        if not (manager and supervisor and technician and operator):  # pragma: no cover
            raise RuntimeError("the demo accounts were not restored")

        await MaintenanceService(self.session).ensure_default_types()
        types = MaintenanceTypeRepository(self.session)
        preventive = await types.global_by_code("PREVENTIVE")
        corrective = await types.global_by_code("CORRECTIVE")
        if not (preventive and corrective):  # pragma: no cover - seeded on the line above
            raise RuntimeError("the default maintenance types are missing")

        categories = {
            code: Category(company_id=company.id, code=code, name=name)
            for code, name in (
                ("CNC", "Máquinas CNC"),
                ("CONVEYOR", "Bandas transportadoras"),
                ("HVAC", "Climatización industrial"),
                ("PUMPS", "Bombas y válvulas"),
                ("FORKLIFT", "Montacargas"),
            )
        }
        self.session.add_all(categories.values())
        await self.session.flush()

        today = datetime.now(UTC).date()
        equipment: dict[str, Equipment] = {}
        for code, name, brand, model, location, category, state, criticality in (
            ("MAC-001", "Centro de mecanizado VF-2", "Haas", "VF-2SS", "Taller de mecanizado", "CNC",
             EquipmentStatus.ACTIVE, Criticality.HIGH),
            ("CNV-102", "Banda transportadora principal", "FlexLink", "X45", "Línea de ensamble A", "CONVEYOR",
             EquipmentStatus.MAINTENANCE, Criticality.HIGH),
            ("HVAC-004", "Torre de enfriamiento 4", "Trane", "CTA-500", "Terraza sector este", "HVAC",
             EquipmentStatus.OUT_OF_SERVICE, Criticality.MEDIUM),
            ("PMP-002", "Bomba de alta presión P-2", "Grundfos", "CRN 32-4", "Sala de calderas", "PUMPS",
             EquipmentStatus.ACTIVE, Criticality.MEDIUM),
            ("VEH-041", "Montacargas eléctrico F-01", "Toyota", "8FBE20", "Almacén central", "FORKLIFT",
             EquipmentStatus.ACTIVE, Criticality.LOW),
        ):
            equipment[code] = Equipment(
                company_id=company.id, category_id=categories[category].id, code=code, name=name,
                brand=brand, model=model, location=location, status=state, criticality=criticality,
                acquisition_date=date(today.year - 2, 1, 15),
            )
        self.session.add_all(equipment.values())
        await self.session.flush()

        plan = MaintenancePlan(
            equipment_id=equipment["MAC-001"].id, maintenance_type_id=preventive.id, frequency_days=30,
            description="Lubricación del husillo, limpieza de filtros y nivel de refrigerante", active=True,
        )
        self.session.add(plan)
        await self.session.flush()
        self.session.add_all([
            MaintenanceCalendar(plan_id=plan.id, scheduled_date=today - timedelta(days=4),
                                status=CalendarStatus.OVERDUE),
            MaintenanceCalendar(plan_id=plan.id, scheduled_date=today + timedelta(days=26),
                                status=CalendarStatus.PENDING),
        ])

        now = datetime.now(UTC)
        in_progress = WorkOrder(
            company_id=company.id, equipment_id=equipment["CNV-102"].id, maintenance_type_id=corrective.id,
            technician_id=technician.id, requester_id=manager.id, priority=Priority.CRITICAL,
            status=WorkOrderStatus.IN_PROGRESS, start_date=now - timedelta(hours=3),
            description="Sobrecalentamiento del motor principal y vibración anormal en la banda",
            scheduled_date=now - timedelta(hours=4), estimated_hours=4,
        )
        orders = [
            in_progress,
            WorkOrder(
                company_id=company.id, equipment_id=equipment["PMP-002"].id, maintenance_type_id=corrective.id,
                technician_id=technician.id, requester_id=supervisor.id, priority=Priority.MEDIUM,
                status=WorkOrderStatus.ASSIGNED, description="Cambio de sello mecánico por goteo",
                scheduled_date=now + timedelta(days=1), estimated_hours=2,
            ),
            WorkOrder(
                company_id=company.id, equipment_id=equipment["HVAC-004"].id, maintenance_type_id=corrective.id,
                requester_id=supervisor.id, priority=Priority.HIGH, status=WorkOrderStatus.OPEN,
                description="Fuga de refrigerante en la válvula de purga", scheduled_date=now + timedelta(days=2),
            ),
        ]
        self.session.add_all(orders)
        await self.session.flush()
        self.session.add_all([
            WorkOrderActivity(order_id=in_progress.id, description="Bloqueo y etiquetado (LOTO) del equipo",
                              completed=True),
            WorkOrderActivity(order_id=in_progress.id, description="Medición de corriente y temperatura del motor",
                              completed=False),
        ])
        self.session.add_all([
            Incident(company_id=company.id, equipment_id=equipment["VEH-041"].id, reporter_id=operator.id,
                     urgency=Urgency.MEDIUM, status=IncidentStatus.OPEN,
                     description="El montacargas pierde carga de batería antes de terminar el turno"),
            Incident(company_id=company.id, equipment_id=equipment["MAC-001"].id, reporter_id=operator.id,
                     urgency=Urgency.HIGH, status=IncidentStatus.OPEN,
                     description="Ruido metálico en el husillo al superar 6000 rpm"),
        ])
        await self.session.flush()

    async def public_accounts(self, password: str) -> DemoAccountsRead:
        """
        The demo logins to publish: none while the demo is disabled (empty password).

        Args:
            password: Configured DEMO_PASSWORD.

        Returns:
            The password and the active demo accounts of the demo company.
        """
        company = await self.companies.by_nit(DEMO_COMPANY_NIT) if password else None
        if company is None:
            return DemoAccountsRead(password=None, accounts=[])
        accounts = []
        for account in DEMO_ACCOUNTS:
            user = await self.users.by_email(account.email)
            if user is not None and user.company_id == company.id and user.active:
                accounts.append(DemoAccountRead(email=account.email, role=account.role))
        return DemoAccountsRead(password=password if accounts else None, accounts=accounts)
