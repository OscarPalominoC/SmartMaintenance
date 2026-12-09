"""Read-only audit logs router."""


from fastapi import APIRouter, Depends, Request

from app.core.dependencies import CurrentUser, SessionDep, require_owner_or_admin
from app.core.pagination import PageDep, build_page
from app.schemas import AuditLogRead, Page
from app.services.audit import AuditService

router = APIRouter(prefix="/audit", tags=["Audit"])


@router.get("", response_model=Page[AuditLogRead], dependencies=[Depends(require_owner_or_admin())])
async def list_audit_logs(
    actor: CurrentUser, session: SessionDep, request: Request, page: PageDep
) -> Page[AuditLogRead]:
    """
    One page of the tenant's audit log entries, newest first (C-24).

    Query: page[number] (from 1) and page[size] (1-100, default 50).

    Args:
        actor: Authenticated actor.
        session: Database session.
        request: Current request (for the page links).
        page: Requested page.

    Returns:
        Envelope with data, meta and links.
    """
    items, total = await AuditService(session).page_audit_logs(actor.company_id, page)
    return build_page(request, page, items, total, AuditLogRead)