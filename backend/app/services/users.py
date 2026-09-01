"""User management service use cases."""

from collections.abc import Sequence

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password, verify_password
from app.models import User
from app.repositories.users import UserRepository
from app.schemas import PasswordChangeRequest, TechnicianWorkloadRead, UserCreate, UserUpdate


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

    async def _attach_roles(self, user: User) -> User:
        from app.repositories.roles import RoleRepository
        from app.services.permissions import SYSTEM_MODULES

        role_repo = RoleRepository(self.session)
        roles = await role_repo.get_user_roles(user.id)
        role_ids = [r.id for r in roles]
        user.role_ids = role_ids
        user.role_id = role_ids[0] if role_ids else None
        user.roles = roles

        if user.is_owner:
            user.permissions = {
                mod_code: {"read": True, "write": True, "delete": True, "approve": True}
                for mod_code, _ in SYSTEM_MODULES
            }
        else:
            user.permissions = await role_repo.get_user_permissions(user.id)
        return user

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

        # Handle role assignment
        from app.repositories.roles import RoleRepository
        roles_repo = RoleRepository(self.session)
        target_role_ids = list(payload.role_ids or [])
        if payload.role_id and payload.role_id not in target_role_ids:
            target_role_ids.append(payload.role_id)
        if target_role_ids:
            # Verify roles belong to same company
            for r_id in target_role_ids:
                role = await roles_repo.get(r_id)
                if not role or role.company_id != actor.company_id:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Role {r_id} does not belong to this company",
                    )
            await roles_repo.set_user_roles(user.id, target_role_ids)
            await self.session.commit()

        from app.enums import AuditAction
        from app.services.audit import AuditService

        await AuditService(self.session).log_event(
            user_id=actor.id,
            table_name="usuarios",
            record_id=user.id,
            action=AuditAction.INSERT,
        )
        return await self._attach_roles(user)

    async def list_users(self, actor: User) -> Sequence[User]:
        """
        List all users belonging to actor's company.

        Args:
            actor: Requesting user entity.

        Returns:
            Sequence of tenant users.
        """
        users = await self.users.list_by_company(actor.company_id)
        for u in users:
            await self._attach_roles(u)
        return users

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
        return await self._attach_roles(user)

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
        dump = payload.model_dump(exclude_unset=True)
        role_ids = dump.pop("role_ids", None)
        role_id = dump.pop("role_id", None)

        for field, value in dump.items():
            setattr(user, field, value)
        await self.users.save()

        if role_ids is not None or role_id is not None:
            if not actor.is_owner:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Only the company owner can assign or modify user roles",
                )
            from app.repositories.roles import RoleRepository
            roles_repo = RoleRepository(self.session)
            target_role_ids = list(role_ids or [])
            if role_id and role_id not in target_role_ids:
                target_role_ids.append(role_id)

            for r_id in target_role_ids:
                role = await roles_repo.get(r_id)
                if not role or role.company_id != actor.company_id:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Role {r_id} does not belong to this company",
                    )

            await roles_repo.set_user_roles(user.id, target_role_ids)
            await self.session.commit()

        user = await self.users.refresh(user)
        return await self._attach_roles(user)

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
        await self.users.delete(user)
        await self.users.save()

    async def deactivate_user(self, user_id: int, actor: User) -> User:
        """Deactivate a user account."""
        user = await self.get_user(user_id, actor)
        if user.is_owner:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Company owner cannot be deactivated",
            )
        user.active = False
        await self.users.save()
        user = await self.users.refresh(user)
        return await self._attach_roles(user)

    async def change_password(
        self, payload: PasswordChangeRequest, actor: User
    ) -> None:
        """
        Change authenticated user password.

        Args:
            payload: Current and new passwords.
            actor: Requesting user entity.
        """
        if not verify_password(payload.current_password, actor.password_hash):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password verification failed",
            )
        actor.password_hash = hash_password(payload.new_password)
        await self.users.save()

    async def get_technicians_workload(
        self, actor: User
    ) -> list[TechnicianWorkloadRead]:
        """
        Calculate work orders load and availability for technicians.
        """
        from app.models import WorkOrder
        from app.enums import WorkOrderStatus
        from sqlalchemy import select, func

        users = await self.users.list_by_company(actor.company_id)
        res = []
        for u in users:
            await self._attach_roles(u)
            stmt = select(func.count(WorkOrder.id)).where(
                WorkOrder.technician_id == u.id,
                WorkOrder.status.in_([WorkOrderStatus.ASSIGNED, WorkOrderStatus.IN_PROGRESS])
            )
            active_count = await self.session.scalar(stmt) or 0
            res.append(
                TechnicianWorkloadRead(
                    user_id=u.id,
                    name=f"{u.first_name} {u.last_name or ''}".strip(),
                    email=u.email,
                    active_orders=active_count,
                    is_available=u.active and active_count < 5,
                )
            )
        return res
