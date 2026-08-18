"""User management service use cases."""

from collections.abc import Sequence

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password, verify_password
from app.models import User
from app.repositories.users import UserRepository
from app.schemas import PasswordChangeRequest, UserCreate, UserUpdate


class UserService:
    """Business logic for user operations within a tenant company."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize UserService.

        Args:
            session: Active database session.
        """
        self.session = session
        self.users = UserRepository(session)

    async def create_user(self, payload: UserCreate, actor: User) -> User:
        """
        Create a new user within the actor's tenant company.

        Args:
            payload: New user details.
            actor: Active requesting user.

        Returns:
            Created user model.
        """
        if await self.users.by_email(payload.email):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="User with this email already exists",
            )

        user = User(
            company_id=actor.company_id,
            first_name=payload.first_name,
            last_name=payload.last_name,
            email=payload.email,
            password_hash=hash_password(payload.password),
            phone=payload.phone,
            is_owner=False,
            active=True,
        )
        await self.users.add(user)
        await self.users.save()
        user = await self.users.refresh(user)

        from app.enums import AuditAction
        from app.services.audit import AuditService

        await AuditService(self.session).log_event(
            user_id=actor.id,
            table_name="usuarios",
            record_id=user.id,
            action=AuditAction.INSERT,
        )
        return user

    async def list_users(self, actor: User) -> Sequence[User]:
        """
        List all users belonging to actor's company.

        Args:
            actor: Requesting user entity.

        Returns:
            Sequence of tenant users.
        """
        return await self.users.list_by_company(actor.company_id)

    async def get_user(self, user_id: int, actor: User) -> User:
        """
        Retrieve user by ID ensuring company boundary.

        Args:
            user_id: User identifier.
            actor: Requesting user entity.

        Returns:
            User model instance.
        """
        user = await self.users.get(user_id)
        if not user or user.company_id != actor.company_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found",
            )
        return user

    async def update_user(self, user_id: int, payload: UserUpdate, actor: User) -> User:
        """
        Update user profile attributes.

        Args:
            user_id: Target user ID.
            payload: Fields to update.
            actor: Requesting user entity.

        Returns:
            Updated user entity.
        """
        user = await self.get_user(user_id, actor)
        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(user, field, value)
        await self.users.save()
        return await self.users.refresh(user)

    async def delete_user(self, user_id: int, actor: User) -> None:
        """
        Deactivate or remove user.

        Args:
            user_id: Target user ID.
            actor: Requesting user entity.
        """
        user = await self.get_user(user_id, actor)
        if user.is_owner:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Company owner cannot be deleted",
            )
        user.active = False
        await self.users.save()

    async def change_password(self, payload: PasswordChangeRequest, actor: User) -> None:
        """
        Change password for active user.

        Args:
            payload: Password change payload containing current and new password.
            actor: Active user entity.
        """
        if not verify_password(payload.current_password, actor.password_hash):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password incorrect",
            )
        actor.password_hash = hash_password(payload.new_password)
        await self.users.save()
