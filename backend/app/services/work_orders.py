"""Work order, checklist activity, evidence, and signature service use cases."""

import asyncio
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.pagination import PageParams
from app.enums import (
    AuditAction,
    CalendarStatus,
    EquipmentStatus,
    EvidenceSource,
    EvidenceStage,
    ReviewDecision,
    SignatureType,
    WorkOrderStatus,
)
from app.models import (
    DigitalSignature,
    Evidence,
    MaintenanceCalendar,
    Notification,
    User,
    WorkOrder,
    WorkOrderActivity,
    WorkOrderReview,
)
from app.repositories.equipment import EquipmentRepository
from app.repositories.maintenance import MaintenanceCalendarRepository, MaintenancePlanRepository
from app.repositories.users import UserRepository
from app.repositories.work_orders import (
    DigitalSignatureRepository,
    EvidenceRepository,
    WorkOrderActivityRepository,
    WorkOrderRepository,
    WorkOrderReviewRepository,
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

# C-27: who decides a closure request, and who may see the approver's selfie.
REVIEWER_ROLES = ("SUPERVISOR", "WORKSHOP_MANAGER")
SELFIE_VIEWER_ROLES = frozenset({"ADMIN", "SUPERVISOR", "WORKSHOP_MANAGER"})

# Status changes a PATCH may make. IN_REVIEW and COMPLETED only come from
# /submit and /approve; COMPLETED and CANCELLED are final.
_PATCH_TRANSITIONS: dict[WorkOrderStatus, frozenset[WorkOrderStatus]] = {
    WorkOrderStatus.OPEN: frozenset({WorkOrderStatus.ASSIGNED, WorkOrderStatus.IN_PROGRESS, WorkOrderStatus.CANCELLED}),
    WorkOrderStatus.ASSIGNED: frozenset({WorkOrderStatus.OPEN, WorkOrderStatus.IN_PROGRESS, WorkOrderStatus.CANCELLED}),
    WorkOrderStatus.IN_PROGRESS: frozenset({WorkOrderStatus.ASSIGNED, WorkOrderStatus.CANCELLED}),
    WorkOrderStatus.IN_REVIEW: frozenset({WorkOrderStatus.CANCELLED}),
    WorkOrderStatus.COMPLETED: frozenset(),
    WorkOrderStatus.CANCELLED: frozenset(),
}


# Version of the privacy notice (/privacy in the app) the reviewer accepts before the selfie;
# change it together with the notice text so the audit shows which one was accepted.
PRIVACY_NOTICE_VERSION = "2026-12-09"

# PATCH may change the technician and the dates only while the work is under way.
_EXECUTION_STATUSES = frozenset({WorkOrderStatus.OPEN, WorkOrderStatus.ASSIGNED, WorkOrderStatus.IN_PROGRESS})
_EXECUTION_FIELDS = frozenset({"technician_id", "start_date", "completion_date"})

# Roles that plan and dispatch work (C-33): everyone else with WORK_ORDERS write, the
# field technician, only works on their own orders.
DISPATCHER_ROLES = frozenset({"SUPERVISOR", "WORKSHOP_MANAGER", "ADMIN"})
# Who may be assigned an order and execute it: field technicians and operators do the work;
# supervisors and workshop managers may take one themselves (never review their own).
EXECUTOR_ROLES = frozenset({"FIELD_TECHNICIAN", "OPERATOR", "TECH", "WORKSHOP_MANAGER", "SUPERVISOR"})
# What a technician may change on their own order: start it, and write notes.
_TECHNICIAN_FIELDS = frozenset({"status", "notes"})



def _age_minutes(taken_at: datetime | None, uploaded_at: datetime) -> int | None:
    """
    Minutes between the EXIF date and the upload. EXIF has no time zone: it is read
    as UTC, so the value is off by the device's UTC offset (a few hours), enough to
    flag a photo taken days before (C-40). Never negative.
    """
    if taken_at is None:
        return None
    return max(0, int((uploaded_at - taken_at).total_seconds() // 60))


def _same_value(current: object, new: object) -> bool:
    """Equal values, comparing datetimes as UTC (SQLite returns them naive)."""
    if isinstance(current, datetime) and isinstance(new, datetime):
        def as_utc(value: datetime) -> datetime:
            return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)
        return as_utc(current) == as_utc(new)
    return current == new


@dataclass(frozen=True)
class ClosureResult:
    """An approved order and the next preventive occurrence it scheduled (C-28)."""

    order: WorkOrder
    next_maintenance: MaintenanceCalendar | None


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
        self.reviews = WorkOrderReviewRepository(session)
        self.equipment = EquipmentRepository(session)
        self.users = UserRepository(session)
        self.calendar = MaintenanceCalendarRepository(session)
        self.plans = MaintenancePlanRepository(session)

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
            bool(role_codes.intersection(EXECUTOR_ROLES))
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
        order = await self.prepare(payload, actor)
        await self.orders.add(order)
        await self.orders.save()
        return await self.orders.refresh(order)

    async def prepare(self, payload: WorkOrderCreate, actor: User) -> WorkOrder:
        """
        Validate a new work order and build it without saving, so that a caller can add it
        to a larger transaction (C-29).
        """
        # Creating an order (also from an incident) is assigning work (C-33): field
        # technicians and operators execute what they are given, they do not create it.
        if not await self._is_dispatcher(actor):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only a supervisor, workshop manager, ADMIN or the owner creates work orders",
            )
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
        if payload.calendar_id is not None:
            await self._check_occurrence(payload.calendar_id, payload.equipment_id, actor.company_id)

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
            calendar_id=payload.calendar_id,
        )
        return order

    async def _check_occurrence(self, calendar_id: int, equipment_id: int, company_id: int) -> None:
        """A preventive occurrence of the tenant, for this equipment, pending and not taken (C-28)."""
        if await self.calendar.get_for_company(calendar_id, company_id) is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Maintenance occurrence not found")
        entry = await self.calendar.lock(calendar_id)  # serializes two orders for one occurrence
        plan = await self.plans.get(entry.plan_id) if entry else None
        if entry is None or plan is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Maintenance occurrence not found")
        if plan.equipment_id != equipment_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The maintenance occurrence belongs to another equipment",
            )
        if entry.status in (CalendarStatus.COMPLETED, CalendarStatus.SKIPPED):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail="The maintenance occurrence is already completed or skipped"
            )
        if await self.orders.has_open_for_calendar(calendar_id):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another work order already executes this maintenance occurrence",
            )

    async def _complete_occurrence(self, order: WorkOrder) -> MaintenanceCalendar | None:
        """
        Mark the order's occurrence as done and, for an active plan, schedule the next one at
        closing date + frequency (C-28). An existing occurrence on that day is reused.
        """
        if order.calendar_id is None or order.completion_date is None:
            return None
        entry = await self.calendar.lock(order.calendar_id)
        if entry is None:
            return None
        entry.status = CalendarStatus.COMPLETED
        plan = await self.plans.get(entry.plan_id)
        if plan is None or not plan.active or not plan.frequency_days:
            return None
        next_date = order.completion_date.astimezone(UTC).date() + timedelta(days=plan.frequency_days)
        existing = await self.calendar.find(plan.id, next_date)
        if existing is not None:
            return existing
        upcoming = MaintenanceCalendar(plan_id=plan.id, scheduled_date=next_date, status=CalendarStatus.PENDING)
        try:
            # A savepoint: another approval of the same plan may have taken that day meanwhile.
            async with self.session.begin_nested():
                self.session.add(upcoming)
        except IntegrityError:
            return await self.calendar.find(plan.id, next_date)
        return upcoming

    async def page(self, actor: User, params: PageParams) -> tuple[Sequence[WorkOrder], int]:
        """One page of the tenant's records, newest first, and their total (C-24)."""
        return await self.orders.page_by_company(actor.company_id, params.offset, params.size)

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
        self._ensure_editable(order)
        target = payload.status
        if target is not None and target != order.status:
            if target == WorkOrderStatus.IN_REVIEW:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Request review with POST /work-orders/{order.id}/submit",
                )
            if target == WorkOrderStatus.COMPLETED:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Only a reviewer closes a work order, with POST /work-orders/{order.id}/approve",
                )
        if not await self._is_dispatcher(actor):
            self._check_technician_update(order, payload, actor)
        if target is not None and target != order.status and target not in _PATCH_TRANSITIONS[order.status]:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"A work order cannot go from {order.status} to {target}",
            )

        locked_fields = {
            field for field in _EXECUTION_FIELDS.intersection(payload.model_fields_set)
            if not _same_value(getattr(order, field), getattr(payload, field))
        }
        if locked_fields and order.status not in _EXECUTION_STATUSES:
            # Reassigning an order under review would let its own technician approve it,
            # and moving its dates would skew MTTR: both only while the work is under way.
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"{', '.join(sorted(locked_fields))} cannot change while the work order is {order.status}",
            )

        if payload.technician_id:
            await self._validate_technician(payload.technician_id, actor.company_id)
            if order.status == WorkOrderStatus.OPEN and not payload.status:
                order.status = WorkOrderStatus.ASSIGNED

        if payload.status == WorkOrderStatus.IN_PROGRESS and not order.start_date:
            order.start_date = datetime.now(UTC)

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

    # --- Closure review (C-27) ---

    @staticmethod
    def _ensure_editable(order: WorkOrder) -> None:
        """A completed work order is the record of the work: read-only (409)."""
        if order.status == WorkOrderStatus.COMPLETED:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A completed work order is read-only",
            )

    async def _locked_in_review(self, order: WorkOrder) -> WorkOrder:
        """Hold the order row and check it still awaits a decision (409 otherwise)."""
        locked = await self.orders.lock(order.id)
        if locked is None or locked.status != WorkOrderStatus.IN_REVIEW:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The work order is not awaiting review",
            )
        return locked

    async def _require_reviewer(self, order: WorkOrder, actor: User) -> None:
        """Only an active SUPERVISOR or WORKSHOP_MANAGER, never the assigned technician."""
        from app.repositories.roles import RoleRepository

        codes = await RoleRepository(self.session).active_role_codes(actor.id)
        if not codes.intersection(REVIEWER_ROLES) or order.technician_id == actor.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only a supervisor or workshop manager other than the technician reviews this work order",
            )

    def _notify(self, order: WorkOrder, user_id: int, title: str, message: str, kind: str = "INFO") -> None:
        """In-app notification written in the same transaction as the decision."""
        self.session.add(
            Notification(company_id=order.company_id, user_id=user_id, title=title, message=message, type=kind, read=False)
        )

    async def _record_status(
        self, actor: User, order: WorkOrder, previous: WorkOrderStatus, ip: str | None, details: str,
        action: AuditAction = AuditAction.STATUS_CHANGE,
    ) -> None:
        from app.services.audit import AuditService

        await AuditService(self.session).record(
            actor, "ordenes_trabajo", order.id, action, ip=ip, details=f"{previous} -> {order.status}: {details}"
        )

    async def submit(self, order_id: int, signature: str, actor: User, ip: str | None = None) -> WorkOrder:
        """
        The assigned executor (field technician or operator) signs that the work is done:
        IN_PROGRESS -> IN_REVIEW, with at least one start and one end photo (C-15). The
        signature is stored as TECHNICIAN in the same transaction, so a refused request keeps
        none, and every new request after a rejection carries a new one. The reviewers of the
        company are notified.
        """
        order = await self.get(order_id, actor)
        if order.technician_id != actor.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the assigned technician can request review",
            )
        # Hold the row: uploads and deletes of evidences wait, so the count stays true.
        locked = await self.orders.lock(order.id)
        if locked is None or locked.status != WorkOrderStatus.IN_PROGRESS or locked.technician_id != actor.id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Only a work order in progress can be sent to review",
            )
        counts = await self.evidences.count_by_stage(order.id)
        if not counts[EvidenceStage.BEFORE] or not counts[EvidenceStage.AFTER]:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Upload at least one start photo and one end photo before requesting review",
            )
        from app.services.audit import AuditService

        sig = DigitalSignature(order_id=locked.id, user_id=actor.id, type=SignatureType.TECHNICIAN,
                               signature=signature)
        await self.signatures.add(sig)
        await self.session.flush()  # the audit entry points to the signature's own id
        await AuditService(self.session).record(
            actor, "firmas_digitales", sig.id, AuditAction.INSERT,
            details=f"TECHNICIAN signature on work order #{locked.id}: work done, review requested",
        )
        previous = locked.status
        locked.status = WorkOrderStatus.IN_REVIEW
        await self._record_status(actor, locked, previous, ip, "closure requested")
        for reviewer in await self.users.active_with_roles(locked.company_id, REVIEWER_ROLES):
            if reviewer.id != actor.id:
                self._notify(locked, reviewer.id, "Orden de trabajo para revisar",
                             f"La OT #{locked.id} espera tu revisión de cierre.", "WORK_ORDER_REVIEW")
        await self.orders.save()
        return await self.orders.refresh(locked)

    async def approve(
        self, order_id: int, signature_png: bytes, selfie: bytes, notes: str | None, actor: User,
        ip: str | None = None, user_agent: str | None = None, *, consent: bool = False,
    ) -> ClosureResult:
        """
        A reviewer accepts the closure with an on-screen signature and a selfie:
        IN_REVIEW -> COMPLETED, in one transaction (signature, selfie, review, audit).
        """
        from app.core.config import get_settings
        from app.services import evidence_files
        from app.services.images import InvalidImageError, signature_data_uri, to_webp

        order = await self.get(order_id, actor)
        await self._require_reviewer(order, actor)
        if order.status != WorkOrderStatus.IN_REVIEW:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="The work order is not awaiting review")
        if not consent:
            # The selfie is sensitive data (Ley 1581): no selfie without the reviewer's consent.
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Accept the selfie processing notice (consent=true) to approve with a selfie",
            )
        settings = get_settings()
        if len(selfie) > settings.evidence_max_bytes:
            raise HTTPException(status_code=status.HTTP_413_CONTENT_TOO_LARGE, detail="The selfie is too large")
        try:
            signature = signature_data_uri(signature_png)
        except InvalidImageError as error:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)) from error
        try:
            image = await asyncio.to_thread(
                to_webp, selfie, max_side=settings.image_max_side, quality=settings.webp_quality
            )
        except InvalidImageError as error:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=f"Selfie: {error}"
            ) from error

        stored: str | None = None
        try:
            locked = await self._locked_in_review(order)
            stored = await asyncio.to_thread(evidence_files.save, actor.company_id, image.data, subdir="selfies")
            upcoming = await self._close(locked, actor, signature, notes, ip, user_agent, selfie_path=stored)
            await self._record_status(
                actor, locked, WorkOrderStatus.IN_REVIEW, ip,
                f"approved with signature and selfie; selfie consent accepted (privacy notice {PRIVACY_NOTICE_VERSION})",
            )
            await self.orders.save()
        except BaseException as error:
            try:
                await self.session.rollback()
            finally:
                if stored is not None:
                    evidence_files.delete(stored)
            if isinstance(error, IntegrityError):  # a concurrent approval won
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT, detail="The work order is not awaiting review"
                ) from error
            raise
        return await self._closure_result(locked, upcoming)

    async def _closure_result(self, order: WorkOrder, upcoming: MaintenanceCalendar | None) -> ClosureResult:
        order = await self.orders.refresh(order)
        if upcoming is not None:
            upcoming = await self.calendar.refresh(upcoming)
        return ClosureResult(order, upcoming)

    async def approve_exception(
        self, order_id: int, signature_png: bytes, justification: str, actor: User,
        ip: str | None = None, user_agent: str | None = None,
    ) -> ClosureResult:
        """
        Closure without a selfie when no camera works: only the owner or an active ADMIN,
        with a signature and a justification, flagged in the order and the audit trail.
        """
        from app.repositories.roles import RoleRepository
        from app.services.images import InvalidImageError, signature_data_uri

        order = await self.get(order_id, actor)
        if not await RoleRepository(self.session).can_view_audit(actor):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the owner or an administrator closes a work order without a selfie",
            )
        if order.technician_id == actor.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="The assigned technician never closes their own work order",
            )
        try:
            signature = signature_data_uri(signature_png)
        except InvalidImageError as error:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)) from error
        try:
            locked = await self._locked_in_review(order)
            locked.exceptional_close = True
            upcoming = await self._close(locked, actor, signature, justification, ip, user_agent, selfie_path=None)
            await self._record_status(
                actor, locked, WorkOrderStatus.IN_REVIEW, ip, f"exceptional closure without selfie: {justification}",
                action=AuditAction.EXCEPTIONAL_CLOSE,
            )
            await self.orders.save()
        except IntegrityError as error:
            await self.session.rollback()
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="The work order is not awaiting review") from error
        return await self._closure_result(locked, upcoming)

    async def _close(
        self, order: WorkOrder, actor: User, signature: str, reason: str | None,
        ip: str | None, user_agent: str | None, *, selfie_path: str | None,
    ) -> MaintenanceCalendar | None:
        """
        Signature, COMPLETED state, review row, the technician's notification and the next
        preventive occurrence, which is returned (C-28).
        """
        self.session.add(
            DigitalSignature(
                order_id=order.id, user_id=actor.id, signature=signature,
                # The owner or ADMIN signs an exceptional closure, not a supervisor (C-32).
                type=SignatureType.EXCEPTION if order.exceptional_close else SignatureType.SUPERVISOR,
                selfie_path=selfie_path, ip=ip, user_agent=(user_agent or "")[:300] or None,
            )
        )
        order.status = WorkOrderStatus.COMPLETED
        order.completion_date = datetime.now(UTC)
        order.closed_by = actor.id
        self.session.add(
            WorkOrderReview(order_id=order.id, reviewer_id=actor.id, decision=ReviewDecision.APPROVED, reason=reason)
        )
        if order.technician_id:
            self._notify(order, order.technician_id, "Orden de trabajo aprobada",
                         f"La OT #{order.id} fue aprobada y quedó cerrada.", "WORK_ORDER_APPROVED")
        await self.session.flush()
        return await self._complete_occurrence(order)

    async def reject(self, order_id: int, reason: str, actor: User, ip: str | None = None) -> WorkOrder:
        """A reviewer returns the work to the technician with a reason: IN_REVIEW -> IN_PROGRESS."""
        order = await self.get(order_id, actor)
        await self._require_reviewer(order, actor)
        locked = await self._locked_in_review(order)
        locked.status = WorkOrderStatus.IN_PROGRESS
        self.session.add(
            WorkOrderReview(order_id=locked.id, reviewer_id=actor.id, decision=ReviewDecision.REJECTED, reason=reason)
        )
        await self._record_status(actor, locked, WorkOrderStatus.IN_REVIEW, ip, f"rejected: {reason}")
        if locked.technician_id:
            self._notify(locked, locked.technician_id, "Orden de trabajo rechazada",
                         f"La OT #{locked.id} volvió a ejecución: {reason}", "WORK_ORDER_REJECTED")
        await self.orders.save()
        return await self.orders.refresh(locked)

    async def list_reviews(self, order_id: int, actor: User) -> Sequence[WorkOrderReview]:
        """Closure decisions of a work order of the actor's company."""
        order = await self.get(order_id, actor)
        return await self.reviews.list_by_order(order.id)

    async def get_selfie(self, signature_id: int, actor: User) -> tuple[bytes, str]:
        """
        The approver's selfie: same company only (404), and only for the owner, ADMIN,
        SUPERVISOR or WORKSHOP_MANAGER (403).
        """
        from app.repositories.roles import RoleRepository
        from app.services import evidence_files

        signature = await self.signatures.get(signature_id)
        order = await self.orders.get(signature.order_id) if signature is not None else None
        if signature is None or order is None or order.company_id != actor.company_id or not signature.selfie_path:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selfie not found")
        if not actor.is_owner and not (
            await RoleRepository(self.session).active_role_codes(actor.id)
        ).intersection(SELFIE_VIEWER_ROLES):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not allowed to view selfies")
        content = await asyncio.to_thread(evidence_files.read, signature.selfie_path)
        if content is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selfie not found")
        return content

    async def _is_dispatcher(self, actor: User) -> bool:
        """The owner, or an active SUPERVISOR, WORKSHOP_MANAGER or ADMIN role (C-33)."""
        from app.repositories.roles import RoleRepository

        if actor.is_owner:
            return True
        return bool((await RoleRepository(self.session).active_role_codes(actor.id)).intersection(DISPATCHER_ROLES))

    @staticmethod
    def _ensure_own_order(order: WorkOrder, actor: User) -> None:
        if order.technician_id != actor.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="A technician only works on the work orders assigned to them",
            )

    def _check_technician_update(self, order: WorkOrder, payload: WorkOrderUpdate, actor: User) -> None:
        """A technician starts their own order and adds notes; nothing else (C-33)."""
        self._ensure_own_order(order, actor)
        changed = {
            field for field in payload.model_fields_set
            if not _same_value(getattr(order, field), getattr(payload, field))
        }
        forbidden = changed - _TECHNICIAN_FIELDS
        if "status" in changed and not (
            order.status == WorkOrderStatus.ASSIGNED and payload.status == WorkOrderStatus.IN_PROGRESS
        ):
            forbidden.add("status")
        if forbidden:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"A technician cannot change {', '.join(sorted(forbidden))}; ask a supervisor",
            )

    async def _check_activity_scope(self, order: WorkOrder, actor: User) -> None:
        if not await self._is_dispatcher(actor):
            self._ensure_own_order(order, actor)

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
        self._ensure_editable(order)
        await self._check_activity_scope(order, actor)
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
        order = await self.get(order_id, actor)
        self._ensure_editable(order)
        await self._check_activity_scope(order, actor)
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
        self, order_id: int, stage: EvidenceStage, uploads: Sequence[bytes], actor: User,
        source: EvidenceSource | None = None,
    ) -> Sequence[Evidence]:
        """
        Store start/end photos of a work order as WebP (C-15). All or nothing: one
        invalid photo, or more than 10 for the stage, rejects the whole upload.

        Only the assigned technician uploads, while the order is IN_PROGRESS.
        """
        from app.core.config import get_settings
        from app.services import evidence_files
        from app.services.audit import AuditService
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
            uploaded_at = datetime.now(UTC).replace(tzinfo=None)
            for image in processed:
                relative = await asyncio.to_thread(evidence_files.save, actor.company_id, image.data)
                written.append(relative)
                evidence = Evidence(
                    order_id=order.id, user_id=actor.id, file_path=relative, stage=stage,
                    mime=image.mime, size_bytes=image.size_bytes, sha256=image.sha256,
                    width=image.width, height=image.height,
                    source=source, exif_age_minutes=_age_minutes(image.taken_at, uploaded_at),
                )
                await self.evidences.add(evidence)
                evidences.append(evidence)
            await self.session.flush()  # each audit entry points to its evidence's own id
            audit = AuditService(self.session)
            for evidence in evidences:
                await audit.record(
                    actor, "evidencias", evidence.id, AuditAction.INSERT,
                    details=f"{stage} photo on work order #{order.id}, source {source or 'unknown'}",
                )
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
                content = await asyncio.to_thread(evidence_files.read, evidence.file_path)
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
        from app.services.audit import AuditService

        stored = ev.file_path
        await AuditService(self.session).record(
            actor, "evidencias", ev.id, AuditAction.DELETE,
            details=f"{ev.stage} photo of work order #{order.id} (sha256 {ev.sha256})",
        )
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
        from app.services.audit import AuditService

        order = await self.get(order_id, actor)
        self._ensure_editable(order)
        # Both signatures are taken on the assigned technician's device (C-30): his own,
        # and the client's, who signs there with name and document.
        if order.technician_id != actor.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the assigned technician records signatures on this work order",
            )
        locked = await self.orders.lock(order.id)
        if locked is not None and locked.technician_id != actor.id:  # reassigned meanwhile
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the assigned technician records signatures on this work order",
            )
        if locked is None or locked.status != WorkOrderStatus.IN_PROGRESS:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Signatures are recorded while the work order is in progress",
            )
        if payload.type == SignatureType.CLIENT and any(
            s.type == SignatureType.CLIENT for s in await self.signatures.list_by_order(order.id)
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This work order already has a client signature",
            )
        sig = DigitalSignature(
            order_id=order.id,
            user_id=actor.id,
            type=payload.type,
            signature=payload.signature,
            signer_name=payload.signer_name,
            signer_document=payload.signer_document,
        )
        await self.signatures.add(sig)
        await self.session.flush()  # the audit entry points to the signature's own id
        signer = f", signer {payload.signer_name} ({payload.signer_document})" if payload.signer_name else ""
        await AuditService(self.session).record(
            actor, "firmas_digitales", sig.id, AuditAction.INSERT,
            details=f"{payload.type} signature on work order #{order.id}{signer}",
        )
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
