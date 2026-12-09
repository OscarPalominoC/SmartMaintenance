"""User management service use cases."""

from collections.abc import Sequence

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password_async, verify_password_async
from app.models import User
from app.repositories.users import UserRepository
from app.schemas import (
    PasswordChangeRequest,
    TechnicianWorkloadRead,
    TokenPair,
    UserCreate,
    UserUpdate,
)

# Stable 409 detail (the UI deactivates users and never deletes them).
USER_HAS_HISTORY_DETAIL = "User has activity history: deactivate the account instead of deleting it"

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

    async def create_user(
        self, payload: UserCreate, actor: User, ip: str | None = None
    ) -> User:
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
            password_hash=await hash_password_async(payload.password),
            phone=payload.phone,
            is_owner=False,
            active=True,
        )
        await self.users.add(user)
        await self.users.save()
        user = await self.users.refresh(user)

        # Handle role assignment
        from app.enums import AuditAction
        from app.repositories.roles import RoleRepository
        from app.services.audit import AuditService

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
            # Granting roles at creation is a permission change too (C-08).
            await AuditService(self.session).record(
                actor, "usuarios", user.id, AuditAction.PERMISSION_CHANGE, ip=ip,
                details=f"roles: [] -> {sorted(set(target_role_ids))}",
            )
            await self.session.commit()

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

    async def update_user(
        self, user_id: int, payload: UserUpdate, actor: User, ip: str | None = None
    ) -> User:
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
        # Deactivation ends every session at once: never lock out the owner or yourself.
        if dump.get("active") is False and (user.is_owner or user.id == actor.id):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The company owner or your own account cannot be deactivated",
            )
        # Authorise the whole request before changing anything (no partial updates on 403).
        if (role_ids is not None or role_id is not None) and not actor.is_owner:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the company owner can assign or modify user roles",
            )

        from app.repositories.roles import RoleRepository

        roles_repo = RoleRepository(self.session)
        target_role_ids: list[int] | None = None
        if role_ids is not None or role_id is not None:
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

        from app.enums import AuditAction
        from app.services.audit import AuditService

        audit = AuditService(self.session)
        was_active = user.active
        for field, value in dump.items():
            setattr(user, field, value)
        if was_active and user.active is False:
            await audit.record(actor, "usuarios", user.id, AuditAction.DEACTIVATE, ip=ip)
        elif not was_active and user.active is True:
            # Reactivation gives every permission back: as sensitive as deactivation.
            await audit.record(actor, "usuarios", user.id, AuditAction.REACTIVATE, ip=ip)
        if target_role_ids is not None:
            previous_role_ids = sorted(await roles_repo.get_user_role_ids(user.id))
            await roles_repo.set_user_roles(user.id, target_role_ids)
            if previous_role_ids != sorted(set(target_role_ids)):
                await audit.record(
                    actor, "usuarios", user.id, AuditAction.PERMISSION_CHANGE, ip=ip,
                    details=f"roles: {previous_role_ids} -> {sorted(set(target_role_ids))}",
                )
        # The change and its audit entries are committed together (C-08).
        await self.users.save()
        if dump.get("active") is False:
            await self._end_sessions(user.id)

        user = await self.users.refresh(user)
        return await self._attach_roles(user)

    async def delete_user(self, user_id: int, actor: User, ip: str | None = None) -> None:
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
        from sqlalchemy.exc import IntegrityError

        from app.enums import AuditAction
        from app.repositories.revoked_tokens import RevokedTokenRepository
        from app.services.audit import AuditService

        if await self.users.has_history(user.id):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=USER_HAS_HISTORY_DETAIL)

        # The row disappears: keep who it was in the entry (C-08).
        await AuditService(self.session).record(
            actor, "usuarios", user.id, AuditAction.DELETE, ip=ip, details=f"deleted user {user.email}"
        )
        try:
            await RevokedTokenRepository(self.session).delete_for_user(user.id)
            await self.users.delete_notifications(user.id)
            await self.users.delete(user)  # flushes: a foreign-key failure surfaces here
            await self.users.save()
        except IntegrityError as error:
            # A reference has_history does not know about (PostgreSQL enforces every FK).
            await self.session.rollback()
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=USER_HAS_HISTORY_DETAIL) from error

    async def deactivate_user(
        self, user_id: int, actor: User, ip: str | None = None
    ) -> User:
        """Deactivate a user account."""
        user = await self.get_user(user_id, actor)
        if user.is_owner:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Company owner cannot be deactivated",
            )
        if user.id == actor.id:
            # Deactivation ends every session at once: never lock yourself out.
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot deactivate your own account",
            )
        if user.active:
            from app.enums import AuditAction
            from app.services.audit import AuditService

            await AuditService(self.session).record(
                actor, "usuarios", user.id, AuditAction.DEACTIVATE, ip=ip
            )
        user.active = False
        await self.users.save()
        await self._end_sessions(user.id)
        user = await self.users.refresh(user)
        return await self._attach_roles(user)

    async def change_password(
        self, payload: PasswordChangeRequest, actor: User
    ) -> TokenPair:
        """
        Change authenticated user password.

        Args:
            payload: Current and new passwords.
            actor: Requesting user entity.
        """
        if not await verify_password_async(payload.current_password, actor.password_hash):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password verification failed",
            )
        # The new hash and the cut-off commit in one transaction (_end_sessions commits):
        # never a changed password with the old tokens still alive (C-04).
        user_id, company_id = actor.id, actor.company_id
        actor.password_hash = await hash_password_async(payload.new_password)
        await self._end_sessions(user_id)
        from app.services.auth import issue_tokens

        return issue_tokens(user_id, company_id)

    async def _end_sessions(self, user_id: int) -> None:
        """Invalidate every refresh token issued to the user so far."""
        from app.repositories.revoked_tokens import RevokedTokenRepository

        await RevokedTokenRepository(self.session).cut_off(user_id)

    async def get_technicians_workload(
        self, actor: User
    ) -> list[TechnicianWorkloadRead]:
        """
        Calculate work orders load and availability for technicians.
        """
        from sqlalchemy import func, select

        from app.enums import WorkOrderStatus
        from app.models import WorkOrder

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
