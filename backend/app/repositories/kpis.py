"""Reliability and backlog KPIs aggregated in SQL (C-25).

Every query filters by the tenant's ``company_id`` (the calendar through plan -> equipment)
and returns aggregates only: no row of the tenant is loaded into Python. The SQL runs on
PostgreSQL and SQLite (tests); the two dialect-specific pieces (hours between two
timestamps, a month key) live in ``_hours_between`` and ``_month_key``.

Definitions (backend/docs/kpis.md):
- Repair: a COMPLETED work order that is not a preventive occurrence (``calendar_id`` null)
  with a start and a completion not earlier than the start.
- MTTR: mean repair hours; P50/P90 by nearest rank.
- Failure: an incident reported in the window.
- MTBF: (equipment hours in the window - repair hours) / failures.
- Availability: MTBF / (MTBF + MTTR), a 0..1 fraction.
- Preventive compliance: completed / occurrences due in [window start, today).
"""

import math
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import (
    ColumnElement,
    DateTime,
    Select,
    and_,
    bindparam,
    case,
    func,
    literal,
    or_,
    select,
)
from sqlalchemy.ext.asyncio import AsyncSession

from app.enums import CalendarStatus, IncidentStatus, WorkOrderStatus
from app.models import Equipment, Incident, MaintenanceCalendar, MaintenancePlan, WorkOrder


@dataclass(frozen=True)
class RepairStats:
    """MTTR figures of a set of repairs (None without repairs)."""

    count: int
    total_hours: float
    mean_hours: float | None
    p50_hours: float | None
    p90_hours: float | None


@dataclass(frozen=True)
class Reliability:
    """MTTR, MTBF and availability of a tenant over a window."""

    window_days: int
    repairs: RepairStats
    failures: int
    exposure_hours: float
    mtbf_hours: float | None
    availability: float | None


@dataclass(frozen=True)
class CalendarCounts:
    """Preventive occurrences: overdue, upcoming and compliance in the window."""

    overdue: int
    upcoming: int
    due_in_window: int
    completed_in_window: int

    @property
    def compliance_rate(self) -> float | None:
        """Completed / due as a 0..100 percentage, None when nothing was due."""
        if self.due_in_window == 0:
            return None
        return round(self.completed_in_window / self.due_in_window * 100.0, 1)


@dataclass(frozen=True)
class MonthPoint:
    """Completed work orders and scheduled occurrences of one month (YYYY-MM)."""

    month: str
    completed: int
    scheduled: int


def availability_of(mtbf: float | None, mttr: float | None) -> float | None:
    """MTBF / (MTBF + MTTR) as a 0..1 fraction; None when either is unknown."""
    if mtbf is None or mttr is None or mtbf + mttr <= 0:
        return None
    return mtbf / (mtbf + mttr)


def month_starts(today: date, months: int) -> list[date]:
    """First day of the ``months`` months ending with ``today``'s month, oldest first."""
    starts = []
    year, month = today.year, today.month
    for _ in range(months):
        starts.append(date(year, month, 1))
        month -= 1
        if month == 0:
            year, month = year - 1, 12
    return starts[::-1]


