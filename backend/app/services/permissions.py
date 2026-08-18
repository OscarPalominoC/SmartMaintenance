"""Permission query service use cases."""

from collections.abc import Sequence

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Module, Permission
from app.repositories.roles import RoleRepository


class PermissionService:
    """Read service for system modules and granular permissions catalog."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize PermissionService.

        Args:
            session: Active database session.
        """
        self.session = session
        self.roles = RoleRepository(session)

    async def list_modules(self) -> Sequence[Module]:
        """
        List system modules.

        Returns:
            Sequence of functional modules.
        """
        return await self.roles.list_modules()

    async def list_permissions(self) -> Sequence[Permission]:
        """
        List system permissions catalog.

        Returns:
            Sequence of permissions.
        """
        return await self.roles.list_permissions()
