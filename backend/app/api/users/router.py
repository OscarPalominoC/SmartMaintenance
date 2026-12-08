"""User management routes with RBAC protection."""

from collections.abc import Sequence

from fastapi import APIRouter, Depends, status

from app.core.dependencies import ClientIP, CurrentUser, SessionDep, require_permission
from app.schemas import (
    PasswordChangeRequest,
    PasswordChangeResponse,
    TechnicianWorkloadRead,
    UserCreate,
    UserRead,
    UserUpdate,
)
from app.services.users import UserService

router = APIRouter(prefix="/users", tags=["Users"])


@router.post(
    "",
    response_model=UserRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_permission("USERS", "write"))],
)
async def create_user(
    payload: UserCreate, actor: CurrentUser, session: SessionDep, ip: ClientIP
) -> UserRead:
    """
    Create a new user within tenant (USERS.write required).
    """
    return await UserService(session).create_user(payload, actor, ip)


@router.get(
    "",
    response_model=list[UserRead],
    dependencies=[Depends(require_permission("USERS", "read"))],
)
async def list_users(actor: CurrentUser, session: SessionDep) -> Sequence[UserRead]:
    """
    List users belonging to tenant company (USERS.read required).
    """
    return await UserService(session).list_users(actor)


@router.get("/technicians-workload", response_model=list[TechnicianWorkloadRead])
async def get_technicians_workload(
    actor: CurrentUser, session: SessionDep
) -> list[TechnicianWorkloadRead]:
    """
    Get workload and availability of technicians in company.
    """
    return await UserService(session).get_technicians_workload(actor)


@router.get(
    "/{user_id}",
    response_model=UserRead,
    dependencies=[Depends(require_permission("USERS", "read"))],
)
async def get_user(
    user_id: int, actor: CurrentUser, session: SessionDep
) -> UserRead:
    """
    Get user details by ID (USERS.read required).
    """
    return await UserService(session).get_user(user_id, actor)


@router.patch(
    "/{user_id}",
    response_model=UserRead,
    dependencies=[Depends(require_permission("USERS", "write"))],
)
async def update_user(
    user_id: int, payload: UserUpdate, actor: CurrentUser, session: SessionDep, ip: ClientIP
) -> UserRead:
    """
    Update user profile or status (USERS.write required).
    """
    return await UserService(session).update_user(user_id, payload, actor, ip)


@router.delete(
    "/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_permission("USERS", "delete"))],
)
async def delete_user(
    user_id: int, actor: CurrentUser, session: SessionDep, ip: ClientIP
) -> None:
    """
    Deactivate or remove user (USERS.delete required).
    """
    await UserService(session).delete_user(user_id, actor, ip)


@router.post("/me/password", response_model=PasswordChangeResponse, status_code=status.HTTP_200_OK)
async def change_password(
    payload: PasswordChangeRequest, actor: CurrentUser, session: SessionDep
) -> PasswordChangeResponse:
    """
    Change the password of the authenticated user.

    Every earlier refresh token is invalidated (other devices sign in again) and a
    fresh pair is returned so this device keeps its session.
    """
    tokens = await UserService(session).change_password(payload, actor)
    return PasswordChangeResponse(message="Password updated successfully", **tokens.model_dump())


@router.patch(
    "/{user_id}/deactivate",
    response_model=UserRead,
    dependencies=[Depends(require_permission("USERS", "delete"))],
)
async def deactivate_user(
    user_id: int, actor: CurrentUser, session: SessionDep, ip: ClientIP
) -> UserRead:
    """
    Deactivate a user (USERS.delete required).
    """
    return await UserService(session).deactivate_user(user_id, actor, ip)
