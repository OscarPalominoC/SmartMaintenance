"""Permissions and modules catalog routes."""

from collections.abc import Sequence

from fastapi import APIRouter

from app.core.dependencies import CurrentUser, SessionDep
from app.schemas import ModuleRead, PermissionRead
from app.services.permissions import PermissionService

router = APIRouter(prefix="/permissions", tags=["Permissions"])


@router.get("/modules", response_model=list[ModuleRead])
async def list_modules(
    actor: CurrentUser, session: SessionDep
) -> Sequence[ModuleRead]:
    """
    List functional system modules.

    Args:
        actor: Authenticated actor.
        session: Database session.

    Returns:
        List of ModuleRead schemas.
    """
    return await PermissionService(session).list_modules()


@router.get("", response_model=list[PermissionRead])
async def list_permissions(
    actor: CurrentUser, session: SessionDep
) -> Sequence[PermissionRead]:
    """
    List system permissions catalog.

    Args:
        actor: Authenticated actor.
        session: Database session.

    Returns:
        List of PermissionRead schemas.
    """
    return await PermissionService(session).list_permissions()
