"""Equipment incidents service use cases."""

from collections.abc import Sequence

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.enums import IncidentStatus
from app.models import Incident, User
from app.repositories.equipment import EquipmentRepository
from app.repositories.incidents import IncidentRepository
from app.schemas import IncidentCreate, IncidentUpdate


class IncidentService:
    """Business logic for equipment incident reporting and resolution."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize IncidentService.

        Args:
            session: Active database session.
        """
        self.session = session
        self.incidents = IncidentRepository(session)
        self.equipment = EquipmentRepository(session)

    async def create(self, payload: IncidentCreate, actor: User) -> Incident:
        """
        Report an equipment incident.

        Args:
            payload: Incident report payload.
            actor: Requesting user entity.

        Returns:
            Created Incident model entity.
        """
        eq = await self.equipment.get(payload.equipment_id)
        if not eq or eq.company_id != actor.company_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Equipment not found",
            )

        inc = Incident(
            company_id=actor.company_id,
            equipment_id=payload.equipment_id,
            reporter_id=actor.id,
            urgency=payload.urgency,
            status=IncidentStatus.OPEN,
            description=payload.description,
            photo=payload.photo,
        )
        await self.incidents.add(inc)
        await self.incidents.save()
        return await self.incidents.refresh(inc)

    async def list(self, actor: User) -> Sequence[Incident]:
        """
        List incidents for tenant company.

        Args:
            actor: Requesting user entity.

        Returns:
            Sequence of Incident entities.
        """
        return await self.incidents.list_by_company(actor.company_id)

    async def get(self, incident_id: int, actor: User) -> Incident:
        """
        Get incident by ID.

        Args:
            incident_id: Incident identifier.
            actor: Requesting user entity.

        Returns:
            Incident entity.
        """
        inc = await self.incidents.get(incident_id)
        if not inc or inc.company_id != actor.company_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Incident not found",
            )
        return inc

    async def update(
        self, incident_id: int, payload: IncidentUpdate, actor: User
    ) -> Incident:
        """
        Update incident urgency or status.

        Args:
            incident_id: Incident identifier.
            payload: Fields to update.
            actor: Requesting user entity.

        Returns:
            Updated Incident entity.
        """
        inc = await self.get(incident_id, actor)
        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(inc, field, value)
        await self.incidents.save()
        return await self.incidents.refresh(inc)
