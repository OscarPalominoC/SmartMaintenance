"""ASGI application entry point."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from app.database.base import Base
from app.database.session import engine, SessionLocal
from app.models import Company, User, Role, UserRole, Category, Equipment, WorkOrder, Incident
from app.api.alerts.router import router as alert_router
from app.api.audit.router import router as audit_router
from app.api.auth.router import router as auth_router
from app.api.categories.router import router as category_router
from app.api.companies.router import router as company_router
from app.api.equipments.router import router as equipment_router
from app.api.incidents.router import router as incident_router
from app.api.maintenance.router import router as maintenance_router
from app.api.permissions.router import router as permission_router
from app.api.reports.router import router as report_router
from app.api.roles.router import router as role_router
from app.api.users.router import router as user_router
from app.api.work_orders.router import router as work_order_router


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Manage application lifetime and ensure database schema is prepared."""
    from app.models import DATABASE_SCHEMA
    from sqlalchemy import text

    async with engine.begin() as conn:
        if not str(engine.url).startswith("sqlite"):
            await conn.execute(text(f'CREATE SCHEMA IF NOT EXISTS "{DATABASE_SCHEMA}";'))
        await conn.run_sync(Base.metadata.create_all)
    yield


app = FastAPI(
    title="SmartMaintenance Lite API",
    version="1.0.0",
    description="SaaS Multi-tenant Equipment Maintenance API",
    lifespan=lifespan,
)

# Enable CORS for frontend clients
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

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


@app.get("/health", tags=["Health"])
async def health() -> dict[str, str]:
    """Return lightweight liveness response."""
    return {"status": "ok"}
