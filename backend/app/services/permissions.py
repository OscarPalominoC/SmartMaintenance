"""Permission query and system catalog initialization service use cases."""

from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Module, Permission, Role
from app.repositories.roles import RoleRepository

SYSTEM_MODULES = [
    ("USERS", "Personal y Usuarios"),
    ("ROLES", "Roles y Permisos"),
    ("EQUIPMENT", "Equipos y Activos"),
    ("MAINTENANCE", "Mantenimiento y Planes"),
    ("WORK_ORDERS", "Órdenes de Trabajo"),
    ("REPORTS", "Reportes"),
    ("INCIDENTS", "Incidencias"),
    ("SIGNATURES", "Firmas y Evidencias"),
]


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

    async def ensure_system_catalog(self) -> tuple[dict[str, Module], dict[str, Permission]]:
        """Ensure all standard modules and standard permissions exist in the database."""
        # 1. Ensure Modules
        existing_modules = {m.code: m for m in (await self.session.scalars(select(Module))).all()}
        for code, name in SYSTEM_MODULES:
            if code not in existing_modules:
                mod = Module(code=code, name=name)
                self.session.add(mod)
                await self.session.flush()
                existing_modules[code] = mod

        # 2. Ensure Permissions for each module
        existing_perms = {p.code: p for p in (await self.session.scalars(select(Permission))).all()}
        for mod_code, _ in SYSTEM_MODULES:
            mod_id = existing_modules[mod_code].id
            perms_to_create = [
                (f"{mod_code}_READ", True, False, False, False),
                (f"{mod_code}_WRITE", True, True, False, False),
                (f"{mod_code}_DELETE", True, True, True, False),
                (f"{mod_code}_APPROVE", True, True, False, True),
                (f"{mod_code}_ALL", True, True, True, True),
            ]
            for code, r, w, d, a in perms_to_create:
                if code not in existing_perms:
                    p = Permission(module_id=mod_id, code=code, read=r, write=w, delete=d, approve=a)
                    self.session.add(p)
                    await self.session.flush()
                    existing_perms[code] = p

        # Flush, not commit: callers own the transaction. Committing here made
        # company registration non-atomic (C-03 code review).
        await self.session.flush()
        return existing_modules, existing_perms

    async def assign_default_role_permissions(self, roles: Sequence[Role], *, only_unset: bool = False) -> None:
        """
        Assign default permission matrices to system roles.

        Args:
            roles: Roles to set up; only system role codes get a matrix.
            only_unset: Skip roles that already hold permissions, so the owner's edits
                survive every restart (the app calls it this way on startup).
        """
        _, perms_map = await self.ensure_system_catalog()

        # Map role code to list of permission codes
        role_perm_defs: dict[str, list[str]] = {
            "OWNER": [
                "USERS_ALL", "ROLES_ALL", "EQUIPMENT_ALL", "MAINTENANCE_ALL",
                "WORK_ORDERS_ALL", "REPORTS_ALL", "INCIDENTS_ALL", "SIGNATURES_ALL"
            ],
            "ADMIN": [
                "USERS_ALL", "ROLES_READ", "EQUIPMENT_ALL", "MAINTENANCE_ALL",
                "WORK_ORDERS_ALL", "REPORTS_ALL", "INCIDENTS_ALL", "SIGNATURES_ALL"
            ],
            "WORKSHOP_MANAGER": [
                "USERS_READ", "ROLES_READ", "EQUIPMENT_WRITE", "MAINTENANCE_APPROVE",
                "WORK_ORDERS_APPROVE", "REPORTS_ALL", "INCIDENTS_APPROVE", "SIGNATURES_APPROVE"
            ],
            "SUPERVISOR": [
                "USERS_READ", "EQUIPMENT_READ", "MAINTENANCE_WRITE",
                "WORK_ORDERS_APPROVE", "REPORTS_READ", "INCIDENTS_APPROVE", "SIGNATURES_APPROVE"
            ],
            "FIELD_TECHNICIAN": [
                "EQUIPMENT_READ", "MAINTENANCE_READ", "WORK_ORDERS_WRITE",
                "REPORTS_READ", "INCIDENTS_WRITE", "SIGNATURES_WRITE"
            ],
            "OPERATOR": [
                # Operators execute the work orders assigned to them, like field technicians:
                # start, photos, signature and the request for review (09/12/2026).
                "EQUIPMENT_READ", "MAINTENANCE_READ", "WORK_ORDERS_WRITE", "INCIDENTS_WRITE", "SIGNATURES_WRITE"
            ],
            "EXTERNAL_CLIENT": [
                "EQUIPMENT_READ", "MAINTENANCE_READ", "WORK_ORDERS_READ",
                "REPORTS_READ", "INCIDENTS_READ", "SIGNATURES_READ"
            ],
        }

        for role in roles:
            if role.code in role_perm_defs:
                if only_unset and await self.roles.get_role_permissions(role.id):
                    continue
                perm_codes = role_perm_defs[role.code]
                perm_ids = [perms_map[c].id for c in perm_codes if c in perms_map]
                await self.roles.set_role_permissions(role.id, perm_ids)
        await self.session.flush()

    async def list_modules(self) -> Sequence[Module]:
        """
        List system modules.

        Returns:
            Sequence of functional modules.
        """
        # Read-only: the catalog is ensured (and committed) at startup in lifespan.
        return await self.roles.list_modules()

    async def list_permissions(self) -> Sequence[Permission]:
        """
        List system permissions catalog.

        Returns:
            Sequence of permissions.
        """
        # Read-only: the catalog is ensured (and committed) at startup in lifespan.
        return await self.roles.list_permissions()
