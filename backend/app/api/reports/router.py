"""Reports and executive dashboard KPI routes."""

from collections.abc import Sequence

from fastapi import APIRouter, status

from app.core.dependencies import CurrentUser, SessionDep
from app.schemas import DashboardStats, ReportCreate, ReportRead
from app.services.reports import ReportService

router = APIRouter(prefix="/reports", tags=["Reports"])


@router.post("", response_model=ReportRead, status_code=status.HTTP_201_CREATED)
async def generate_report(
    payload: ReportCreate, actor: CurrentUser, session: SessionDep
) -> ReportRead:
    """
    Generate PDF or Excel report.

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
