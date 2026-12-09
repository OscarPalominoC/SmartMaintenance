"""Equipment business operations and technical datasheet use cases."""

from collections.abc import Sequence
from datetime import UTC, date, datetime, time, timedelta
from typing import Literal

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Equipment, TechnicalSpec, User
from app.repositories.categories import CategoryRepository
from app.repositories.equipment import EquipmentRepository
from app.repositories.technical_specs import TechnicalSpecRepository
from app.schemas import (
    EquipmentCreate,
    EquipmentHistoryEvent,
    EquipmentHistoryRead,
    EquipmentRead,
    EquipmentUpdate,
    IncidentRead,
    TechnicalSpecCreate,
    TechnicalSpecRead,
    TechnicalSpecUpdate,
    WorkOrderRead,
)


class EquipmentService:
    """Tenant-safe use cases for equipment assets and datasheets."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize EquipmentService.

        Args:
            session: Active database session.
        """
        self.session = session
        self.equipment = EquipmentRepository(session)
        self.categories = CategoryRepository(session)
        self.specs = TechnicalSpecRepository(session)

    async def create(self, payload: EquipmentCreate, actor: User) -> Equipment:
        """
        Create equipment asset in actor's company.

        Args:
            payload: Equipment registration details.
            actor: Requesting user entity.

        Returns:
            Created Equipment entity.
        """
        if payload.category_id is not None:
            category = await self.categories.get(payload.category_id)
            if not category or category.company_id != actor.company_id:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Category not found",
                )
        entity = Equipment(company_id=actor.company_id, **payload.model_dump())
        try:
            await self.equipment.add(entity)
            await self.equipment.save()
        except IntegrityError as error:
            await self.session.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Equipment code already exists",
            ) from error
        entity = await self.equipment.refresh(entity)

        from app.enums import AuditAction
        from app.services.audit import AuditService

        await AuditService(self.session).log_event(
            user_id=actor.id,
            table_name="equipos",
            record_id=entity.id,
            action=AuditAction.INSERT,
        )
        return entity

    async def list(self, actor: User) -> Sequence[Equipment]:
        """
        List equipment owned by actor's company.

        Args:
            actor: Requesting user entity.

        Returns:
            Sequence of Equipment entities.
        """
        return await self.equipment.list_by_company(actor.company_id)

    async def get(self, equipment_id: int, actor: User) -> Equipment:
        """
        Get equipment asset by ID.

        Args:
            equipment_id: Equipment asset ID.
            actor: Requesting user entity.

        Returns:
            Equipment entity.
        """
        entity = await self.equipment.get(equipment_id)
        if not entity or entity.company_id != actor.company_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Equipment not found",
            )
        return entity

    async def update(
        self, equipment_id: int, payload: EquipmentUpdate, actor: User
    ) -> Equipment:
        """
        Update equipment details or status.

        Args:
            equipment_id: Target equipment ID.
            payload: Fields to update.
            actor: Requesting user entity.

        Returns:
            Updated Equipment entity.
        """
        entity = await self.get(equipment_id, actor)
        if payload.category_id is not None:
            category = await self.categories.get(payload.category_id)
            if not category or category.company_id != actor.company_id:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Category not found",
                )
        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(entity, field, value)
        await self.equipment.save()
        return await self.equipment.refresh(entity)

    async def delete(self, equipment_id: int, actor: User) -> None:
        """
        Delete equipment asset.

        Args:
            equipment_id: Target equipment ID.
            actor: Requesting user entity.
        """
        entity = await self.get(equipment_id, actor)
        await self.equipment.delete(entity)
        await self.equipment.save()

    # --- Technical Specs (Fichas Técnicas) ---

    async def get_spec(self, equipment_id: int, actor: User) -> TechnicalSpec:
        """
        Get technical datasheet for equipment asset.

        Args:
            equipment_id: Equipment identifier.
            actor: Requesting user entity.

        Returns:
            TechnicalSpec model entity.
        """
        await self.get(equipment_id, actor)
        spec = await self.specs.by_equipment_id(equipment_id)
        if not spec:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Technical datasheet not found for this equipment",
            )
        return spec

    async def create_or_update_spec(
        self,
        equipment_id: int,
        payload: TechnicalSpecCreate | TechnicalSpecUpdate,
        actor: User,
    ) -> TechnicalSpec:
        """
        Create or update technical datasheet for equipment asset.

        Args:
            equipment_id: Equipment identifier.
            payload: Datasheet fields.
            actor: Requesting user entity.

        Returns:
            TechnicalSpec model entity.
        """
        await self.get(equipment_id, actor)
        spec = await self.specs.by_equipment_id(equipment_id)
        if not spec:
            spec = TechnicalSpec(equipment_id=equipment_id, **payload.model_dump())
            await self.specs.add(spec)
        else:
            for field, value in payload.model_dump(exclude_unset=True).items():
                setattr(spec, field, value)
        await self.specs.save()
        return await self.specs.refresh(spec)

    async def get_history(
        self,
        equipment_id: int,
        actor: User,
        date_from: date | None = None,
        date_to: date | None = None,
        kind: Literal["WORK_ORDER", "INCIDENT"] | None = None,
    ) -> EquipmentHistoryRead:
        """
        Timeline of an equipment's work orders and incidents, newest first (C-12).

        Args:
            equipment_id: Equipment identifier (404 when it belongs to another company).
            actor: Requesting user entity.
            date_from: First day included (UTC).
            date_to: Last day included (UTC).
            kind: Only work orders or only incidents.

        Returns:
            EquipmentHistoryRead with the plain lists and the merged timeline.
        """
        if date_from and date_to and date_from > date_to:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY, "date_from must not be after date_to"
            )
        equipment = await self.get(equipment_id, actor)
        spec = await self.specs.by_equipment_id(equipment_id)

        from app.repositories.incidents import IncidentRepository
        from app.repositories.work_orders import WorkOrderRepository

        since = datetime.combine(date_from, time.min, UTC) if date_from else None
        until = datetime.combine(date_to + timedelta(days=1), time.min, UTC) if date_to else None
        orders_repo = WorkOrderRepository(self.session)
        orders = (
            await orders_repo.list_for_equipment(actor.company_id, equipment_id, since, until)
            if kind != "INCIDENT"
            else []
        )
        incidents = (
            await IncidentRepository(self.session).list_for_equipment(
                actor.company_id, equipment_id, since, until
            )
            if kind != "WORK_ORDER"
            else []
        )
        order_ids = [o.id for o in orders]
        activities = await orders_repo.activity_counts(order_ids)
        evidences = await orders_repo.evidence_counts(order_ids)

        timeline = [
            EquipmentHistoryEvent(
                kind="WORK_ORDER",
                id=o.id,
                occurred_at=o.created_at,
                status=o.status.value,
                description=o.description,
                priority=o.priority.value if o.priority else None,
                activities_total=activities.get(o.id, (0, 0))[0],
                activities_completed=activities.get(o.id, (0, 0))[1],
                evidence_count=evidences.get(o.id, 0),
            )
            for o in orders
        ] + [
            EquipmentHistoryEvent(
                kind="INCIDENT",
                id=i.id,
                occurred_at=i.reported_at,
                status=i.status.value,
                description=i.description,
                priority=i.urgency.value if i.urgency else None,
            )
            for i in incidents
        ]
        timeline.sort(key=lambda e: (_as_utc(e.occurred_at), e.id), reverse=True)

        return EquipmentHistoryRead(
            equipment=EquipmentRead.model_validate(equipment),
            spec=TechnicalSpecRead.model_validate(spec) if spec else None,
            work_orders=[WorkOrderRead.model_validate(o) for o in orders],
            incidents=[IncidentRead.model_validate(i) for i in incidents],
            timeline=timeline,
        )



def _as_utc(moment: datetime) -> datetime:
    """SQLite returns naive datetimes (stored as UTC); PostgreSQL returns aware ones."""
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)
