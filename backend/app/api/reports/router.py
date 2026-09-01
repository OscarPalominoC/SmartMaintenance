"""Reports and executive dashboard KPI routes."""

from collections.abc import Sequence

from fastapi import APIRouter, status

from app.core.dependencies import CurrentUser, SessionDep
from app.schemas import DashboardStats, ReportCreate, ReportPreviewResponse, ReportRead
from app.services.reports import ReportService

router = APIRouter(prefix="/reports", tags=["Reports"])


@router.post("/preview", response_model=ReportPreviewResponse)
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


@router.post("", response_model=ReportRead, status_code=status.HTTP_201_CREATED)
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


@router.get("", response_model=list[ReportRead])
async def list_reports(
    actor: CurrentUser, session: SessionDep
) -> Sequence[ReportRead]:
    """
    List generated reports for tenant.

    Args:
        actor: Authenticated actor.
        session: Database session.

    Returns:
        List of ReportRead schemas.
    """
    return await ReportService(session).list_reports(actor)


@router.get("/dashboard", response_model=DashboardStats)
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


@router.get("/{report_id}/download")
async def download_report(
    report_id: int, actor: CurrentUser, session: SessionDep
):
    """
    Download the generated report file.
    """
    return await ReportService(session).download_report(report_id, actor)
