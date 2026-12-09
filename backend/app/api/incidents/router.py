"""Equipment incidents routes."""

from collections.abc import Sequence
from typing import Annotated

from fastapi import APIRouter, Body, Depends, status

from app.core.dependencies import CurrentUser, SessionDep, require_permission
from app.schemas import (
    IncidentConversionRead,
    IncidentConvertRequest,
    IncidentCreate,
    IncidentRead,
    IncidentUpdate,
    WorkOrderRead,
)
from app.services.incidents import IncidentService

router = APIRouter(prefix="/incidents", tags=["Incidents"])


@router.post("", response_model=IncidentRead, status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_permission("INCIDENTS", "write"))])
async def create_incident(
    payload: IncidentCreate, actor: CurrentUser, session: SessionDep
) -> IncidentRead:
    """
    Report an equipment incident.

    Args:
        payload: Incident payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        IncidentRead schema.
    """
    return await IncidentService(session).create(payload, actor)


@router.get("", response_model=list[IncidentRead], dependencies=[Depends(require_permission("INCIDENTS", "read"))])
async def list_incidents(
    actor: CurrentUser, session: SessionDep
) -> Sequence[IncidentRead]:
    """
    List incidents reported in current tenant.

    Args:
        actor: Authenticated actor.
        session: Database session.

    Returns:
        List of IncidentRead schemas.
    """
    return await IncidentService(session).list(actor)


@router.get("/{incident_id}", response_model=IncidentRead, dependencies=[Depends(require_permission("INCIDENTS", "read"))])
async def get_incident(
    incident_id: int, actor: CurrentUser, session: SessionDep
) -> IncidentRead:
    """
    Get incident details by ID.

    Args:
        incident_id: Target incident ID.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        IncidentRead schema.
    """
    return await IncidentService(session).get(incident_id, actor)


@router.patch("/{incident_id}", response_model=IncidentRead, dependencies=[Depends(require_permission("INCIDENTS", "write"))])
async def update_incident(
    incident_id: int,
    payload: IncidentUpdate,
    actor: CurrentUser,
    session: SessionDep,
) -> IncidentRead:
    """
    Update incident urgency or status (OPEN, IN_PROGRESS, CLOSED).

    Args:
        incident_id: Target incident ID.
        payload: Update payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        Updated IncidentRead schema.
    """
    return await IncidentService(session).update(incident_id, payload, actor)


@router.post(
    "/{incident_id}/convert",
    response_model=IncidentConversionRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(require_permission("WORK_ORDERS", "write")),
        Depends(require_permission("INCIDENTS", "write")),
    ],
)
async def convert_incident(
    incident_id: int,
    actor: CurrentUser,
    session: SessionDep,
    payload: Annotated[IncidentConvertRequest | None, Body()] = None,
) -> IncidentConversionRead:
    """
    Create the work order for an incident and close the incident in one transaction
    (C-29). A second attempt is 409 with the existing order in `detail` and `Location`.
    """
    result = await IncidentService(session).convert(incident_id, payload, actor)
    return IncidentConversionRead(
        incident=IncidentRead.model_validate(result.incident),
        work_order=WorkOrderRead.model_validate(result.work_order),
    )
