"""Equipment incident persistence repository."""

from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Incident
from app.repositories.base import Repository


class IncidentRepository(Repository[Incident]):
    """Repository handling equipment incidents."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize incident repository.

        Args:
            session: Active database session.
        """
        super().__init__(session, Incident)

    async def list_by_company(self, company_id: int) -> Sequence[Incident]:
        """
        List incidents reported in a tenant company.

        Args:
            company_id: Tenant company ID.

        Returns:
            Sequence of incident models.
        """
        return (
            await self.session.scalars(
                select(Incident).where(Incident.company_id == company_id)
            )
        ).all()
