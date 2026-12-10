"""Maintenance catalog, plans, and calendar use cases."""

from collections.abc import Sequence
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.enums import CalendarStatus, EquipmentStatus

# Occurrences that no longer change from the calendar (C-44, C-45).
_CLOSED_OCCURRENCES = frozenset({CalendarStatus.COMPLETED, CalendarStatus.SKIPPED})
from app.models import MaintenanceCalendar, MaintenancePlan, MaintenanceType, User
from app.repositories.equipment import EquipmentRepository
from app.repositories.maintenance import (
    MaintenanceCalendarRepository,
    MaintenancePlanRepository,
    MaintenanceTypeRepository,
)
from app.schemas import (
    MaintenanceCalendarCreate,
    MaintenanceCalendarUpdate,
    MaintenancePlanCreate,
    MaintenancePlanUpdate,
    MaintenanceTypeCreate,
)

DEFAULT_MAINTENANCE_TYPES: tuple[tuple[str, str], ...] = (
    ("PREVENTIVE", "Preventive"),
    ("CORRECTIVE", "Corrective"),
    ("SCHEDULED", "Scheduled"),
)


class MaintenanceService:
    """Business operations for maintenance types, plans, and calendar."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize MaintenanceService.

        Args:
            session: Active database session.
        """
        self.session = session
        self.types = MaintenanceTypeRepository(session)
        self.plans = MaintenancePlanRepository(session)
        self.calendar = MaintenanceCalendarRepository(session)
        self.equipment = EquipmentRepository(session)

    # --- Maintenance Types Catalog ---

    async def ensure_default_types(self) -> None:
        """
        Seed the base maintenance types catalog if missing (idempotent).

        Replaces the INSERT that used to run from `Database SmartMaintenance.sql`
        as a Docker init script, so fresh databases built by `create_all` get it too.
        """
        for code, name in DEFAULT_MAINTENANCE_TYPES:
            if await self.types.global_by_code(code) is not None:
                continue
            try:
                # SAVEPOINT: a concurrent worker may insert the same code first.
                async with self.session.begin_nested():
                    await self.types.add(MaintenanceType(code=code, name=name))
            except IntegrityError:
                continue  # already seeded by another process

    async def create_type(self, payload: MaintenanceTypeCreate, actor: User) -> MaintenanceType:
        """
        Create a maintenance type owned by the actor's company (C-19).

        Args:
            payload: Maintenance type creation data.
            actor: Authenticated user; the type belongs to their company.

        Returns:
            Created MaintenanceType entity.
        """
        if await self.types.global_by_code(payload.code) is not None:
            # A tenant type must not shadow a global code (ambiguous in reports and forms).
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Maintenance type code already exists",
            )
        m_type = MaintenanceType(code=payload.code, name=payload.name, company_id=actor.company_id)
        try:
            await self.types.add(m_type)
            await self.types.save()
        except IntegrityError as error:
            await self.session.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Maintenance type code already exists",
            ) from error
        return await self.types.refresh(m_type)

    async def list_types(self, actor: User) -> Sequence[MaintenanceType]:
        """
        List the maintenance types the actor's company can use: global and its own.

        Returns:
            Sequence of MaintenanceType entities.
        """
        return await self.types.list_visible(actor.company_id)

    # --- Maintenance Plans ---

    async def create_plan(
        self, payload: MaintenancePlanCreate, actor: User
    ) -> MaintenancePlan:
        """
        Create a maintenance plan for equipment.

        Args:
            payload: Plan creation payload.
            actor: Requesting user entity.

        Returns:
            Created MaintenancePlan entity.
        """
        eq = await self.equipment.get(payload.equipment_id)
        if not eq or eq.company_id != actor.company_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Equipment not found",
            )
        if eq.status == EquipmentStatus.DECOMMISSIONED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Decommissioned equipment cannot receive new maintenance plans",
            )
        m_type = await self.types.get_visible(payload.maintenance_type_id, actor.company_id)
        if not m_type:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Maintenance type not found",
            )

        plan = MaintenancePlan(
            equipment_id=payload.equipment_id,
            maintenance_type_id=payload.maintenance_type_id,
            frequency_days=payload.frequency_days,
            description=payload.description,
            active=True,
        )
        await self.plans.add(plan)
        await self.plans.save()
        return await self.plans.refresh(plan)

    async def list_plans(self, actor: User) -> Sequence[MaintenancePlan]:
        """
        List maintenance plans for tenant company.

        Args:
            actor: Requesting user entity.

        Returns:
            Sequence of MaintenancePlan entities.
        """
        return await self.plans.list_by_company(actor.company_id)

    async def get_plan(self, plan_id: int, actor: User) -> MaintenancePlan:
        """
        Get maintenance plan by ID.

        Args:
            plan_id: Plan identifier.
            actor: Requesting user entity.

        Returns:
            MaintenancePlan entity.
        """
        plan = await self.plans.get(plan_id)
        if not plan:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Maintenance plan not found",
            )
        eq = await self.equipment.get(plan.equipment_id)
        if not eq or eq.company_id != actor.company_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Maintenance plan not found",
            )
        return plan

    async def update_plan(
        self, plan_id: int, payload: MaintenancePlanUpdate, actor: User
    ) -> MaintenancePlan:
        """
        Update maintenance plan attributes.

        Args:
            plan_id: Plan identifier.
            payload: Fields to update.
            actor: Requesting user entity.

        Returns:
            Updated MaintenancePlan entity.
        """
        plan = await self.get_plan(plan_id, actor)
        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(plan, field, value)
        await self.plans.save()
        return await self.plans.refresh(plan)

    # --- Maintenance Calendar ---

    async def schedule_calendar(
        self, payload: MaintenanceCalendarCreate, actor: User
    ) -> MaintenanceCalendar:
        """
        Schedule a calendar maintenance occurrence for a plan.

        Args:
            payload: Calendar schedule payload.
            actor: Requesting user entity.

        Returns:
            Created MaintenanceCalendar entry.
        """
        plan = await self.get_plan(payload.plan_id, actor)
        if await self.calendar.find(plan.id, payload.scheduled_date) is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The plan already has a maintenance scheduled on that date",
            )
        today = datetime.now(UTC).date()
        cal_status = (
            CalendarStatus.OVERDUE
            if payload.scheduled_date < today
            else CalendarStatus.PENDING
        )
        item = MaintenanceCalendar(
            plan_id=plan.id,
            scheduled_date=payload.scheduled_date,
            status=cal_status,
        )
        await self.calendar.add(item)
        try:
            await self.calendar.save()
        except IntegrityError as error:  # a concurrent request took the same day
            await self.session.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The plan already has a maintenance scheduled on that date",
            ) from error
        return await self.calendar.refresh(item)

    async def list_calendar(self, actor: User) -> Sequence[MaintenanceCalendar]:
        """
        List calendar scheduled occurrences for actor's tenant, updating overdue statuses.

        Args:
            actor: Requesting user entity.

        Returns:
            Sequence of MaintenanceCalendar entries.
        """
        items = await self.calendar.list_by_company(actor.company_id)
        today = datetime.now(UTC).date()
        dirty = False
        for item in items:
            if item.status == CalendarStatus.PENDING and item.scheduled_date < today:
                item.status = CalendarStatus.OVERDUE
                dirty = True
        if dirty:
            await self.calendar.save()
        return items

    async def update_calendar_status(
        self, calendar_id: int, payload: MaintenanceCalendarUpdate, actor: User
    ) -> MaintenanceCalendar:
        """
        Change a scheduled occurrence (C-44, C-45): reschedule it, mark it PENDING or
        OVERDUE, or skip it with a reason. COMPLETED only comes from approving the work
        order that executes it (C-28). Skips and reschedules are audited.

        Raises:
            HTTPException: 404 another company's occurrence; 409 COMPLETED requested, the
                occurrence is closed, a work order executes it, or the date is taken.
        """
        from app.enums import AuditAction
        from app.repositories.work_orders import WorkOrderRepository
        from app.services.audit import AuditService

        item = await self.calendar.get(calendar_id)
        if not item:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Calendar entry not found",
            )
        await self.get_plan(item.plan_id, actor)
        if payload.status == CalendarStatus.COMPLETED:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An occurrence is completed by approving the work order that executes it",
            )
        locked = await self.calendar.lock(item.id) or item
        if locked.status in _CLOSED_OCCURRENCES:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"A {locked.status} occurrence cannot change",
            )
        if await WorkOrderRepository(self.session).has_open_for_calendar(locked.id):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A work order executes this occurrence: cancel it first",
            )

        audit = AuditService(self.session)
        today = datetime.now(UTC).date()
        if payload.scheduled_date is not None and payload.scheduled_date != locked.scheduled_date:
            taken = await self.calendar.find(locked.plan_id, payload.scheduled_date)
            if taken is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="The plan already has a maintenance scheduled on that date",
                )
            previous = locked.scheduled_date
            locked.scheduled_date = payload.scheduled_date
            if payload.status is None:
                locked.status = CalendarStatus.OVERDUE if payload.scheduled_date < today else CalendarStatus.PENDING
            await audit.record(
                actor, "calendario_mantenimientos", locked.id, AuditAction.UPDATE,
                details=f"rescheduled {previous} -> {payload.scheduled_date}",
            )
        if payload.status is not None and payload.status != locked.status:
            previous_status = locked.status
            locked.status = payload.status
            if payload.status == CalendarStatus.SKIPPED:
                locked.skip_reason = payload.reason
            await audit.record(
                actor, "calendario_mantenimientos", locked.id, AuditAction.STATUS_CHANGE,
                details=f"{previous_status} -> {payload.status}" + (f": {payload.reason}" if payload.reason else ""),
            )
        try:
            await self.calendar.save()
        except IntegrityError as error:  # a concurrent request took the same day
            await self.session.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The plan already has a maintenance scheduled on that date",
            ) from error
        return await self.calendar.refresh(locked)
