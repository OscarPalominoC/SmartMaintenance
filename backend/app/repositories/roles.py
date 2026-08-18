"""Roles and permissions persistence repository."""

from collections.abc import Sequence

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Module, Permission, Role, RolePermission, UserRole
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
