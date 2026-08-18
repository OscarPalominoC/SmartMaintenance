"""Work orders, activities, evidences, and digital signatures routes."""

from collections.abc import Sequence

from fastapi import APIRouter, status

from app.core.dependencies import CurrentUser, SessionDep
from app.schemas import (
    ActivityCreate,
    ActivityRead,
    ActivityUpdate,
    EvidenceCreate,
    EvidenceRead,
    SignatureCreate,
    SignatureRead,
    WorkOrderCreate,
    WorkOrderRead,
    WorkOrderUpdate,
)
from app.services.work_orders import WorkOrderService

router = APIRouter(prefix="/work-orders", tags=["Work Orders"])


# --- Work Orders ---


@router.post("", response_model=WorkOrderRead, status_code=status.HTTP_201_CREATED)
async def create_work_order(
    payload: WorkOrderCreate, actor: CurrentUser, session: SessionDep
) -> WorkOrderRead:
    """
    Create a new work order.

    Args:
        payload: Creation payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        WorkOrderRead schema.
    """
    return await WorkOrderService(session).create(payload, actor)


@router.get("", response_model=list[WorkOrderRead])
async def list_work_orders(
    actor: CurrentUser, session: SessionDep
) -> Sequence[WorkOrderRead]:
    """
    List work orders for current tenant.

    Args:
        actor: Authenticated actor.
        session: Database session.

    Returns:
        List of WorkOrderRead schemas.
    """
    return await WorkOrderService(session).list(actor)


@router.get("/{order_id}", response_model=WorkOrderRead)
async def get_work_order(
    order_id: int, actor: CurrentUser, session: SessionDep
) -> WorkOrderRead:
    """
    Get work order details by ID.

    Args:
        order_id: Target work order ID.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        WorkOrderRead schema.
    """
    return await WorkOrderService(session).get(order_id, actor)


@router.patch("/{order_id}", response_model=WorkOrderRead)
async def update_work_order(
    order_id: int,
    payload: WorkOrderUpdate,
    actor: CurrentUser,
    session: SessionDep,
) -> WorkOrderRead:
    """
    Update work order fields, assign technician, or change lifecycle status.

    Args:
        order_id: Target work order ID.
        payload: Update payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        Updated WorkOrderRead schema.
    """
    return await WorkOrderService(session).update(order_id, payload, actor)


# --- Checklist Activities ---


@router.post(
    "/{order_id}/activities",
    response_model=ActivityRead,
    status_code=status.HTTP_201_CREATED,
)
async def add_activity(
    order_id: int, payload: ActivityCreate, actor: CurrentUser, session: SessionDep
) -> ActivityRead:
    """
    Add a checklist activity item to a work order.

    Args:
        order_id: Target work order ID.
        payload: Activity payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        ActivityRead schema.
    """
    return await WorkOrderService(session).add_activity(order_id, payload, actor)


@router.get("/{order_id}/activities", response_model=list[ActivityRead])
async def list_activities(
    order_id: int, actor: CurrentUser, session: SessionDep
) -> Sequence[ActivityRead]:
    """
    List checklist activities for a work order.

    Args:
        order_id: Target work order ID.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        List of ActivityRead schemas.
    """
    return await WorkOrderService(session).list_activities(order_id, actor)


@router.patch(
    "/{order_id}/activities/{activity_id}", response_model=ActivityRead
)
async def update_activity(
    order_id: int,
    activity_id: int,
    payload: ActivityUpdate,
    actor: CurrentUser,
    session: SessionDep,
) -> ActivityRead:
    """
    Update activity description or mark as completed.

    Args:
        order_id: Work order ID.
        activity_id: Activity ID.
        payload: Update payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        Updated ActivityRead schema.
    """
    return await WorkOrderService(session).update_activity(
        order_id, activity_id, payload, actor
    )


# --- Evidences ---


@router.post(
    "/{order_id}/evidences",
    response_model=EvidenceRead,
    status_code=status.HTTP_201_CREATED,
)
async def add_evidence(
    order_id: int, payload: EvidenceCreate, actor: CurrentUser, session: SessionDep
) -> EvidenceRead:
    """
    Upload photographic/file evidence record for a work order.

    Args:
        order_id: Target work order ID.
        payload: Evidence file payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        EvidenceRead schema.
    """
    return await WorkOrderService(session).add_evidence(order_id, payload, actor)


@router.get("/{order_id}/evidences", response_model=list[EvidenceRead])
async def list_evidences(
    order_id: int, actor: CurrentUser, session: SessionDep
) -> Sequence[EvidenceRead]:
    """
    List evidence records attached to a work order.

    Args:
        order_id: Target work order ID.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        List of EvidenceRead schemas.
    """
    return await WorkOrderService(session).list_evidences(order_id, actor)


@router.delete(
    "/{order_id}/evidences/{evidence_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def delete_evidence(
    order_id: int, evidence_id: int, actor: CurrentUser, session: SessionDep
) -> None:
    """
    Delete an evidence record.

    Args:
        order_id: Work order ID.
        evidence_id: Evidence record ID.
        actor: Authenticated actor.
        session: Database session.
    """
    await WorkOrderService(session).delete_evidence(order_id, evidence_id, actor)


# --- Digital Signatures ---


@router.post(
    "/{order_id}/signatures",
    response_model=SignatureRead,
    status_code=status.HTTP_201_CREATED,
)
async def add_signature(
    order_id: int, payload: SignatureCreate, actor: CurrentUser, session: SessionDep
) -> SignatureRead:
    """
    Register a digital signature for a work order.

    Args:
        order_id: Target work order ID.
        payload: Signature payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        SignatureRead schema.
    """
    return await WorkOrderService(session).add_signature(order_id, payload, actor)


@router.get("/{order_id}/signatures", response_model=list[SignatureRead])
async def list_signatures(
    order_id: int, actor: CurrentUser, session: SessionDep
) -> Sequence[SignatureRead]:
    """
    List captured digital signatures for a work order.

    Args:
        order_id: Target work order ID.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        List of SignatureRead schemas.
    """
    return await WorkOrderService(session).list_signatures(order_id, actor)
