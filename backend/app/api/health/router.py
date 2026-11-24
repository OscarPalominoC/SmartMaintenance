"""Liveness and readiness probes (Docker HEALTHCHECK, uptime monitors)."""

from fastapi import APIRouter, HTTPException, status

from app.core.dependencies import SessionDep
from app.repositories.health import database_is_ready
from app.schemas import HealthStatus

router = APIRouter(prefix="/health", tags=["Health"])


@router.get("", response_model=HealthStatus, response_model_exclude_none=True)
async def health() -> HealthStatus:
    """Return lightweight liveness response (kept for backwards compatibility)."""
    return HealthStatus(status="ok")


@router.get("/live", response_model=HealthStatus, response_model_exclude_none=True)
async def health_live() -> HealthStatus:
    """Liveness probe: the process is up and serving requests."""
    return HealthStatus(status="ok")


@router.get("/ready", response_model=HealthStatus, response_model_exclude_none=True)
async def health_ready(session: SessionDep) -> HealthStatus:
    """Readiness probe: the database answers a trivial query."""
    if not await database_is_ready(session):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database unavailable"
        )
    return HealthStatus(status="ok", database="ok")