class KpiRepository:
    """SQL aggregates behind the dashboard and the report summary."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.dialect = session.get_bind().dialect.name

    # --- dialect helpers ---------------------------------------------------------------

    def _hours_between(self, start: ColumnElement[datetime], end: ColumnElement[datetime]) -> ColumnElement[Any]:
        # PostgreSQL's extract gives a Decimal, SQLite a float: callers convert with float().
        if self.dialect == "postgresql":
            return func.extract("epoch", end - start) / 3600.0
        return (func.julianday(end) - func.julianday(start)) * 24.0

    def _month_key(self, column: ColumnElement[datetime] | ColumnElement[date], *, instant: bool) -> ColumnElement[str]:
        """YYYY-MM of a date, or of an instant read in UTC (not in the session's zone)."""
        if self.dialect == "postgresql":
            return func.to_char(func.timezone("UTC", column) if instant else column, "YYYY-MM")
        return func.strftime("%Y-%m", column)

    @staticmethod
    def _instant(name: str, value: datetime) -> ColumnElement[datetime]:
        return bindparam(name, value, type_=DateTime(timezone=True))

    # --- counts --------------------------------------------------------------------------

    async def equipment_by_status(self, company_id: int) -> dict[str, int]:
        """Equipment of the tenant per status."""
        rows = await self.session.execute(
            select(Equipment.status, func.count())
            .where(Equipment.company_id == company_id)
            .group_by(Equipment.status)
        )
        return {str(status): int(n) for status, n in rows.all()}

    async def work_orders_by_status(self, company_id: int) -> dict[str, int]:
        """Work orders of the tenant per status."""
        rows = await self.session.execute(
            select(WorkOrder.status, func.count())
            .where(WorkOrder.company_id == company_id)
            .group_by(WorkOrder.status)
        )
        return {str(status): int(n) for status, n in rows.all()}

    async def open_incidents(self, company_id: int) -> int:
        """Incidents still open or in progress."""
        return int(
            await self.session.scalar(
                select(func.count())
                .select_from(Incident)
                .where(
                    Incident.company_id == company_id,
                    Incident.status.in_([IncidentStatus.OPEN, IncidentStatus.IN_PROGRESS]),
                )
            )
            or 0
        )

    def _calendar_of(self, company_id: int, *columns: ColumnElement[Any]) -> Select[Any]:
        return (
            select(*columns)
            .select_from(MaintenanceCalendar)
            .join(MaintenancePlan, MaintenancePlan.id == MaintenanceCalendar.plan_id)
            .join(Equipment, Equipment.id == MaintenancePlan.equipment_id)
            .where(Equipment.company_id == company_id)
        )

    async def calendar_counts(self, company_id: int, today: date, window_days: int) -> CalendarCounts:
        """Overdue (late and not done), upcoming, and compliance of the occurrences due in the window."""
        date_col = MaintenanceCalendar.scheduled_date
        status = MaintenanceCalendar.status
        # A SKIPPED occurrence was decided not to be done: neither overdue nor due (C-45).
        not_done = status.not_in([CalendarStatus.COMPLETED, CalendarStatus.SKIPPED])
        window_start = today - timedelta(days=window_days)
        in_window = and_(date_col >= window_start, date_col < today, status != CalendarStatus.SKIPPED)

        def count_if(condition: ColumnElement[bool]) -> ColumnElement[int]:
            return func.coalesce(func.sum(case((condition, 1), else_=0)), 0)

        row = (
            await self.session.execute(
                self._calendar_of(
                    company_id,
                    count_if(and_(not_done, or_(date_col < today, status == CalendarStatus.OVERDUE))),
                    count_if(and_(status == CalendarStatus.PENDING, date_col >= today)),
                    count_if(in_window),
                    count_if(and_(in_window, status == CalendarStatus.COMPLETED)),
                )
            )
        ).one()
        return CalendarCounts(int(row[0]), int(row[1]), int(row[2]), int(row[3]))

    # --- reliability ---------------------------------------------------------------------

    def _repair_filter(
        self,
        company_id: int,
        since: datetime | None,
        until: datetime | None,
        equipment_ids: Sequence[int] | None,
    ) -> list[ColumnElement[bool]]:
        conditions: list[ColumnElement[bool]] = [
            WorkOrder.company_id == company_id,
            WorkOrder.status == WorkOrderStatus.COMPLETED,
            WorkOrder.calendar_id.is_(None),
            WorkOrder.start_date.is_not(None),
            WorkOrder.completion_date.is_not(None),
            WorkOrder.completion_date >= WorkOrder.start_date,
        ]
        if since is not None:
            conditions.append(WorkOrder.completion_date >= self._instant("repairs_since", since))
        if until is not None:
            conditions.append(WorkOrder.completion_date <= self._instant("repairs_until", until))
        if equipment_ids is not None:
            conditions.append(WorkOrder.equipment_id.in_(list(equipment_ids)))
        return conditions

    async def repair_stats(
        self,
        company_id: int,
        *,
        since: datetime | None = None,
        until: datetime | None = None,
        equipment_ids: Sequence[int] | None = None,
    ) -> RepairStats:
        """MTTR of the tenant's repairs completed in [since, until] (both optional)."""
        hours = self._hours_between(WorkOrder.start_date, WorkOrder.completion_date)  # type: ignore[arg-type]
        conditions = self._repair_filter(company_id, since, until, equipment_ids)
        count, total = (
            await self.session.execute(select(func.count(), func.coalesce(func.sum(hours), 0.0)).where(*conditions))
        ).one()
        count = int(count)
        if count == 0:
            return RepairStats(0, 0.0, None, None, None)

        async def nearest_rank(p: float) -> float:
            # Nearest-rank percentile: the ceil(p*n)-th smallest value (portable, no
            # percentile_cont in SQLite).
            offset = max(math.ceil(p * count) - 1, 0)
            value = await self.session.scalar(
                select(hours).where(*conditions).order_by(hours, WorkOrder.id).limit(1).offset(offset)
            )
            return float(value or 0.0)

        total = float(total)
        return RepairStats(count, total, total / count, await nearest_rank(0.5), await nearest_rank(0.9))

    async def failures(self, company_id: int, since: datetime, until: datetime) -> int:
        """Incidents reported in [since, until]."""
        return int(
            await self.session.scalar(
                select(func.count())
                .select_from(Incident)
                .where(
                    Incident.company_id == company_id,
                    Incident.reported_at >= self._instant("failures_since", since),
                    Incident.reported_at <= self._instant("failures_until", until),
                )
            )
            or 0
        )

    async def exposure_hours(self, company_id: int, since: datetime, until: datetime) -> float:
        """Equipment hours in [since, until]: each equipment counts from max(since, its creation)."""
        start = self._instant("exposure_since", since)
        end = self._instant("exposure_until", until)
        window_hours = (until - since).total_seconds() / 3600.0
        per_equipment = case(
            (Equipment.created_at <= start, literal(window_hours)),
            else_=self._hours_between(Equipment.created_at, end),  # type: ignore[arg-type]
        )
        total = await self.session.scalar(
            select(func.coalesce(func.sum(per_equipment), 0.0)).where(
                Equipment.company_id == company_id, Equipment.created_at <= end
            )
        )
        return max(float(total or 0.0), 0.0)

    async def reliability(self, company_id: int, now: datetime, window_days: int) -> Reliability:
        """MTTR, MTBF and availability over the last ``window_days`` days."""
        since = now - timedelta(days=window_days)
        repairs = await self.repair_stats(company_id, since=since, until=now)
        failures = await self.failures(company_id, since, now)
        exposure = await self.exposure_hours(company_id, since, now)
        mtbf = max(exposure - repairs.total_hours, 0.0) / failures if failures else None
        return Reliability(
            window_days=window_days,
            repairs=repairs,
            failures=failures,
            exposure_hours=exposure,
            mtbf_hours=mtbf,
            availability=availability_of(mtbf, repairs.mean_hours),
        )

    # --- rankings and trends -------------------------------------------------------------

    async def top_failing_equipment(self, company_id: int, since: datetime, limit: int = 5) -> list[dict[str, object]]:
        """Equipment with the most incidents since ``since``, most first."""
        n = func.count(Incident.id).label("n")
        rows = await self.session.execute(
            select(Equipment.id, Equipment.code, Equipment.name, n)
            .join(Incident, Incident.equipment_id == Equipment.id)
            .where(
                Equipment.company_id == company_id,
                Incident.company_id == company_id,
                Incident.reported_at >= self._instant("top_since", since),
            )
            .group_by(Equipment.id, Equipment.code, Equipment.name)
            .order_by(n.desc(), Equipment.code)
            .limit(limit)
        )
        return [
            {"equipment_id": eq_id, "code": code, "name": name, "incidents_count": int(count)}
            for eq_id, code, name, count in rows.all()
        ]

    async def monthly_trend(self, company_id: int, today: date, months: int = 6) -> list[MonthPoint]:
        """Completed work orders (by closing month) and scheduled occurrences per month."""
        starts = month_starts(today, months)
        first = starts[0]
        first_instant = datetime(first.year, first.month, 1, tzinfo=UTC)
        closing_month = self._month_key(WorkOrder.completion_date, instant=True)  # type: ignore[arg-type]
        completed_rows = await self.session.execute(
            select(closing_month, func.count())
            .where(
                WorkOrder.company_id == company_id,
                WorkOrder.status == WorkOrderStatus.COMPLETED,
                WorkOrder.completion_date >= self._instant("trend_since", first_instant),
            )
            .group_by(closing_month)
        )
        completed = {str(key): int(n) for key, n in completed_rows.all()}
        scheduled_month = self._month_key(MaintenanceCalendar.scheduled_date, instant=False)  # type: ignore[arg-type]
        scheduled_rows = await self.session.execute(
            self._calendar_of(company_id, scheduled_month, func.count())
            .where(MaintenanceCalendar.scheduled_date >= first)
            .group_by(scheduled_month)
        )
        scheduled = {str(key): int(n) for key, n in scheduled_rows.all()}
        keys = [start.strftime("%Y-%m") for start in starts]
        return [MonthPoint(key, completed.get(key, 0), scheduled.get(key, 0)) for key in keys]
