"""Technical specs persistence repository."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Equipment, TechnicalSpec
from app.repositories.base import Repository


class TechnicalSpecRepository(Repository[TechnicalSpec]):
    """Repository handling database operations for equipment technical datasheets."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize technical spec repository.

        Args:
            session: Active database session.
        """
        super().__init__(session, TechnicalSpec)

    async def by_equipment_id(self, equipment_id: int) -> TechnicalSpec | None:
        """
        Find technical datasheet for an equipment asset.

        Args:
            equipment_id: Equipment identifier.

        Returns:
            TechnicalSpec instance or None.
        """
        return await self.session.scalar(
            select(TechnicalSpec).where(TechnicalSpec.equipment_id == equipment_id)
        )

    async def equipment_without_spec(self, company_id: int, codes: list[str]) -> list[tuple[int, str]]:
        """
        List the company's equipment with one of these codes that has no datasheet yet.

        Args:
            company_id: Tenant whose equipment is searched.
            codes: Equipment codes to consider.

        Returns:
            (equipment id, code) pairs.
        """
        rows = await self.session.execute(
            select(Equipment.id, Equipment.code)
            .outerjoin(TechnicalSpec, TechnicalSpec.equipment_id == Equipment.id)
            .where(
                Equipment.company_id == company_id,
                Equipment.code.in_(codes),
                TechnicalSpec.id.is_(None),
            )
        )
        return [(equipment_id, code) for equipment_id, code in rows.all()]
