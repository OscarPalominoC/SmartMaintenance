"""Reporting and executive dashboard KPIs service use cases."""

from collections.abc import Sequence

from sqlalchemy.ext.asyncio import AsyncSession

from app.enums import CalendarStatus, EquipmentStatus, IncidentStatus, WorkOrderStatus
from app.models import Report, User
from app.repositories.equipment import EquipmentRepository
from app.repositories.incidents import IncidentRepository
from app.repositories.maintenance import MaintenanceCalendarRepository
from app.repositories.reports import ReportRepository
from app.repositories.work_orders import WorkOrderRepository
from app.schemas import DashboardStats, ReportCreate


class ReportService:
    """Business operations for report generation and executive metrics."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize ReportService.

        Args:
            session: Active database session.
        """
        self.session = session
        self.reports = ReportRepository(session)
        self.equipment = EquipmentRepository(session)
        self.work_orders = WorkOrderRepository(session)
        self.incidents = IncidentRepository(session)
        self.calendar = MaintenanceCalendarRepository(session)

    async def generate_report(self, payload: ReportCreate, actor: User) -> Report:
        """
        Generate a PDF or Excel report metadata record.

        Args:
            payload: Report parameters payload.
            actor: Requesting user entity.

        Returns:
            Generated Report model entity.
        """
        report = Report(
            company_id=actor.company_id,
            user_id=actor.id,
            type=payload.type,
            start_date=payload.start_date,
            end_date=payload.end_date,
            file_path=f"/exports/{actor.company_id}_{payload.type.lower()}_report.pdf",
        )
        await self.reports.add(report)
        await self.reports.save()
        return await self.reports.refresh(report)

    async def list_reports(self, actor: User) -> Sequence[Report]:
        """
        List generated reports for tenant company.

        Args:
            actor: Requesting user entity.

        Returns:
            Sequence of Report entities.
        """
        return await self.reports.list_by_company(actor.company_id)

    async def get_dashboard_stats(self, actor: User) -> DashboardStats:
        """
        Calculate executive KPI dashboard statistics for tenant company.

        Args:
            actor: Requesting user entity.

        Returns:
            DashboardStats metrics schema.
        """
        all_equipment = await self.equipment.list_by_company(actor.company_id)
        active_eq = [e for e in all_equipment if e.status == EquipmentStatus.ACTIVE]

        orders = await self.work_orders.list_by_company(actor.company_id)
        open_orders = [o for o in orders if o.status in {WorkOrderStatus.OPEN, WorkOrderStatus.ASSIGNED}]
        in_prog_orders = [o for o in orders if o.status == WorkOrderStatus.IN_PROGRESS]
        comp_orders = [o for o in orders if o.status == WorkOrderStatus.COMPLETED]

        all_incidents = await self.incidents.list_by_company(actor.company_id)
        open_inc = [i for i in all_incidents if i.status in {IncidentStatus.OPEN, IncidentStatus.IN_PROGRESS}]

        cal_items = await self.calendar.list_by_company(actor.company_id)
        overdue_cal = [c for c in cal_items if c.status == CalendarStatus.OVERDUE]

        return DashboardStats(
            total_equipment=len(all_equipment),
            active_equipment=len(active_eq),
            open_work_orders=len(open_orders),
            in_progress_work_orders=len(in_prog_orders),
            completed_work_orders=len(comp_orders),
            open_incidents=len(open_inc),
            overdue_maintenances=len(overdue_cal),
        )
