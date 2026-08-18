"""Roles management routes."""

from collections.abc import Sequence

from fastapi import APIRouter, status

from app.core.dependencies import CurrentUser, SessionDep
from app.schemas import (
    AssignPermissionsRequest,
    PermissionRead,
    RoleCreate,
    RoleRead,
    RoleUpdate,
)
from app.services.roles import RoleService

router = APIRouter(prefix="/roles", tags=["Roles"])


@router.post("", response_model=RoleRead, status_code=status.HTTP_201_CREATED)
async def create_role(
    payload: RoleCreate, actor: CurrentUser, session: SessionDep
) -> RoleRead:
    """
    Create custom tenant role.

    Args:
        payload: Role creation payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        RoleRead schema.
    """
    return await RoleService(session).create_role(payload, actor)


@router.get("", response_model=list[RoleRead])
async def list_roles(actor: CurrentUser, session: SessionDep) -> Sequence[RoleRead]:
    """
    List roles for tenant.

    Args:
        actor: Authenticated actor.
        session: Database session.

    Returns:
        List of RoleRead schemas.
    """
    return await RoleService(session).list_roles(actor)


@router.get("/{role_id}", response_model=RoleRead)
async def get_role(
    role_id: int, actor: CurrentUser, session: SessionDep
) -> RoleRead:
    """
    Get role details by ID.

    Args:
        role_id: Target role ID.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        RoleRead schema.
    """
    return await RoleService(session).get_role(role_id, actor)


@router.patch("/{role_id}", response_model=RoleRead)
async def update_role(
    role_id: int, payload: RoleUpdate, actor: CurrentUser, session: SessionDep
) -> RoleRead:
    """
    Update role description or name.

    Args:
        role_id: Target role ID.
        payload: Updates to apply.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        Updated RoleRead schema.
    """
    return await RoleService(session).update_role(role_id, payload, actor)


@router.delete("/{role_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_role(
    role_id: int, actor: CurrentUser, session: SessionDep
) -> None:
    """
    Delete custom role (system roles protected).

    Args:
        role_id: Target role ID.
        actor: Authenticated actor.
        session: Database session.
    """
    await RoleService(session).delete_role(role_id, actor)


@router.get("/{role_id}/permissions", response_model=list[PermissionRead])
async def get_role_permissions(
    role_id: int, actor: CurrentUser, session: SessionDep
) -> Sequence[PermissionRead]:
    """
    List permissions assigned to a role.

    Args:
        role_id: Target role ID.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        List of PermissionRead schemas.
    """
    return await RoleService(session).get_role_permissions(role_id, actor)


@router.post("/{role_id}/permissions", response_model=list[PermissionRead])
async def assign_role_permissions(
    role_id: int,
    payload: AssignPermissionsRequest,
    actor: CurrentUser,
    session: SessionDep,
) -> Sequence[PermissionRead]:
    """
    Assign permission IDs to a role.

    Args:
        role_id: Target role ID.
        payload: List of permission IDs.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        Updated list of PermissionRead schemas.
    """
    return await RoleService(session).assign_permissions(role_id, payload, actor)
