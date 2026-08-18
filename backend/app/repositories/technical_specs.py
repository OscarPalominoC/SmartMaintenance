"""Technical specs persistence repository."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import TechnicalSpec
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
