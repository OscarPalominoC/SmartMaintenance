"""System notification alerts service use cases."""

from datetime import UTC, date, datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.enums import CalendarStatus, EquipmentStatus
from app.models import User
from app.repositories.equipment import EquipmentRepository
from app.repositories.maintenance import MaintenanceCalendarRepository, MaintenancePlanRepository
from app.schemas import AlertRead


class AlertService:
    """Business operations for system maintenance alerts and notifications."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize AlertService.

        Args:
            session: Active database session.
        """
        self.session = session
        self.calendar = MaintenanceCalendarRepository(session)
        self.plans = MaintenancePlanRepository(session)
        self.equipment = EquipmentRepository(session)

    async def get_alerts(self, actor: User) -> list[AlertRead]:
        """
        Get in-app notification alerts for upcoming (next 7 days) or overdue maintenances.
        Excludes completed events and decommissioned equipment (HU-008, HU-009).

        Args:
            actor: Requesting user entity.

        Returns:
            List of AlertRead notification schemas.
        """
        return await self.for_company(actor.company_id)

    async def for_company(self, company_id: int, today: date | None = None) -> list[AlertRead]:
        """
        Overdue and upcoming (next 7 days) maintenances of one company, as of `today`.

        Args:
            company_id: Tenant whose calendar is read.
            today: Reference day (UTC today by default); the email digest passes its run day.

        Returns:
            List of AlertRead notification schemas.
        """
        cal_items = await self.calendar.list_by_company(company_id)
        plans_list = await self.plans.list_by_company(company_id)
        plans_map = {p.id: p for p in plans_list}

        equipment_list = await self.equipment.list_by_company(company_id)
        equipment_map = {e.id: e for e in equipment_list}

        today = today or datetime.now(UTC).date()
        upcoming_threshold = today + timedelta(days=7)

        alerts: list[AlertRead] = []

        for item in cal_items:
            if item.status in (CalendarStatus.COMPLETED, CalendarStatus.SKIPPED):
                continue

            plan = plans_map.get(item.plan_id)
            if not plan or not plan.active:
                continue

            eq = equipment_map.get(plan.equipment_id)
            if not eq or eq.status == EquipmentStatus.DECOMMISSIONED:
                continue

            if item.scheduled_date < today or item.status == CalendarStatus.OVERDUE:
                alerts.append(
                    AlertRead(
                        id=item.id,
                        title="Mantenimiento Vencido",
                        message=f"El mantenimiento programado para el equipo {eq.code} ({eq.name}) está vencido desde {item.scheduled_date}.",
                        type="OVERDUE",
                        scheduled_date=item.scheduled_date,
                        equipment_code=eq.code,
                        equipment_name=eq.name,
                    )
                )
            elif today <= item.scheduled_date <= upcoming_threshold:
                alerts.append(
                    AlertRead(
                        id=item.id,
                        title="Mantenimiento Próximo",
                        message=f"El mantenimiento programado para el equipo {eq.code} ({eq.name}) está próximo ({item.scheduled_date}).",
                        type="UPCOMING",
                        scheduled_date=item.scheduled_date,
                        equipment_code=eq.code,
                        equipment_name=eq.name,
                    )
                )

        return alerts
