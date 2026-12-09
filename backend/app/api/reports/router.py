"""Reports and executive dashboard KPI routes."""


from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import FileResponse

from app.core.dependencies import ClientIP, CurrentUser, SessionDep, require_permission
from app.core.pagination import PageDep, build_page
from app.schemas import DashboardStats, Page, ReportCreate, ReportPreviewResponse, ReportRead
from app.services.reports import ReportService

router = APIRouter(prefix="/reports", tags=["Reports"])


@router.post("/preview", response_model=ReportPreviewResponse, dependencies=[Depends(require_permission("REPORTS", "read"))])
async def preview_report(
    payload: ReportCreate, actor: CurrentUser, session: SessionDep
) -> ReportPreviewResponse:
    """
    Get live preview metrics and equipment summary before generating report.

    Args:
        payload: Report parameters with selected equipment and dates.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        ReportPreviewResponse with calculated KPIs and trends.
    """
    return await ReportService(session).get_preview(payload, actor)


@router.post(
    "",
    response_model=ReportRead,
    status_code=status.HTTP_201_CREATED,
    # Generation writes a file and a row: REPORTS:write (read-only roles only list/download).
    dependencies=[Depends(require_permission("REPORTS", "write"))],
)
async def generate_report(
    payload: ReportCreate, actor: CurrentUser, session: SessionDep
) -> ReportRead:
    """
    Generate professional PDF, XLSX, or CSV report.

    Args:
        payload: Report generation parameters.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        ReportRead schema.
    """
    return await ReportService(session).generate_report(payload, actor)


@router.get("", response_model=Page[ReportRead], dependencies=[Depends(require_permission("REPORTS", "read"))])
async def list_reports(
    actor: CurrentUser, session: SessionDep, request: Request, page: PageDep
) -> Page[ReportRead]:
    """
    One page of the tenant's reports, newest first (C-24).

    Query: page[number] (from 1) and page[size] (1-100, default 50).

    Args:
        actor: Authenticated actor.
        session: Database session.
        request: Current request (for the page links).
        page: Requested page.

    Returns:
        Envelope with data, meta and links.
    """
    items, total = await ReportService(session).page_reports(actor, page)
    return build_page(request, page, items, total, ReportRead)


@router.get("/dashboard", response_model=DashboardStats, dependencies=[Depends(require_permission("REPORTS", "read"))])
async def get_dashboard_stats(
    actor: CurrentUser, session: SessionDep
) -> DashboardStats:
    """
    Get executive KPI metrics for dashboard summary.

    Args:
        actor: Authenticated actor.
        session: Database session.

    Returns:
        DashboardStats schema.
    """
    return await ReportService(session).get_dashboard_stats(actor)


@router.get("/{report_id}/download", response_class=FileResponse, dependencies=[Depends(require_permission("REPORTS", "read"))])
async def download_report(
    report_id: int, actor: CurrentUser, session: SessionDep, ip: ClientIP
) -> FileResponse:
    """
    Download the generated report file (audited).
    """
    return await ReportService(session).download_report(report_id, actor, ip)
