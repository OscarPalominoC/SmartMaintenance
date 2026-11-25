"""Read-only audit logs router."""

from collections.abc import Sequence

from fastapi import APIRouter, Query

from app.core.dependencies import CurrentUser, SessionDep
from app.schemas import AuditLogRead
from app.services.audit import AuditService

router = APIRouter(prefix="/audit", tags=["Audit"])


@router.get("", response_model=list[AuditLogRead])
async def list_audit_logs(
    actor: CurrentUser, session: SessionDep, limit: int = Query(100, ge=1, le=500)
) -> Sequence[AuditLogRead]:
    """
    Query audit log entries (read-only per plan).

    Args:
        actor: Authenticated actor.
        session: Database session.
        limit: Limit count.

    Returns:
        List of AuditLogRead schemas.
    """
    return await AuditService(session).list_audit_logs(actor.company_id, limit)
