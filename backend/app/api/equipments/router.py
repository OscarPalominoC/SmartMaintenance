"""Equipment and technical datasheet routes."""

from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Query, Request, status

from app.core.dependencies import CurrentUser, SessionDep, require_permission
from app.core.pagination import PageDep, build_page
from app.schemas import (
    EquipmentCreate,
    EquipmentHistoryRead,
    EquipmentRead,
    EquipmentUpdate,
    Page,
    TechnicalSpecCreate,
    TechnicalSpecRead,
    TechnicalSpecUpdate,
)
from app.services.equipment import EquipmentService

router = APIRouter(prefix="/equipment", tags=["Equipment"])


@router.post("", response_model=EquipmentRead, status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_permission("EQUIPMENT", "write"))])
async def create_equipment(
    payload: EquipmentCreate, actor: CurrentUser, session: SessionDep
) -> EquipmentRead:
    """
    Create tenant equipment asset.

    Args:
        payload: Equipment payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        EquipmentRead schema.
    """
    return await EquipmentService(session).create(payload, actor)


@router.get("", response_model=Page[EquipmentRead], dependencies=[Depends(require_permission("EQUIPMENT", "read"))])
async def list_equipment(
    actor: CurrentUser, session: SessionDep, request: Request, page: PageDep
) -> Page[EquipmentRead]:
    """
    One page of the tenant's equipment assets, newest first (C-24).

    Query: page[number] (from 1) and page[size] (1-100, default 50).

    Args:
        actor: Authenticated actor.
        session: Database session.
        request: Current request (for the page links).
        page: Requested page.

    Returns:
        Envelope with data, meta and links.
    """
    items, total = await EquipmentService(session).page(actor, page)
    return build_page(request, page, items, total, EquipmentRead)


@router.get("/{equipment_id}", response_model=EquipmentRead, dependencies=[Depends(require_permission("EQUIPMENT", "read"))])
async def get_equipment(
    equipment_id: int, actor: CurrentUser, session: SessionDep
) -> EquipmentRead:
    """
    Get equipment asset by ID.

    Args:
        equipment_id: Target equipment ID.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        EquipmentRead schema.
    """
    return await EquipmentService(session).get(equipment_id, actor)


@router.patch("/{equipment_id}", response_model=EquipmentRead, dependencies=[Depends(require_permission("EQUIPMENT", "write"))])
async def update_equipment(
    equipment_id: int,
    payload: EquipmentUpdate,
    actor: CurrentUser,
    session: SessionDep,
) -> EquipmentRead:
    """
    Update equipment details, operational status or criticality.

    Args:
        equipment_id: Target equipment ID.
        payload: Update payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        Updated EquipmentRead schema.
    """
    return await EquipmentService(session).update(equipment_id, payload, actor)


@router.delete("/{equipment_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(require_permission("EQUIPMENT", "delete"))])
async def delete_equipment(
    equipment_id: int, actor: CurrentUser, session: SessionDep
) -> None:
    """
    Delete equipment asset.

    Args:
        equipment_id: Target equipment ID.
        actor: Authenticated actor.
        session: Database session.
    """
    await EquipmentService(session).delete(equipment_id, actor)


# --- Technical Specs (Fichas Técnicas) ---


@router.get("/{equipment_id}/spec", response_model=TechnicalSpecRead, dependencies=[Depends(require_permission("EQUIPMENT", "read"))])
async def get_equipment_spec(
    equipment_id: int, actor: CurrentUser, session: SessionDep
) -> TechnicalSpecRead:
    """
    Get technical datasheet for equipment asset.

    Args:
        equipment_id: Target equipment ID.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        TechnicalSpecRead schema.
    """
    return await EquipmentService(session).get_spec(equipment_id, actor)


@router.put("/{equipment_id}/spec", response_model=TechnicalSpecRead, dependencies=[Depends(require_permission("EQUIPMENT", "write"))])
async def update_equipment_spec(
    equipment_id: int,
    payload: TechnicalSpecCreate | TechnicalSpecUpdate,
    actor: CurrentUser,
    session: SessionDep,
) -> TechnicalSpecRead:
    """
    Create or update technical datasheet for equipment asset.

    Args:
        equipment_id: Target equipment ID.
        payload: Datasheet fields payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        Updated TechnicalSpecRead schema.
    """
    return await EquipmentService(session).create_or_update_spec(
        equipment_id, payload, actor
    )


@router.get("/{equipment_id}/history", response_model=EquipmentHistoryRead, dependencies=[Depends(require_permission("EQUIPMENT", "read"))])
async def get_equipment_history(
    equipment_id: int,
    actor: CurrentUser,
    session: SessionDep,
    date_from: date | None = None,
    date_to: date | None = None,
    type: Literal["WORK_ORDER", "INCIDENT"] | None = Query(default=None),
) -> EquipmentHistoryRead:
    """
    Get consolidated historical interventions and status record for an equipment asset.

    Args:
        equipment_id: Target equipment ID.
        actor: Authenticated actor.
        session: Database session.
        date_from: First day included (UTC), optional.
        date_to: Last day included (UTC), optional.
        type: WORK_ORDER or INCIDENT, optional.

    Returns:
        EquipmentHistoryRead schema with the timeline newest first.
    """
    return await EquipmentService(session).get_history(equipment_id, actor, date_from, date_to, type)

