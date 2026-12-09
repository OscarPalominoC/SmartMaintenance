"""Work order, checklist activity, evidence, and signature service use cases."""

import asyncio
from collections.abc import Sequence
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.enums import AuditAction, EquipmentStatus, EvidenceStage, WorkOrderStatus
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
    SignatureCreate,
    WorkOrderCreate,
    WorkOrderUpdate,
)

# C-15: 1 to 10 photos per stage (start and end).
MAX_EVIDENCES_PER_STAGE = 10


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

        if payload.status == WorkOrderStatus.IN_REVIEW and order.status != WorkOrderStatus.IN_REVIEW:
            # Hold the row: uploads and deletes of evidences wait, so the count stays true.
            await self.orders.lock(order.id)
            technician_id = (
                payload.technician_id if "technician_id" in payload.model_fields_set else order.technician_id
            )
            if order.technician_id != actor.id or technician_id != actor.id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Only the assigned technician can request review",
                )
            counts = await self.evidences.count_by_stage(order.id)
            if not counts[EvidenceStage.BEFORE] or not counts[EvidenceStage.AFTER]:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Upload at least one start photo and one end photo before requesting review",
                )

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

    async def add_evidences(
        self, order_id: int, stage: EvidenceStage, uploads: Sequence[bytes], actor: User
    ) -> Sequence[Evidence]:
        """
        Store start/end photos of a work order as WebP (C-15). All or nothing: one
        invalid photo, or more than 10 for the stage, rejects the whole upload.

        Only the assigned technician uploads, while the order is IN_PROGRESS.
        """
        from app.core.config import get_settings
        from app.services import evidence_files
        from app.services.images import InvalidImageError, to_webp

        order = await self.get(order_id, actor)
        if order.technician_id != actor.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the assigned technician can upload evidences",
            )
        if order.status != WorkOrderStatus.IN_PROGRESS:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Evidences can only be uploaded while the work order is in progress",
            )
        if not uploads:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Attach at least one photo")
        existing = (await self.evidences.count_by_stage(order.id))[stage]
        if existing + len(uploads) > MAX_EVIDENCES_PER_STAGE:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"At most {MAX_EVIDENCES_PER_STAGE} photos per stage ({existing} already uploaded)",
            )

        settings = get_settings()
        processed = []
        for index, data in enumerate(uploads, start=1):
            if len(data) > settings.evidence_max_bytes:
                raise HTTPException(
                    status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                    detail=f"Photo {index} exceeds {settings.evidence_max_bytes // (1024 * 1024)} MB",
                )
            try:
                # CPU-bound decoding and encoding run off the event loop.
                processed.append(
                    await asyncio.to_thread(
                        to_webp, data, max_side=settings.image_max_side, quality=settings.webp_quality
                    )
                )
            except InvalidImageError as error:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=f"Photo {index}: {error}"
                ) from error

        written: list[str] = []
        try:
            # Concurrent uploads to the same order wait here, then count again: the
            # 10-per-stage limit and the IN_PROGRESS state hold at commit time.
            locked = await self.orders.lock(order.id)
            if locked is not None and locked.technician_id != actor.id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Only the assigned technician can upload evidences",
                )
            if locked is None or locked.status != WorkOrderStatus.IN_PROGRESS:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Evidences can only be uploaded while the work order is in progress",
                )
            existing = (await self.evidences.count_by_stage(order.id))[stage]
            if existing + len(processed) > MAX_EVIDENCES_PER_STAGE:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail=f"At most {MAX_EVIDENCES_PER_STAGE} photos per stage ({existing} already uploaded)",
                )
            evidences: list[Evidence] = []
            for image in processed:
                relative = await asyncio.to_thread(evidence_files.save, actor.company_id, image.data)
                written.append(relative)
                evidence = Evidence(
                    order_id=order.id, user_id=actor.id, file_path=relative, stage=stage,
                    mime=image.mime, size_bytes=image.size_bytes, sha256=image.sha256,
                    width=image.width, height=image.height,
                )
                await self.evidences.add(evidence)
                evidences.append(evidence)
            await self.evidences.save()
        except BaseException:
            await self.session.rollback()
            for relative in written:  # no orphan files when the database refuses the rows
                evidence_files.delete(relative)
            raise
        return [await self.evidences.refresh(evidence) for evidence in evidences]

    async def get_evidence_file(self, evidence_id: int, actor: User) -> tuple[bytes, str]:
        """Bytes and MIME of an evidence of the actor's company (another company: 404)."""
        from app.services import evidence_files

        evidence = await self.evidences.get(evidence_id)
        if evidence is not None:
            order = await self.orders.get(evidence.order_id)
            if order is not None and order.company_id == actor.company_id:
                content = evidence_files.read(evidence.file_path)
                if content is not None:
                    return content
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence record not found")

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
        order = await self.get(order_id, actor)
        ev = await self.evidences.get(evidence_id)
        if not ev or ev.order_id != order_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Evidence record not found",
            )
        locked = await self.orders.lock(order.id)  # a concurrent review request waits
        if locked is None or locked.status != WorkOrderStatus.IN_PROGRESS:
            # Once review is requested the start/end photos are the record of the work.
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Evidences can only be deleted while the work order is in progress",
            )
        from app.services import evidence_files

        stored = ev.file_path
        await self.evidences.delete(ev)
        await self.evidences.save()
        evidence_files.delete(stored)  # after the commit: a failed delete keeps the file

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
