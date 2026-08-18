"""Reports persistence repository."""

from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Report
from app.repositories.base import Repository


class ReportRepository(Repository[Report]):
    """Repository handling generated system reports."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize report repository.

        Args:
            session: Active database session.
        """
        super().__init__(session, Report)

    async def list_by_company(self, company_id: int) -> Sequence[Report]:
        """
        List reports generated for a tenant company.

        Args:
            company_id: Tenant company ID.

        Returns:
            Sequence of generated reports.
        """
        return (
            await self.session.scalars(
                select(Report).where(Report.company_id == company_id)
            )
        ).all()
