"""Seed demo data into the SmartMaintenance database."""

import asyncio
from datetime import datetime, timezone, timedelta

from sqlalchemy import select

from app.database.base import Base
from app.database.session import engine, SessionLocal
from app.core.security import hash_password
from app.enums import (
    Criticality,
    EquipmentStatus,
    Priority,
    WorkOrderStatus,
    IncidentStatus,
    Urgency,
    CalendarStatus,
)
from app.models import (
    Company,
    User,
    Role,
    UserRole,
    Module,
    Permission,
    RolePermission,
    Category,
    Equipment,
    TechnicalSpec,
    MaintenanceType,
    MaintenancePlan,
    MaintenanceCalendar,
    WorkOrder,
    WorkOrderActivity,
    Incident,
)


async def seed_demo_data() -> None:
    """Populate initial demo data for trial and demonstration."""
    from app.models import DATABASE_SCHEMA
    from sqlalchemy import text

    async with engine.begin() as conn:
        if not str(engine.url).startswith("sqlite"):
            await conn.execute(text(f'CREATE SCHEMA IF NOT EXISTS "{DATABASE_SCHEMA}";'))
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)

    async with SessionLocal() as session:
        # Check if demo company already exists
        existing = await session.scalar(
            select(Company).where(Company.name == "Industrias Metalmecánicas S.A.S.")
        )
        if existing:
            print("Demo data already seeded.")
            return

        print("Seeding demo data...")

        # 1. Company
        company = Company(
            name="Industrias Metalmecánicas S.A.S.",
            nit="900123456-1",
            address="Calle 45 # 12-34, Zona Industrial",
            phone="+57 300 123 4567",
            email="contacto@indmetal.com",
            active=True,
        )
        session.add(company)
        await session.flush()

        # 2. Roles
        roles_data = [
            ("OWNER", "Propietario / Director General", "Control administrativo y gerencial total", True),
            ("ADMIN", "Administrador de Sistema", "Gestión de configuración y usuarios", True),
            ("WORKSHOP_MANAGER", "Jefe de Taller / Mantenimiento", "Planificación, asignación y supervisión de mantenimiento", True),
            ("SUPERVISOR", "Supervisor de Planta", "Monitoreo operativo e incidencias", True),
            ("FIELD_TECHNICIAN", "Técnico / Operario de Mantenimiento", "Ejecución de órdenes de trabajo y reporte de campo", True),
            ("OPERATOR", "Operario de Maquinaria", "Operación de equipos y reporte de incidencias", True),
            ("EXTERNAL_CLIENT", "Cliente Externo / Auditor", "Visualización de estado y reportes", True),
        ]

        roles_map: dict[str, Role] = {}
        for code, name, desc, is_sys in roles_data:
            role = Role(
                company_id=company.id,
                code=code,
                name=name,
                description=desc,
                system=is_sys,
                active=True,
            )
            session.add(role)
            roles_map[code] = role

        await session.flush()

        from app.services.permissions import PermissionService
        await PermissionService(session).assign_default_role_permissions(list(roles_map.values()))

        # 3. Users with different roles
        # Default password for all demo accounts: Password123*
        default_pwd = hash_password("Password123*")

        users_data = [
            (
                "carlos.gomez@indmetal.com",
                "Carlos",
                "Gómez",
                "+57 300 123 4567",
                True,  # is_owner
                ["OWNER", "ADMIN"],
            ),
            (
                "jefe.taller@indmetal.com",
                "Roberto",
                "Sánchez",
                "+57 311 234 5678",
                False,
                ["WORKSHOP_MANAGER"],
            ),
            (
                "supervisor@indmetal.com",
                "Diana",
                "Restrepo",
                "+57 315 345 6789",
                False,
                ["SUPERVISOR"],
            ),
            (
                "tecnico1@indmetal.com",
                "Mateo",
                "Hernández",
                "+57 320 456 7890",
                False,
                ["FIELD_TECHNICIAN"],
            ),
            (
                "operario1@indmetal.com",
                "Juan",
                "Pérez",
                "+57 312 987 6543",
                False,
                ["OPERATOR"],
            ),
        ]

        created_users: dict[str, User] = {}
        for email, first, last, phone, is_owner, role_codes in users_data:
            user = User(
                company_id=company.id,
                first_name=first,
                last_name=last,
                email=email,
                password_hash=default_pwd,
                phone=phone,
                is_owner=is_owner,
                active=True,
            )
            session.add(user)
            await session.flush()
            created_users[email] = user

            for r_code in role_codes:
                if r_code in roles_map:
                    session.add(UserRole(user_id=user.id, role_id=roles_map[r_code].id))

        # Set owner ID in company
        company.owner_id = created_users["carlos.gomez@indmetal.com"].id
        await session.flush()

        # 4. Equipment Categories
        categories_data = [
            ("CNC", "Máquinas CNC", "Centros de mecanizado y tornos computarizados"),
            ("CONVEYOR", "Bandas y Transportadores", "Sistemas de transporte de material continuo"),
            ("HVAC", "Sistemas HVAC", "Climatización, torres de enfriamiento y ventilación industrial"),
            ("PUMPS", "Bombas y Válvulas", "Equipos de bombeo hidráulico y flujo"),
            ("FORKLIFT", "Montacargas y Vehículos", "Vehículos de transporte y carga interna"),
        ]

        cat_map: dict[str, Category] = {}
        for code, name, desc in categories_data:
            cat = Category(
                company_id=company.id,
                code=code,
                name=name,
                description=desc,
            )
            session.add(cat)
            cat_map[code] = cat

        await session.flush()

        # 5. Equipment Assets
        now = datetime.now(timezone.utc)
        equipment_data = [
            ("MAC-001", "Haas VF-2SS", "Haas Automation", "VF-2SS", "SN-849201", "Taller de Mecanizado - Celda 1", "CNC", EquipmentStatus.ACTIVE, Criticality.HIGH),
            ("CNV-102", "Banda Transportadora Principal C2", "FlexLink", "X45", "SN-294819", "Línea de Ensamble A", "CONVEYOR", EquipmentStatus.MAINTENANCE, Criticality.HIGH),
            ("HVAC-004", "Torre de Enfriamiento Unidad 4", "Trane", "CTA-500", "SN-102938", "Terraza Sector Este", "HVAC", EquipmentStatus.OUT_OF_SERVICE, Criticality.MEDIUM),
            ("VEH-041", "Montacargas Eléctrico F-01", "Toyota", "8FBE20", "SN-492018", "Almacén Central", "FORKLIFT", EquipmentStatus.ACTIVE, Criticality.MEDIUM),
            ("PMP-002", "Bomba de Alta Presión P-2", "Grundfos", "CRN 32-4", "SN-938201", "Sala de Calderas", "PUMPS", EquipmentStatus.DECOMMISSIONED, Criticality.LOW),
        ]

        eq_map: dict[str, Equipment] = {}
        for code, name, brand, model, sn, loc, cat_code, status, crit in equipment_data:
            eq = Equipment(
                company_id=company.id,
                category_id=cat_map[cat_code].id if cat_code in cat_map else None,
                code=code,
                name=name,
                brand=brand,
                model=model,
                serial_number=sn,
                location=loc,
                acquisition_date=now.date() - timedelta(days=365),
                status=status,
                criticality=crit,
            )
            session.add(eq)
            await session.flush()
            eq_map[code] = eq

            # Technical datasheet
            spec = TechnicalSpec(
                equipment_id=eq.id,
                manufacturer=brand,
                power="15 kW / 20 HP",
                voltage="440 V",
                current="32 A",
                capacity="2.5 Ton / h",
                weight="3500 kg",
                notes="Inspección trimestral de rodamientos requerida",
            )
            session.add(spec)

        await session.flush()

        # 6. Maintenance Types
        mtypes_data = [
            ("PREVENTIVE", "Mantenimiento Preventivo"),
            ("CORRECTIVE", "Mantenimiento Correctivo"),
            ("PREDICTIVE", "Mantenimiento Predictivo"),
            ("CALIBRATION", "Calibración e Inspección"),
        ]

        mtype_map: dict[str, MaintenanceType] = {}
        for code, name in mtypes_data:
            mt = MaintenanceType(code=code, name=name)
            session.add(mt)
            mtype_map[code] = mt

        await session.flush()

        # 7. Maintenance Plans & Calendar
        plan1 = MaintenancePlan(
            equipment_id=eq_map["MAC-001"].id,
            maintenance_type_id=mtype_map["PREVENTIVE"].id,
            frequency_days=30,
            description="Revisión mensual de husillo, lubricación centralizada y nivel de refrigerante",
            active=True,
        )
        session.add(plan1)
        await session.flush()

        cal1 = MaintenanceCalendar(
            plan_id=plan1.id,
            scheduled_date=now.date() + timedelta(days=5),
            status=CalendarStatus.PENDING,
        )
        cal2 = MaintenanceCalendar(
            plan_id=plan1.id,
            scheduled_date=now.date() - timedelta(days=10),
            status=CalendarStatus.OVERDUE,
        )
        session.add_all([cal1, cal2])

        # 8. Work Orders
        wo1 = WorkOrder(
            company_id=company.id,
            equipment_id=eq_map["MAC-001"].id,
            maintenance_type_id=mtype_map["PREVENTIVE"].id,
            technician_id=created_users["tecnico1@indmetal.com"].id,
            requester_id=created_users["jefe.taller@indmetal.com"].id,
            priority=Priority.HIGH,
            status=WorkOrderStatus.IN_PROGRESS,
            description="Reemplazo preventivo de filtros y verificación de alineación de ejes X/Y",
            scheduled_date=now.date() + timedelta(days=2),
        )
        wo2 = WorkOrder(
            company_id=company.id,
            equipment_id=eq_map["CNV-102"].id,
            maintenance_type_id=mtype_map["CORRECTIVE"].id,
            technician_id=created_users["tecnico1@indmetal.com"].id,
            requester_id=created_users["operario1@indmetal.com"].id,
            priority=Priority.CRITICAL,
            status=WorkOrderStatus.ASSIGNED,
            description="Sobrecalentamiento excesivo de motor principal y vibración anormal en banda",
            scheduled_date=now.date(),
        )
        wo3 = WorkOrder(
            company_id=company.id,
            equipment_id=eq_map["HVAC-004"].id,
            maintenance_type_id=mtype_map["CORRECTIVE"].id,
            requester_id=created_users["supervisor@indmetal.com"].id,
            priority=Priority.HIGH,
            status=WorkOrderStatus.OPEN,
            description="Fuga de refrigerante detectada en válvula de purga de la torre de enfriamiento",
            scheduled_date=now.date() + timedelta(days=1),
        )
        wo4 = WorkOrder(
            company_id=company.id,
            equipment_id=eq_map["VEH-041"].id,
            maintenance_type_id=mtype_map["PREVENTIVE"].id,
            technician_id=created_users["tecnico1@indmetal.com"].id,
            requester_id=created_users["jefe.taller@indmetal.com"].id,
            priority=Priority.LOW,
            status=WorkOrderStatus.COMPLETED,
            description="Inspección de bornes de batería, presión de neumáticos y sistema hidráulico",
            scheduled_date=now.date() - timedelta(days=3),
            completion_date=now.date() - timedelta(days=2),
        )

        session.add_all([wo1, wo2, wo3, wo4])
        await session.flush()

        # Add activities to work order 1
        act1 = WorkOrderActivity(
            order_id=wo1.id,
            description="Desconexión segura y bloqueo LOTO del equipo",
            completed=True,
        )
        act2 = WorkOrderActivity(
            order_id=wo1.id,
            description="Desmontaje y limpieza de filtros de recirculación",
            completed=True,
        )
        act3 = WorkOrderActivity(
            order_id=wo1.id,
            description="Calibración y verificación con comparador de carátula",
            completed=False,
        )
        session.add_all([act1, act2, act3])

        # 9. Incidents reported by operators/supervisors
        inc1 = Incident(
            company_id=company.id,
            equipment_id=eq_map["CNV-102"].id,
            reporter_id=created_users["operario1@indmetal.com"].id,
            urgency=Urgency.HIGH,
            status=IncidentStatus.IN_PROGRESS,
            description="La banda se detuvo intempestivamente durante el turno matutino con alarma de sobrecorriente",
            photo="https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80",
        )
        inc2 = Incident(
            company_id=company.id,
            equipment_id=eq_map["HVAC-004"].id,
            reporter_id=created_users["supervisor@indmetal.com"].id,
            urgency=Urgency.HIGH,
            status=IncidentStatus.OPEN,
            description="Ruido anormal y baja presión en retorno de circuito de enfriamiento",
        )
        session.add_all([inc1, inc2])

        await session.commit()
        print("Demo data seeded successfully!")


if __name__ == "__main__":
    asyncio.run(seed_demo_data())
