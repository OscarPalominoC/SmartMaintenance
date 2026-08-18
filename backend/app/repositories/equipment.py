"""Equipment persistence repository."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Equipment
from app.repositories.base import Repository


class EquipmentRepository(Repository[Equipment]):
    """Repository handling database operations for physical equipment assets."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize equipment repository.

        Args:
            session: Active database session.
        """
        super().__init__(session, Equipment)

    async def by_code(self, company_id: int, code: str) -> Equipment | None:
        """
        Find equipment asset by code within tenant company.

        Args:
            company_id: Tenant ID.
            code: Equipment asset code.

        Returns:
            Equipment instance or None.
        """
        return await self.session.scalar(
            select(Equipment).where(
                Equipment.company_id == company_id, Equipment.code == code
            )
        )
