"""Maintenance types, plans, and calendar persistence repository."""

from collections.abc import Sequence

from sqlalchemy import ColumnElement, func, or_, select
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

    async def global_by_code(self, code: str) -> MaintenanceType | None:
        """Find a global (every tenant's) maintenance type by code, ignoring case."""
        return await self.session.scalar(
            select(MaintenanceType).where(
                func.upper(MaintenanceType.code) == code.strip().upper(), MaintenanceType.company_id.is_(None)
            )
        )

    @staticmethod
    def _visible_to(company_id: int) -> ColumnElement[bool]:
        """Global types plus the company's own (C-19)."""
        return or_(MaintenanceType.company_id.is_(None), MaintenanceType.company_id == company_id)

    async def list_visible(self, company_id: int) -> Sequence[MaintenanceType]:
        """List the global types and the company's own, global first."""
        stmt = (
            select(MaintenanceType)
            .where(self._visible_to(company_id))
            .order_by(MaintenanceType.company_id.is_not(None), MaintenanceType.id)
        )
        return (await self.session.scalars(stmt)).all()

    async def get_visible(self, type_id: int, company_id: int) -> MaintenanceType | None:
        """A type the company may use (global or its own), or None (another tenant's: 404)."""
        return await self.session.scalar(
            select(MaintenanceType).where(MaintenanceType.id == type_id, self._visible_to(company_id))
        )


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
