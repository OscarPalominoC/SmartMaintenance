"""Equipment incident persistence repository."""

from collections.abc import Sequence
from datetime import datetime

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

    async def lock(self, incident_id: int) -> Incident | None:
        """Re-read an incident holding its row lock until the transaction ends (PostgreSQL)."""
        return await self.session.scalar(
            select(Incident)
            .where(Incident.id == incident_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )

    async def list_for_equipment(
        self,
        company_id: int,
        equipment_id: int,
        since: datetime | None = None,
        until: datetime | None = None,
    ) -> Sequence[Incident]:
        """Incidents of one equipment in a tenant, newest first, reported in [since, until)."""
        query = select(Incident).where(
            Incident.company_id == company_id, Incident.equipment_id == equipment_id
        )
        if since is not None:
            query = query.where(Incident.reported_at >= since)
        if until is not None:
            query = query.where(Incident.reported_at < until)
        query = query.order_by(Incident.reported_at.desc(), Incident.id.desc())
        return (await self.session.scalars(query)).all()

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
