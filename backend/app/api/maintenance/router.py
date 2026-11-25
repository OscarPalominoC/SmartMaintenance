"""Maintenance catalog, plans, and calendar routes."""

from collections.abc import Sequence

from fastapi import APIRouter, Depends, status

from app.core.dependencies import CurrentUser, SessionDep, require_owner, require_permission
from app.schemas import (
    MaintenanceCalendarCreate,
    MaintenanceCalendarRead,
    MaintenanceCalendarUpdate,
    MaintenancePlanCreate,
    MaintenancePlanRead,
    MaintenancePlanUpdate,
    MaintenanceTypeCreate,
    MaintenanceTypeRead,
)
from app.services.maintenance import MaintenanceService

router = APIRouter(prefix="/maintenance", tags=["Maintenance"])


# --- Types ---


@router.post(
    "/types", response_model=MaintenanceTypeRead, status_code=status.HTTP_201_CREATED,
    # Maintenance types are a GLOBAL catalog shared by every tenant (company scoping
    # pending C-19): only an owner may extend it, never tenant staff roles.
    dependencies=[Depends(require_owner())],
)
async def create_maintenance_type(
    payload: MaintenanceTypeCreate, actor: CurrentUser, session: SessionDep
) -> MaintenanceTypeRead:
    """
    Create a maintenance type catalog entry.

    Args:
        payload: Type payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        MaintenanceTypeRead schema.
    """
    return await MaintenanceService(session).create_type(payload)


@router.get("/types", response_model=list[MaintenanceTypeRead], dependencies=[Depends(require_permission("MAINTENANCE", "read"))])
async def list_maintenance_types(
    actor: CurrentUser, session: SessionDep
) -> Sequence[MaintenanceTypeRead]:
    """
    List all catalog maintenance types.

    Args:
        actor: Authenticated actor.
        session: Database session.

    Returns:
        List of MaintenanceTypeRead schemas.
    """
    return await MaintenanceService(session).list_types()


# --- Plans ---


@router.post(
    "/plans", response_model=MaintenancePlanRead, status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_permission("MAINTENANCE", "write"))],
)
async def create_maintenance_plan(
    payload: MaintenancePlanCreate, actor: CurrentUser, session: SessionDep
) -> MaintenancePlanRead:
    """
    Create a maintenance plan for equipment.

    Args:
        payload: Plan payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        MaintenancePlanRead schema.
    """
    return await MaintenanceService(session).create_plan(payload, actor)


@router.get("/plans", response_model=list[MaintenancePlanRead], dependencies=[Depends(require_permission("MAINTENANCE", "read"))])
async def list_maintenance_plans(
    actor: CurrentUser, session: SessionDep
) -> Sequence[MaintenancePlanRead]:
    """
    List maintenance plans for current tenant.

    Args:
        actor: Authenticated actor.
        session: Database session.

    Returns:
        List of MaintenancePlanRead schemas.
    """
    return await MaintenanceService(session).list_plans(actor)


@router.get("/plans/{plan_id}", response_model=MaintenancePlanRead, dependencies=[Depends(require_permission("MAINTENANCE", "read"))])
async def get_maintenance_plan(
    plan_id: int, actor: CurrentUser, session: SessionDep
) -> MaintenancePlanRead:
    """
    Get maintenance plan by ID.

    Args:
        plan_id: Target plan ID.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        MaintenancePlanRead schema.
    """
    return await MaintenanceService(session).get_plan(plan_id, actor)


@router.patch("/plans/{plan_id}", response_model=MaintenancePlanRead, dependencies=[Depends(require_permission("MAINTENANCE", "write"))])
async def update_maintenance_plan(
    plan_id: int,
    payload: MaintenancePlanUpdate,
    actor: CurrentUser,
    session: SessionDep,
) -> MaintenancePlanRead:
    """
    Update maintenance plan parameters.

    Args:
        plan_id: Target plan ID.
        payload: Updates payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        Updated MaintenancePlanRead schema.
    """
    return await MaintenanceService(session).update_plan(plan_id, payload, actor)


# --- Calendar ---


@router.post(
    "/calendar",
    response_model=MaintenanceCalendarRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_permission("MAINTENANCE", "write"))],
)
async def schedule_calendar_event(
    payload: MaintenanceCalendarCreate, actor: CurrentUser, session: SessionDep
) -> MaintenanceCalendarRead:
    """
    Schedule a calendar maintenance occurrence for a plan.

    Args:
        payload: Schedule payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        MaintenanceCalendarRead schema.
    """
    return await MaintenanceService(session).schedule_calendar(payload, actor)


@router.get("/calendar", response_model=list[MaintenanceCalendarRead], dependencies=[Depends(require_permission("MAINTENANCE", "read"))])
async def list_calendar_events(
    actor: CurrentUser, session: SessionDep
) -> Sequence[MaintenanceCalendarRead]:
    """
    List calendar scheduled occurrences for current tenant.

    Args:
        actor: Authenticated actor.
        session: Database session.

    Returns:
        List of MaintenanceCalendarRead schemas.
    """
    return await MaintenanceService(session).list_calendar(actor)


@router.patch("/calendar/{calendar_id}", response_model=MaintenanceCalendarRead, dependencies=[Depends(require_permission("MAINTENANCE", "write"))])
async def update_calendar_event_status(
    calendar_id: int,
    payload: MaintenanceCalendarUpdate,
    actor: CurrentUser,
    session: SessionDep,
) -> MaintenanceCalendarRead:
    """
    Update calendar event status (PENDING, OVERDUE, COMPLETED).

    Args:
        calendar_id: Target calendar entry ID.
        payload: Status update payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        Updated MaintenanceCalendarRead schema.
    """
    return await MaintenanceService(session).update_calendar_status(
        calendar_id, payload, actor
    )
