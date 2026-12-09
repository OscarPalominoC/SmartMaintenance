"""ASGI application entry point."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError

from app.core.config import get_settings
from app.core.problems import register_problem_handlers, register_request_id
from app.core.spa import register_spa

from app.database.base import Base
from app.database.session import engine, SessionLocal
from app.models import Company, User, Role, UserRole, Category, Equipment, WorkOrder, Incident
from app.api.alerts.router import router as alert_router
from app.api.audit.router import router as audit_router
from app.api.auth.router import router as auth_router
from app.api.categories.router import router as category_router
from app.api.companies.router import router as company_router
from app.api.equipments.router import router as equipment_router
from app.api.health.router import router as health_router
from app.api.incidents.router import router as incident_router
from app.api.maintenance.router import router as maintenance_router
from app.api.notifications.router import router as notification_router
from app.api.permissions.router import router as permission_router
from app.api.reports.router import router as report_router
from app.api.roles.router import router as role_router
from app.api.search.router import router as search_router
from app.api.users.router import router as user_router
from app.api.work_orders.router import router as work_order_router



logger = logging.getLogger(__name__)

# PostgreSQL SQLSTATEs meaning "object does not exist yet" (fresh database).
_MISSING_OBJECT_SQLSTATES = frozenset({"42P01", "42704"})  # undefined_table, undefined_object


def is_missing_object_error(exc: DBAPIError) -> bool:
    """Return True when a legacy upgrade failed only because its target does not exist."""
    return getattr(exc.orig, "sqlstate", None) in _MISSING_OBJECT_SQLSTATES


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Manage application lifetime and ensure database schema is prepared."""
    from app.models import DATABASE_SCHEMA
    from sqlalchemy import text

    async with engine.begin() as conn:
        if not str(engine.url).startswith("sqlite"):
            await conn.execute(text(f'CREATE SCHEMA IF NOT EXISTS "{DATABASE_SCHEMA}";'))
            
            # Incremental upgrades for databases created by older versions.
            # Each statement runs in its own SAVEPOINT: on a fresh database the
            # type/tables do not exist yet, and a failed statement must not abort
            # the outer transaction (create_all builds the current schema next).
            legacy_upgrades = (
                f"ALTER TYPE {DATABASE_SCHEMA}.estado_orden_trabajo ADD VALUE IF NOT EXISTS 'IN_REVIEW';",
                f"ALTER TABLE {DATABASE_SCHEMA}.reportes ADD COLUMN IF NOT EXISTS formato VARCHAR(10) DEFAULT 'PDF';",
                f"ALTER TABLE {DATABASE_SCHEMA}.ordenes_trabajo ADD COLUMN IF NOT EXISTS horas_estimadas FLOAT;",
                # C-08: sensitive-action audit events and their context.
                f"ALTER TYPE {DATABASE_SCHEMA}.accion_auditoria ADD VALUE IF NOT EXISTS 'DOWNLOAD';",
                f"ALTER TYPE {DATABASE_SCHEMA}.accion_auditoria ADD VALUE IF NOT EXISTS 'PERMISSION_CHANGE';",
                f"ALTER TYPE {DATABASE_SCHEMA}.accion_auditoria ADD VALUE IF NOT EXISTS 'DEACTIVATE';",
                f"ALTER TYPE {DATABASE_SCHEMA}.accion_auditoria ADD VALUE IF NOT EXISTS 'REACTIVATE';",
                f"ALTER TYPE {DATABASE_SCHEMA}.accion_auditoria ADD VALUE IF NOT EXISTS 'STATUS_CHANGE';",
                f"ALTER TABLE {DATABASE_SCHEMA}.auditoria ADD COLUMN IF NOT EXISTS detalle TEXT;",
                # C-10: correlation id of the request that produced the entry.
                f"ALTER TABLE {DATABASE_SCHEMA}.auditoria ADD COLUMN IF NOT EXISTS request_id VARCHAR(64);",
            )
            for statement in legacy_upgrades:
                try:
                    async with conn.begin_nested():
                        await conn.execute(text(statement))
                except DBAPIError as exc:
                    if not is_missing_object_error(exc):
                        # Permissions, locks, syntax...: visible, the schema may be incomplete.
                        logger.warning("Legacy schema upgrade failed: %s (%s)", statement, exc.orig)
                    else:
                        logger.debug("Skipped legacy schema upgrade (object absent): %s", statement)

        await conn.run_sync(Base.metadata.create_all)

    # Initialize standard modules and permissions catalog
    async with SessionLocal() as session:
        from app.services.permissions import PermissionService
        from app.models import Role
        from sqlalchemy import select

        perm_service = PermissionService(session)
        await perm_service.ensure_system_catalog()
        system_roles = (await session.scalars(select(Role).where(Role.system == True))).all()
        if system_roles:
            await perm_service.assign_default_role_permissions(system_roles)

        # Base catalogs that fresh databases (create_all, no init SQL) must contain.
        from app.services.maintenance import MaintenanceService

        await MaintenanceService(session).ensure_default_types()
        await session.commit()

        # Token issue stamps must stay after every stored session cut-off (C-04).
        from app.repositories.revoked_tokens import seed_issue_clock

        await seed_issue_clock(session)

    yield


settings = get_settings()

app = FastAPI(
    title="SmartMaintenance Lite API",
    version="1.0.0",
    description="SaaS Multi-tenant Equipment Maintenance API",
    lifespan=lifespan,
    root_path=settings.root_path,
)

# RFC 7807 errors that keep `detail`, and X-Request-ID on every response (C-10).
# Registered before CORS so CORS stays outermost and also covers error responses.
register_problem_handlers(app)

# Enable CORS for frontend clients
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    # A cross-origin SPA must read the server-chosen download name (C-06)
    # and the correlation id it quotes when reporting an error (C-10).
    expose_headers=["Content-Disposition", "X-Request-ID"],
)
# Outermost: every response, CORS preflights included, gets an X-Request-ID (C-10).
register_request_id(app)


# Register routers under /api/v1
app.include_router(auth_router, prefix="/api/v1")
app.include_router(company_router, prefix="/api/v1")
app.include_router(user_router, prefix="/api/v1")
app.include_router(role_router, prefix="/api/v1")
app.include_router(permission_router, prefix="/api/v1")
app.include_router(category_router, prefix="/api/v1")
app.include_router(equipment_router, prefix="/api/v1")
app.include_router(maintenance_router, prefix="/api/v1")
app.include_router(work_order_router, prefix="/api/v1")
app.include_router(incident_router, prefix="/api/v1")
app.include_router(report_router, prefix="/api/v1")
app.include_router(audit_router, prefix="/api/v1")
app.include_router(alert_router, prefix="/api/v1")
app.include_router(notification_router, prefix="/api/v1")
app.include_router(search_router, prefix="/api/v1")
app.include_router(health_router)



# The SPA catch-all must be registered after every API route (ADR-010).
register_spa(app, settings.static_dir)
