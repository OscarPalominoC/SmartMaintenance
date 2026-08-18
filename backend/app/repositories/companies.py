"""Company persistence repository."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Company
from app.repositories.base import Repository


class CompanyRepository(Repository[Company]):
    """Repository handling database operations for tenant companies."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize company repository.

        Args:
            session: Active database session.
        """
        super().__init__(session, Company)

    async def by_nit(self, nit: str) -> Company | None:
        """
        Find company by NIT tax identifier.

        Args:
            nit: Tax identification string.

        Returns:
            Company model instance or None.
        """
        return await self.session.scalar(select(Company).where(Company.nit == nit))
