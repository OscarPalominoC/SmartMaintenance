"""Roles and permissions persistence repository."""

from collections.abc import Sequence

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Module, Permission, Role, RolePermission, User, UserRole
from app.repositories.base import Repository


class RoleRepository(Repository[Role]):
    """Repository handling role management and permissions."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize role repository.

        Args:
            session: Active database session.
        """
        super().__init__(session, Role)

    async def by_code(self, company_id: int, code: str) -> Role | None:
        """
        Find role by unique code in company context.

        Args:
            company_id: Tenant ID.
            code: Role code.

        Returns:
            Role instance or None.
        """
        return await self.session.scalar(
            select(Role).where(Role.company_id == company_id, Role.code == code)
        )

    async def list_modules(self) -> Sequence[Module]:
        """
        List all functional modules.

        Returns:
            Sequence of system modules.
        """
        return (await self.session.scalars(select(Module))).all()

    async def list_permissions(self) -> Sequence[Permission]:
        """
        List all defined permissions.

        Returns:
            Sequence of system permissions.
        """
        return (await self.session.scalars(select(Permission))).all()

    async def get_role_permissions(self, role_id: int) -> Sequence[Permission]:
        """
        Get all permissions assigned to a role.

        Args:
            role_id: Role identifier.

        Returns:
            Sequence of permissions assigned to role.
        """
        stmt = (
            select(Permission)
            .join(RolePermission, Permission.id == RolePermission.permission_id)
            .where(RolePermission.role_id == role_id)
        )
        return (await self.session.scalars(stmt)).all()

    async def existing_permission_ids(self, permission_ids: list[int]) -> set[int]:
        """
        Return which of the given ids exist in the permission catalog.

        Args:
            permission_ids: Candidate permission ids.

        Returns:
            The subset that exists.
        """
        if not permission_ids:
            return set()
        stmt = select(Permission.id).where(Permission.id.in_(permission_ids))
        return set((await self.session.scalars(stmt)).all())

    async def set_role_permissions(self, role_id: int, permission_ids: list[int]) -> None:
        """
        Assign a list of permission IDs to a role.

        Args:
            role_id: Role identifier.
            permission_ids: Permission ID list.
        """
        await self.session.execute(
            delete(RolePermission).where(RolePermission.role_id == role_id)
        )
        for perm_id in permission_ids:
            self.session.add(RolePermission(role_id=role_id, permission_id=perm_id))
        await self.session.flush()

    async def assign_user_role(self, user_id: int, role_id: int) -> None:
        """
        Assign a role to a user.

        Args:
            user_id: User identifier.
            role_id: Role identifier.
        """
        self.session.add(UserRole(user_id=user_id, role_id=role_id))
        await self.session.flush()

    async def get_user_role_ids(self, user_id: int) -> list[int]:
        """
        Get all role IDs assigned to a user.

        Args:
            user_id: User identifier.

        Returns:
            List of role IDs.
        """
        stmt = select(UserRole.role_id).where(UserRole.user_id == user_id)
        return list((await self.session.scalars(stmt)).all())

    async def set_user_roles(self, user_id: int, role_ids: list[int]) -> None:
        """
        Replace all roles assigned to a user with the given role IDs.

        Args:
            user_id: User identifier.
            role_ids: List of role IDs.
        """
        await self.session.execute(delete(UserRole).where(UserRole.user_id == user_id))
        for r_id in role_ids:
            self.session.add(UserRole(user_id=user_id, role_id=r_id))
        await self.session.flush()

    async def get_user_permissions(self, user_id: int) -> dict[str, dict[str, bool]]:
        """
        Aggregate permissions across all roles assigned to a user.

        Args:
            user_id: User identifier.

        Returns:
            Dictionary mapping module_code to dict of action booleans.
        """
        stmt = (
            select(Module.code, Permission.read, Permission.write, Permission.delete, Permission.approve)
            .join(Permission, Module.id == Permission.module_id)
            .join(RolePermission, Permission.id == RolePermission.permission_id)
            .join(UserRole, RolePermission.role_id == UserRole.role_id)
            .join(Role, Role.id == UserRole.role_id)
            # A deactivated role grants nothing (C-07).
            .where(UserRole.user_id == user_id, Role.active.is_(True))
        )
        rows = (await self.session.execute(stmt)).all()
        result: dict[str, dict[str, bool]] = {}
        for mod_code, r, w, d, a in rows:
            if mod_code not in result:
                result[mod_code] = {"read": False, "write": False, "delete": False, "approve": False}
            if r:
                result[mod_code]["read"] = True
            if w:
                result[mod_code]["write"] = True
            if d:
                result[mod_code]["delete"] = True
            if a:
                result[mod_code]["approve"] = True
        return result

    async def can_view_audit(self, user: User) -> bool:
        """Audit trail access: the company owner or an active ADMIN role."""
        if user.is_owner:
            return True
        return any(role.code == "ADMIN" and role.active for role in await self.get_user_roles(user.id))

    async def active_role_codes(self, user_id: int) -> set[str]:
        """Codes of the user's roles that are active (a deactivated role grants nothing)."""
        return {role.code for role in await self.get_user_roles(user_id) if role.active}

    async def get_user_roles(self, user_id: int) -> Sequence[Role]:
        """
        Get all Role entities assigned to a user.

        Args:
            user_id: User identifier.

        Returns:
            Sequence of assigned roles.
        """
        stmt = (
            select(Role)
            .join(UserRole, Role.id == UserRole.role_id)
            .where(UserRole.user_id == user_id)
        )
        return (await self.session.scalars(stmt)).all()


