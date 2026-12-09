"""Roles management service use cases with owner authorization checks."""

from collections.abc import Sequence

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.enums import AuditAction
from app.models import Permission, Role, User
from app.repositories.roles import RoleRepository
from app.schemas import AssignPermissionsRequest, RoleCreate, RoleUpdate
from app.services.audit import AuditService


class RoleService:
    """Business operations for custom roles and role permissions."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize RoleService.

        Args:
            session: Active database session.
        """
        self.session = session
        self.roles = RoleRepository(session)

    async def create_role(
        self, payload: RoleCreate, actor: User, ip: str | None = None
    ) -> Role:
        """
        Create a custom role and grant its permissions atomically. Exclusive to company OWNER.

        The role, its permissions and the PERMISSION_CHANGE audit entry are committed together
        (C-23): an unknown permission id is a 422 and nothing is saved.

        Args:
            payload: Custom role definition, with the permission IDs to grant.
            actor: Requesting user entity.
            ip: Client IP for the audit entry.

        Returns:
            Created Role entity.
        """
        if not actor.is_owner:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the company owner can create roles",
            )
        await self._check_permission_ids(payload.permission_ids)
        role = Role(
            company_id=actor.company_id,
            code=payload.code,
            name=payload.name,
            description=payload.description,
            system=False,
            active=True,
        )
        try:
            await self.roles.add(role)
            await self.session.flush()
            if payload.permission_ids:
                await self.roles.set_role_permissions(role.id, payload.permission_ids)
                await AuditService(self.session).record(
                    actor, "roles", role.id, AuditAction.PERMISSION_CHANGE, ip=ip,
                    details=f"added: {sorted(payload.permission_ids)}; removed: []",
                )
            await self.roles.save()
        except IntegrityError as error:
            await self.session.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Role code already exists in this company",
            ) from error
        return await self.roles.refresh(role)

    async def _check_permission_ids(self, permission_ids: list[int]) -> None:
        """Reject ids that are not in the permission catalog (422)."""
        if not permission_ids:
            return
        unknown = set(permission_ids) - await self.roles.existing_permission_ids(permission_ids)
        if unknown:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Unknown permission ids: {sorted(unknown)}",
            )

    async def list_roles(self, actor: User) -> Sequence[Role]:
        """
        List roles in tenant company.

        Args:
            actor: Requesting user entity.

        Returns:
            Sequence of roles.
        """
        return await self.roles.list_by_company(actor.company_id)

    async def get_role(self, role_id: int, actor: User) -> Role:
        """
        Get role by ID within company boundary.

        Args:
            role_id: Role identifier.
            actor: Requesting user entity.

        Returns:
            Role model instance.
        """
        role = await self.roles.get(role_id)
        if not role or role.company_id != actor.company_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Role not found",
            )
        return role

    async def update_role(
        self, role_id: int, payload: RoleUpdate, actor: User, ip: str | None = None
    ) -> Role:
        """
        Update a custom role. Exclusive to company OWNER.

        Args:
            role_id: Target role ID.
            payload: Updates to apply.
            actor: Requesting user entity.

        Returns:
            Updated role entity.
        """
        if not actor.is_owner:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the company owner can update roles",
            )
        role = await self.get_role(role_id, actor)
        changes = payload.model_dump(exclude_unset=True)
        was_active = role.active
        for field, value in changes.items():
            setattr(role, field, value)
        if "active" in changes and role.active != was_active:
            # An inactive role grants nothing: toggling it changes permissions (C-08).
            await AuditService(self.session).record(
                actor, "roles", role.id, AuditAction.PERMISSION_CHANGE, ip=ip,
                details=f"active: {was_active} -> {role.active}",
            )
        await self.roles.save()
        return await self.roles.refresh(role)

    async def delete_role(self, role_id: int, actor: User, ip: str | None = None) -> None:
        """
        Delete a role. Exclusive to company OWNER (system roles protected).

        Args:
            role_id: Target role ID.
            actor: Requesting user entity.
        """
        if not actor.is_owner:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the company owner can delete roles",
            )
        role = await self.get_role(role_id, actor)
        if role.system:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="System roles cannot be deleted",
            )
        # Deleting a role removes what it granted to its users (C-08).
        await AuditService(self.session).record(
            actor, "roles", role.id, AuditAction.PERMISSION_CHANGE, ip=ip,
            details=f"deleted role {role.code} ({role.name})",
        )
        await self.roles.delete(role)
        await self.roles.save()

    async def get_role_permissions(self, role_id: int, actor: User) -> Sequence[Permission]:
        """
        Get permissions assigned to a role.

        Args:
            role_id: Role identifier.
            actor: Requesting user entity.

        Returns:
            Sequence of assigned permissions.
        """
        await self.get_role(role_id, actor)
        return await self.roles.get_role_permissions(role_id)

    async def assign_permissions(
        self,
        role_id: int,
        payload: AssignPermissionsRequest,
        actor: User,
        ip: str | None = None,
    ) -> Sequence[Permission]:
        """
        Assign permissions to a role. Exclusive to company OWNER.

        Args:
            role_id: Role identifier.
            payload: Permission IDs payload.
            actor: Requesting user entity.

        Returns:
            Updated sequence of assigned permissions.
        """
        if not actor.is_owner:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the company owner can modify role permissions",
            )
        await self.get_role(role_id, actor)
        await self._check_permission_ids(payload.permission_ids)
        before = {p.id for p in await self.roles.get_role_permissions(role_id)}
        after = set(payload.permission_ids)
        await self.roles.set_role_permissions(role_id, payload.permission_ids)
        if before != after:
            await AuditService(self.session).record(
                actor, "roles", role_id, AuditAction.PERMISSION_CHANGE, ip=ip,
                details=f"added: {sorted(after - before)}; removed: {sorted(before - after)}",
            )
        await self.roles.save()
        return await self.roles.get_role_permissions(role_id)
