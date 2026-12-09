"""Work order, checklist activity, evidence, and signature service use cases."""

from collections.abc import Sequence
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.enums import AuditAction, EquipmentStatus, WorkOrderStatus
from app.models import DigitalSignature, Evidence, User, WorkOrder, WorkOrderActivity
from app.repositories.equipment import EquipmentRepository
from app.repositories.users import UserRepository
from app.repositories.work_orders import (
    DigitalSignatureRepository,
    EvidenceRepository,
    WorkOrderActivityRepository,
    WorkOrderRepository,
)
from app.schemas import (
    ActivityCreate,
    ActivityUpdate,
    EvidenceCreate,
    SignatureCreate,
    WorkOrderCreate,
    WorkOrderUpdate,
)


class WorkOrderService:
    """Business operations for work order lifecycle, activities, evidences and signatures."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize WorkOrderService.

        Args:
            session: Active database session.
        """
        self.session = session
        self.orders = WorkOrderRepository(session)
        self.activities = WorkOrderActivityRepository(session)
        self.evidences = EvidenceRepository(session)
        self.signatures = DigitalSignatureRepository(session)
        self.equipment = EquipmentRepository(session)
        self.users = UserRepository(session)

    # --- Work Orders ---

    async def _validate_technician(self, technician_id: int, company_id: int) -> User:
        """Verify that user exists in company, is active, and possesses technician role."""
        tech = await self.users.get(technician_id)
        if not tech or tech.company_id != company_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Technician user not found in this company",
            )
        if not tech.active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot assign an inactive user as technician",
            )
        if tech.is_owner:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="El propietario/owner no puede ser asignado como técnico de mantenimiento",
            )

        from app.repositories.roles import RoleRepository
        roles = await RoleRepository(self.session).get_user_roles(tech.id)
        role_codes = {r.code for r in roles}
        is_valid = (
            bool(role_codes.intersection({"FIELD_TECHNICIAN", "TECH", "WORKSHOP_MANAGER", "SUPERVISOR"}))
            or any("TECH" in c for c in role_codes)
        )
        if not is_valid and roles:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The selected user does not have a maintenance technician role",
            )
        return tech

    async def create(self, payload: WorkOrderCreate, actor: User) -> WorkOrder:
        """
        Create a new work order.

        Args:
            payload: Work order creation details.
            actor: Requesting user entity.

        Returns:
            Created WorkOrder model.
        """
        eq = await self.equipment.get(payload.equipment_id)
        if not eq or eq.company_id != actor.company_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Equipment not found",
            )
        if eq.status == EquipmentStatus.DECOMMISSIONED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Decommissioned equipment cannot receive new work orders",
            )
        if payload.technician_id:
            await self._validate_technician(payload.technician_id, actor.company_id)
        if payload.maintenance_type_id is not None:
            from app.repositories.maintenance import MaintenanceTypeRepository

            visible = await MaintenanceTypeRepository(self.session).get_visible(
                payload.maintenance_type_id, actor.company_id
            )
            if visible is None:  # another tenant's type (C-19)
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Maintenance type not found")

        initial_status = (
            WorkOrderStatus.ASSIGNED
            if payload.technician_id
            else WorkOrderStatus.OPEN
        )

        order = WorkOrder(
            company_id=actor.company_id,
            equipment_id=payload.equipment_id,
            maintenance_type_id=payload.maintenance_type_id,
            technician_id=payload.technician_id,
            requester_id=actor.id,
            priority=payload.priority,
            status=initial_status,
            description=payload.description,
            notes=payload.notes,
            estimated_hours=payload.estimated_hours,
            scheduled_date=payload.scheduled_date,
            start_date=payload.start_date,
            completion_date=payload.completion_date,
        )
        await self.orders.add(order)
        await self.orders.save()
        return await self.orders.refresh(order)

    async def list(self, actor: User) -> Sequence[WorkOrder]:
        """
        List work orders for actor's tenant company.

        Args:
            actor: Requesting user entity.

        Returns:
            Sequence of WorkOrder entities.
        """
        return await self.orders.list_by_company(actor.company_id)

    async def get(self, order_id: int, actor: User) -> WorkOrder:
        """
        Get work order by ID.

        Args:
            order_id: Work order identifier.
            actor: Requesting user entity.

        Returns:
            WorkOrder model.
        """
        order = await self.orders.get(order_id)
        if not order or order.company_id != actor.company_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Work order not found",
            )
        return order

    async def update(
        self, order_id: int, payload: WorkOrderUpdate, actor: User, ip: str | None = None
    ) -> WorkOrder:
        """
        Update work order details and state transitions.

        Args:
            order_id: Work order identifier.
            payload: Fields to update.
            actor: Requesting user entity.

        Returns:
            Updated WorkOrder entity.
        """
        order = await self.get(order_id, actor)
        previous_status = order.status

        if payload.technician_id:
            await self._validate_technician(payload.technician_id, actor.company_id)
            if order.status == WorkOrderStatus.OPEN and not payload.status:
                order.status = WorkOrderStatus.ASSIGNED

        if payload.status:
            if payload.status == WorkOrderStatus.IN_PROGRESS and not order.start_date:
                order.start_date = datetime.now(UTC)
            elif payload.status == WorkOrderStatus.COMPLETED and not order.completion_date:
                order.completion_date = datetime.now(UTC)

        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(order, field, value)

        if order.status != previous_status:
            from app.services.audit import AuditService

            await AuditService(self.session).record(
                actor, "ordenes_trabajo", order.id, AuditAction.STATUS_CHANGE, ip=ip,
                details=f"{previous_status} -> {order.status}",
            )
        await self.orders.save()
        return await self.orders.refresh(order)

    # --- Checklist Activities ---

    async def add_activity(
        self, order_id: int, payload: ActivityCreate, actor: User
    ) -> WorkOrderActivity:
        """
        Add a checklist activity item to a work order.

        Args:
            order_id: Target work order ID.
            payload: Activity description payload.
            actor: Requesting user entity.

        Returns:
            Created WorkOrderActivity model.
        """
        order = await self.get(order_id, actor)
        activity = WorkOrderActivity(
            order_id=order.id,
            description=payload.description,
            completed=False,
        )
        await self.activities.add(activity)
        await self.activities.save()
        return await self.activities.refresh(activity)

    async def list_activities(
        self, order_id: int, actor: User
    ) -> Sequence[WorkOrderActivity]:
        """
        List checklist activities for a work order.

        Args:
            order_id: Target work order ID.
            actor: Requesting user entity.

        Returns:
            Sequence of WorkOrderActivity items.
        """
        await self.get(order_id, actor)
        return await self.activities.list_by_order(order_id)

    async def update_activity(
        self,
        order_id: int,
        activity_id: int,
        payload: ActivityUpdate,
        actor: User,
    ) -> WorkOrderActivity:
        """
        Update activity status or description.

        Args:
            order_id: Work order ID.
            activity_id: Activity ID.
            payload: Updates payload.
            actor: Requesting user entity.

        Returns:
            Updated WorkOrderActivity entity.
        """
        await self.get(order_id, actor)
        act = await self.activities.get(activity_id)
        if not act or act.order_id != order_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Activity not found",
            )
        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(act, field, value)
        if payload.completed is True and not act.date:
            act.date = datetime.now(UTC)
        await self.activities.save()
        return await self.activities.refresh(act)

    # --- Evidences ---

    async def add_evidence(
        self, order_id: int, payload: EvidenceCreate, actor: User
    ) -> Evidence:
        """
        Attach photographic/file evidence record to a work order.

        Args:
            order_id: Target work order ID.
            payload: File attachment details.
            actor: Requesting user entity.

        Returns:
            Created Evidence record.
        """
        order = await self.get(order_id, actor)

        file_data = payload.file_path.strip() if payload.file_path else ""
        if not file_data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Evidence file path or data is required",
            )

        if file_data.startswith("data:"):
            header, _, encoded = file_data.partition(",")
            if not any(header.startswith(f"data:{mime}") for mime in ("image/jpeg", "image/png", "image/webp", "image/jpg", "application/pdf")):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid file format. Allowed formats: JPEG, PNG, WebP, PDF",
                )
            approx_bytes = len(encoded) * 3 / 4
            if approx_bytes > 2 * 1024 * 1024:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Evidence file exceeds maximum allowed size of 2MB",
                )
        elif not (file_data.startswith("http://") or file_data.startswith("https://") or file_data.startswith("/") or any(file_data.lower().endswith(ext) for ext in (".jpg", ".jpeg", ".png", ".webp", ".pdf"))):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid evidence file reference or extension",
            )

        ev = Evidence(
            order_id=order.id,
            user_id=actor.id,
            file_path=payload.file_path,
            description=payload.description,
        )
        await self.evidences.add(ev)
        await self.evidences.save()
        return await self.evidences.refresh(ev)

    async def list_evidences(self, order_id: int, actor: User) -> Sequence[Evidence]:
        """
        List attached evidence records for a work order.

        Args:
            order_id: Target work order ID.
            actor: Requesting user entity.

        Returns:
            Sequence of Evidence records.
        """
        await self.get(order_id, actor)
        return await self.evidences.list_by_order(order_id)

    async def delete_evidence(
        self, order_id: int, evidence_id: int, actor: User
    ) -> None:
        """
        Remove evidence record.

        Args:
            order_id: Work order ID.
            evidence_id: Evidence ID.
            actor: Requesting user entity.
        """
        await self.get(order_id, actor)
        ev = await self.evidences.get(evidence_id)
        if not ev or ev.order_id != order_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Evidence record not found",
            )
        await self.evidences.delete(ev)
        await self.evidences.save()

    # --- Digital Signatures ---

    async def add_signature(
        self, order_id: int, payload: SignatureCreate, actor: User
    ) -> DigitalSignature:
        """
        Register a digital signature for a work order.

        Args:
            order_id: Target work order ID.
            payload: Digital signature payload.
            actor: Requesting user entity.

        Returns:
            Created DigitalSignature entity.
        """
        order = await self.get(order_id, actor)
        sig = DigitalSignature(
            order_id=order.id,
            user_id=actor.id,
            type=payload.type,
            signature=payload.signature,
        )
        await self.signatures.add(sig)
        await self.signatures.save()
        return await self.signatures.refresh(sig)

    async def list_signatures(
        self, order_id: int, actor: User
    ) -> Sequence[DigitalSignature]:
        """
        List captured digital signatures for a work order.

        Args:
            order_id: Target work order ID.
            actor: Requesting user entity.

        Returns:
            Sequence of DigitalSignature records.
        """
        await self.get(order_id, actor)
        return await self.signatures.list_by_order(order_id)
