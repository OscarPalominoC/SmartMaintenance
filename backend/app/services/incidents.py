"""Equipment incidents service use cases."""

from collections.abc import Callable, Sequence
from dataclasses import dataclass

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.pagination import PageParams
from app.enums import IncidentStatus, Priority
from app.models import Incident, User, WorkOrder
from app.repositories.equipment import EquipmentRepository
from app.repositories.incidents import IncidentRepository
from app.schemas import IncidentConvertRequest, IncidentCreate, IncidentUpdate, WorkOrderCreate


def _default_work_order_url(order_id: int) -> str:
    return f"/api/v1/work-orders/{order_id}"


@dataclass(frozen=True)
class Conversion:
    """The closed incident and the work order it became (C-29)."""

    incident: Incident
    work_order: WorkOrder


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

    async def page(self, actor: User, params: PageParams) -> tuple[Sequence[Incident], int]:
        """One page of the tenant's records, newest first, and their total (C-24)."""
        return await self.incidents.page_by_company(actor.company_id, params.offset, params.size)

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

    async def convert(
        self, incident_id: int, payload: IncidentConvertRequest | None, actor: User,
        work_order_url: Callable[[int], str] | None = None,
    ) -> Conversion:
        """
        Turn an incident into a work order and close it, in one transaction (C-29). The
        incident row is locked, so two attempts cannot both create an order: the second
        one gets 409 naming the existing order, with its address (`work_order_url`, which
        the router builds with the public prefix) in Location.
        """
        from app.services.work_orders import WorkOrderService

        await self.get(incident_id, actor)  # 404 for another company's incident
        incident = await self.incidents.lock(incident_id)
        if incident is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")
        if incident.work_order_id is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"The incident was already converted into work order #{incident.work_order_id}",
                headers={"Location": (work_order_url or _default_work_order_url)(incident.work_order_id)},
            )
        if incident.status == IncidentStatus.CLOSED:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail="A closed incident is not converted"
            )
        details = payload or IncidentConvertRequest()
        orders = WorkOrderService(self.session)
        order = await orders.prepare(
            WorkOrderCreate(
                equipment_id=incident.equipment_id,
                technician_id=details.technician_id,
                maintenance_type_id=details.maintenance_type_id,
                # Urgency values (LOW/MEDIUM/HIGH) are a subset of the priorities.
                priority=Priority(incident.urgency.value),
                description=f"[Incidente #{incident.id}] {incident.description or ''}".strip(),
                notes=f"Generada desde el incidente #{incident.id}",
            ),
            actor,
        )
        try:
            self.session.add(order)
            await self.session.flush()
            incident.work_order_id = order.id
            incident.status = IncidentStatus.CLOSED
            await self.session.commit()
        except BaseException:
            await self.session.rollback()
            raise
        await self.session.refresh(order)
        await self.session.refresh(incident)
        return Conversion(incident, order)
