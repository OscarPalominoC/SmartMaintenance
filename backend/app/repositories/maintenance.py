"""Maintenance types, plans, and calendar persistence repository."""

from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Equipment, MaintenanceCalendar, MaintenancePlan, MaintenanceType
from app.repositories.base import Repository


class MaintenanceTypeRepository(Repository[MaintenanceType]):
    """Repository handling maintenance types catalog."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize maintenance type repository.

        Args:
            session: Active database session.
        """
        super().__init__(session, MaintenanceType)

    async def by_code(self, code: str) -> MaintenanceType | None:
        """
        Find maintenance type by code.

        Args:
            code: Maintenance type code.

        Returns:
            MaintenanceType instance or None.
        """
        return await self.session.scalar(
            select(MaintenanceType).where(MaintenanceType.code == code)
        )

    async def list_all(self) -> Sequence[MaintenanceType]:
        """
        List all maintenance types catalog entries.

        Returns:
            Sequence of maintenance types.
        """
        return (await self.session.scalars(select(MaintenanceType))).all()


class MaintenancePlanRepository(Repository[MaintenancePlan]):
    """Repository handling recurring maintenance plans."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize maintenance plan repository.

        Args:
            session: Active database session.
        """
        super().__init__(session, MaintenancePlan)

    async def list_by_equipment(self, equipment_id: int) -> Sequence[MaintenancePlan]:
        """
        List maintenance plans for a specific equipment asset.

        Args:
            equipment_id: Equipment identifier.

        Returns:
            Sequence of maintenance plans.
        """
        return (
            await self.session.scalars(
                select(MaintenancePlan).where(MaintenancePlan.equipment_id == equipment_id)
            )
        ).all()

    async def list_by_company(self, company_id: int) -> Sequence[MaintenancePlan]:
        """
        List maintenance plans belonging to a tenant company.

        Args:
            company_id: Tenant company ID.

        Returns:
            Sequence of maintenance plans.
        """
        stmt = (
            select(MaintenancePlan)
            .join(Equipment, MaintenancePlan.equipment_id == Equipment.id)
            .where(Equipment.company_id == company_id)
        )
        return (await self.session.scalars(stmt)).all()


class MaintenanceCalendarRepository(Repository[MaintenanceCalendar]):
    """Repository handling calendar scheduled maintenance occurrences."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize maintenance calendar repository.

        Args:
            session: Active database session.
        """
        super().__init__(session, MaintenanceCalendar)

    async def list_by_plan(self, plan_id: int) -> Sequence[MaintenanceCalendar]:
        """
        List scheduled calendar entries for a plan.

        Args:
            plan_id: Maintenance plan ID.

        Returns:
            Sequence of calendar entries.
        """
        return (
            await self.session.scalars(
                select(MaintenanceCalendar).where(MaintenanceCalendar.plan_id == plan_id)
            )
        ).all()

    async def list_by_company(self, company_id: int) -> Sequence[MaintenanceCalendar]:
        """
        List calendar items belonging to a tenant company.

        Args:
            company_id: Tenant company ID.

        Returns:
            Sequence of calendar entries.
        """
        stmt = (
            select(MaintenanceCalendar)
            .join(MaintenancePlan, MaintenanceCalendar.plan_id == MaintenancePlan.id)
            .join(Equipment, MaintenancePlan.equipment_id == Equipment.id)
            .where(Equipment.company_id == company_id)
        )
        return (await self.session.scalars(stmt)).all()
