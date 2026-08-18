"""User management routes."""

from collections.abc import Sequence

from fastapi import APIRouter, status

from app.core.dependencies import CurrentUser, SessionDep
from app.schemas import PasswordChangeRequest, UserCreate, UserRead, UserUpdate
from app.services.users import UserService

router = APIRouter(prefix="/users", tags=["Users"])


@router.post("", response_model=UserRead, status_code=status.HTTP_201_CREATED)
async def create_user(
    payload: UserCreate, actor: CurrentUser, session: SessionDep
) -> UserRead:
    """
    Create a new user within tenant.

    Args:
        payload: User details.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        Created UserRead schema.
    """
    return await UserService(session).create_user(payload, actor)


@router.get("", response_model=list[UserRead])
async def list_users(actor: CurrentUser, session: SessionDep) -> Sequence[UserRead]:
    """
    List users belonging to tenant company.

    Args:
        actor: Authenticated actor.
        session: Database session.

    Returns:
        List of UserRead schemas.
    """
    return await UserService(session).list_users(actor)


@router.get("/{user_id}", response_model=UserRead)
async def get_user(
    user_id: int, actor: CurrentUser, session: SessionDep
) -> UserRead:
    """
    Get user details by ID.

    Args:
        user_id: Target user ID.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        UserRead schema.
    """
    return await UserService(session).get_user(user_id, actor)


@router.patch("/{user_id}", response_model=UserRead)
async def update_user(
    user_id: int, payload: UserUpdate, actor: CurrentUser, session: SessionDep
) -> UserRead:
    """
    Update user profile or status.

    Args:
        user_id: Target user ID.
        payload: Update payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        Updated UserRead schema.
    """
    return await UserService(session).update_user(user_id, payload, actor)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(
    user_id: int, actor: CurrentUser, session: SessionDep
) -> None:
    """
    Deactivate or remove user.

    Args:
        user_id: Target user ID.
        actor: Authenticated actor.
        session: Database session.
    """
    await UserService(session).delete_user(user_id, actor)


@router.post("/me/password", status_code=status.HTTP_200_OK)
async def change_password(
    payload: PasswordChangeRequest, actor: CurrentUser, session: SessionDep
) -> dict[str, str]:
    """
    Change password for active authenticated user.

    Args:
        payload: Password change payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        Status message dict.
    """
    await UserService(session).change_password(payload, actor)
    return {"message": "Password updated successfully"}
