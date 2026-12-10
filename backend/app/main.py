"""ASGI application entry point."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api.alerts.router import router as alert_router
from app.api.audit.router import router as audit_router
from app.api.auth.router import router as auth_router
from app.api.categories.router import router as category_router
from app.api.companies.router import router as company_router
from app.api.equipments.router import router as equipment_router
from app.api.evidences.router import router as evidence_router
from app.api.health.router import router as health_router
from app.api.incidents.router import router as incident_router
from app.api.maintenance.router import router as maintenance_router
from app.api.notifications.router import router as notification_router
from app.api.permissions.router import router as permission_router
from app.api.reports.router import router as report_router
from app.api.roles.router import router as role_router
from app.api.search.router import router as search_router
from app.api.signatures.router import router as signature_router
from app.api.users.router import router as user_router
from app.api.work_orders.router import router as work_order_router
from app.core.config import get_settings
from app.core.problems import register_problem_handlers, register_request_id
from app.core.spa import register_spa
from app.database.base import Base
from app.database.migrations import assert_schema_is_current
from app.database.session import SessionLocal, engine

logger = logging.getLogger(__name__)

# Advisory lock key that serializes the startup catalog seeding across processes.
_CATALOG_SEED_LOCK = 0x534D_4341

@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Manage application lifetime and ensure database schema is prepared."""
    if engine.dialect.name == "sqlite":
        # Development and tests: SQLite builds the current schema directly.
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
    else:
        # PostgreSQL: the schema belongs to Alembic (C-19); `alembic upgrade head` runs
        # before the app starts (see Dockerfile). Refuse to serve an outdated schema.
        async with engine.connect() as conn:
            await conn.run_sync(assert_schema_is_current)

    # Initialize standard modules and permissions catalog
    async with SessionLocal() as session:
        from sqlalchemy import select

        from app.models import Role
        from app.services.permissions import PermissionService

        if engine.dialect.name == "postgresql":
            # Several app processes may start at once: seed the catalogs one at a time.
            await session.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": _CATALOG_SEED_LOCK})
        perm_service = PermissionService(session)
        await perm_service.ensure_system_catalog()
        system_roles = (await session.scalars(select(Role).where(Role.system == True))).all()
        if system_roles:
            # Only roles with no permissions at all: never undo what the owner edited.
            await perm_service.assign_default_role_permissions(system_roles, only_unset=True)

        # Base catalogs that fresh databases (create_all, no init SQL) must contain.
        from app.services.maintenance import MaintenanceService

        await MaintenanceService(session).ensure_default_types()
        await session.commit()

        # Token issue stamps must stay after every stored session cut-off (C-04).
        from app.repositories.revoked_tokens import seed_issue_clock

        await seed_issue_clock(session)

    # Daily alert emails (C-14), only when ALERT_EMAIL_HOUR_UTC is set.
    from app.jobs.daily_alerts import start_scheduler

    digest_task = start_scheduler()
    try:
        yield
    finally:
        if digest_task is not None:
            digest_task.cancel()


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
app.include_router(evidence_router, prefix="/api/v1")
app.include_router(signature_router, prefix="/api/v1")
app.include_router(incident_router, prefix="/api/v1")
app.include_router(report_router, prefix="/api/v1")
app.include_router(audit_router, prefix="/api/v1")
app.include_router(alert_router, prefix="/api/v1")
app.include_router(notification_router, prefix="/api/v1")
app.include_router(search_router, prefix="/api/v1")
app.include_router(health_router)



# The SPA catch-all must be registered after every API route (ADR-010).
register_spa(app, settings.static_dir)
