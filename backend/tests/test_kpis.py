"""C-25: reliability KPIs aggregated in SQL, without invented fallbacks, and the indexes
that keep the common tenant queries cheap.

KPI definitions (backend/docs/kpis.md):
- Window: the last 90 days (``reliability_window_days``).
- Repair: a COMPLETED work order that is not a preventive occurrence (``calendar_id`` null),
  with start and completion, completed inside the window. MTTR = mean repair hours; P50/P90
  by nearest rank.
- Failure: an incident reported inside the window.
- MTBF = (equipment hours in the window - repair hours) / failures.
- Availability = MTBF / (MTBF + MTTR), a 0..1 fraction.
- Preventive compliance = completed / due occurrences scheduled in [today - 90 d, today).
Without data a KPI is null: never a placeholder number.
"""

import asyncio
import os
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, select, update

from app.database.base import Base
from app.database.session import engine
from app.main import app

API = "/api/v1"
PASSWORD = "Password123*"


async def _reset_database() -> None:
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)


@pytest.fixture(autouse=True)
def clean_database() -> None:
    asyncio.run(_reset_database())


def _register(client: TestClient, tag: str) -> dict[str, str]:
    res = client.post(
        f"{API}/auth/register",
        json={
            "company": {"name": f"KPI {tag}", "nit": f"NIT-KPI-{tag}"},
            "first_name": "Olga",
            "last_name": "Owner",
            "email": f"owner-{tag}@kpi-example.com",
            "password": PASSWORD,
        },
    )
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _user(client: TestClient, owner: dict[str, str], email: str, role_code: str) -> dict[str, str]:
    roles = {r["code"]: r["id"] for r in client.get(f"{API}/roles", headers=owner).json()}
    created = client.post(
        f"{API}/users",
        headers=owner,
        json={"first_name": "Ana", "last_name": "User", "email": email, "password": PASSWORD, "role_id": roles[role_code]},
    )
    assert created.status_code == 201, created.text
    token = client.post(f"{API}/auth/login", json={"email": email, "password": PASSWORD}).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _company_id(client: TestClient, headers: dict[str, str]) -> int:
    return int(client.get(f"{API}/auth/me", headers=headers).json()["company_id"])


def _now() -> datetime:
    return datetime.now(UTC)


def _today() -> date:
    return _now().date()


async def _seed_reliability(
    company_id: int, *, equipment: int = 2, created_days_ago: int = 200, session_factory: Any = None
) -> dict[str, int]:
    """A known dataset for one company (see the module docstring for the expected KPIs)."""
    from app.database.session import SessionLocal
    from app.enums import CalendarStatus, IncidentStatus, WorkOrderStatus
    from app.models import (
        Equipment,
        Incident,
        MaintenanceCalendar,
        MaintenancePlan,
        MaintenanceType,
        WorkOrder,
    )

    now = _now()
    async with (session_factory or SessionLocal)() as session:
        eqs = [
            Equipment(company_id=company_id, code=f"KPI-{company_id}-{i}", name=f"Equipo {i}")
            for i in range(equipment)
        ]
        session.add_all(eqs)
        await session.flush()
        # Exposure: every equipment existed during the whole 90-day window.
        await session.execute(
            update(Equipment)
            .where(Equipment.company_id == company_id)
            .values(created_at=now - timedelta(days=created_days_ago))
        )
        mtype = (await session.scalars(select(MaintenanceType).limit(1))).first()
        if mtype is None:
            mtype = MaintenanceType(code=f"PREV{company_id}", name="Preventivo", company_id=company_id)
            session.add(mtype)
            await session.flush()
        plan = MaintenancePlan(equipment_id=eqs[0].id, maintenance_type_id=mtype.id, frequency_days=30)
        session.add(plan)
        await session.flush()
        done = MaintenanceCalendar(plan_id=plan.id, scheduled_date=_today() - timedelta(days=10),
                                   status=CalendarStatus.COMPLETED)
        late = MaintenanceCalendar(plan_id=plan.id, scheduled_date=_today() - timedelta(days=5),
                                   status=CalendarStatus.PENDING)
        upcoming = MaintenanceCalendar(plan_id=plan.id, scheduled_date=_today(), status=CalendarStatus.PENDING)
        session.add_all([done, late, upcoming])
        await session.flush()

        def repair(hours: float, completed_days_ago: float, calendar_id: int | None = None) -> WorkOrder:
            end = now - timedelta(days=completed_days_ago)
            return WorkOrder(
                company_id=company_id, equipment_id=eqs[0].id, status=WorkOrderStatus.COMPLETED,
                start_date=end - timedelta(hours=hours), completion_date=end, calendar_id=calendar_id,
            )

        session.add_all([
            repair(2, 1), repair(4, 2), repair(12, 3),          # MTTR 6 h, P50 4 h, P90 12 h
            repair(100, 120),                                   # outside the window
            repair(50, 9, calendar_id=done.id),                 # preventive: not a repair
            WorkOrder(company_id=company_id, equipment_id=eqs[0].id, status=WorkOrderStatus.OPEN),
            WorkOrder(company_id=company_id, equipment_id=eqs[1].id, status=WorkOrderStatus.IN_PROGRESS,
                      start_date=now - timedelta(hours=1)),
        ])
        session.add_all([
            Incident(company_id=company_id, equipment_id=eqs[0].id, reported_at=now - timedelta(days=1)),
            Incident(company_id=company_id, equipment_id=eqs[0].id, reported_at=now - timedelta(days=30)),
            Incident(company_id=company_id, equipment_id=eqs[1].id, reported_at=now - timedelta(days=60),
                     status=IncidentStatus.CLOSED),
            Incident(company_id=company_id, equipment_id=eqs[1].id, reported_at=now - timedelta(days=100),
                     status=IncidentStatus.CLOSED),  # outside the window
        ])
        await session.commit()
        return {"eq0": eqs[0].id, "eq1": eqs[1].id}


def test_dashboard_without_data_returns_null_kpis_not_placeholders() -> None:
    with TestClient(app) as client:
        owner = _register(client, "empty")
        res = client.get(f"{API}/reports/dashboard", headers=owner)
        assert res.status_code == 200, res.text
        body = res.json()
        for kpi in ("mttr_hours", "mttr_p50_hours", "mttr_p90_hours", "mtbf_hours", "availability",
                    "preventive_compliance_rate"):
            assert body[kpi] is None, kpi
        assert body["reliability_window_days"] == 90
        assert body["failures_count"] == 0 and body["repairs_count"] == 0
        assert body["total_equipment"] == 0
        trends = body["monthly_trends"]
        assert len(trends) == 6
        assert trends[-1]["month"] == _today().strftime("%Y-%m")
        assert all(p["Completed"] == 0 and p["Scheduled"] == 0 for p in trends)


def test_dashboard_reliability_kpis_follow_the_documented_formulas() -> None:
    with TestClient(app) as client:
        owner = _register(client, "known")
        ids = asyncio.run(_seed_reliability(_company_id(client, owner)))
        # Another tenant's data never leaks into these numbers.
        other = _register(client, "noise")
        asyncio.run(_seed_reliability(_company_id(client, other), equipment=5))

        body = client.get(f"{API}/reports/dashboard", headers=owner).json()

        assert body["repairs_count"] == 3
        assert body["mttr_hours"] == pytest.approx(6.0, abs=0.01)
        assert body["mttr_p50_hours"] == pytest.approx(4.0, abs=0.01)
        assert body["mttr_p90_hours"] == pytest.approx(12.0, abs=0.01)
        assert body["failures_count"] == 3
        exposure = 2 * 90 * 24  # two equipment, the whole window
        mtbf = (exposure - 18) / 3
        assert body["mtbf_hours"] == pytest.approx(mtbf, rel=1e-3)
        assert body["availability"] == pytest.approx(mtbf / (mtbf + 6.0), rel=1e-4)
        assert 0 <= body["availability"] <= 1

        assert body["preventive_compliance_rate"] == pytest.approx(50.0)
        assert body["overdue_maintenances"] == 1
        assert body["upcoming_maintenances"] == 1

        assert body["total_equipment"] == 2
        assert body["completed_work_orders"] == 5
        assert body["open_work_orders"] == 1
        assert body["in_progress_work_orders"] == 1
        assert body["open_incidents"] == 2

        top = body["top_failing_equipment"]
        assert [t["equipment_id"] for t in top] == [ids["eq0"], ids["eq1"]]
        assert [t["incidents_count"] for t in top] == [2, 1]

        trends = body["monthly_trends"]
        assert trends[-1]["month"] == _today().strftime("%Y-%m")
        assert sum(p["Completed"] for p in trends) == 5
        assert sum(p["Scheduled"] for p in trends) == 3


def test_equipment_added_inside_the_window_only_counts_its_own_hours() -> None:
    with TestClient(app) as client:
        owner = _register(client, "young")
        asyncio.run(_seed_reliability(_company_id(client, owner), equipment=2, created_days_ago=45))
        body = client.get(f"{API}/reports/dashboard", headers=owner).json()
        exposure = 2 * 45 * 24
        assert body["mtbf_hours"] == pytest.approx((exposure - 18) / 3, rel=1e-2)


def test_dashboard_cost_does_not_grow_with_the_number_of_rows() -> None:
    """Aggregates run in SQL: the number of statements is the same for 2 or 20 equipment."""
    statements: list[str] = []

    def count(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        statements.append(statement)

    with TestClient(app) as client:
        small = _register(client, "small")
        asyncio.run(_seed_reliability(_company_id(client, small), equipment=2))
        big = _register(client, "big")
        asyncio.run(_seed_reliability(_company_id(client, big), equipment=20))

        event.listen(engine.sync_engine, "before_cursor_execute", count)
        try:
            client.get(f"{API}/reports/dashboard", headers=small)
            small_count = len(statements)
            statements.clear()
            client.get(f"{API}/reports/dashboard", headers=big)
            big_count = len(statements)
        finally:
            event.remove(engine.sync_engine, "before_cursor_execute", count)
        assert small_count == big_count
        assert big_count <= 20


def test_dashboard_requires_auth_and_reports_permission() -> None:
    with TestClient(app) as client:
        owner = _register(client, "rbac")
        assert client.get(f"{API}/reports/dashboard").status_code == 401
        operator = _user(client, owner, "operator@kpi-example.com", "OPERATOR")
        assert client.get(f"{API}/reports/dashboard", headers=operator).status_code == 403
        supervisor = _user(client, owner, "supervisor@kpi-example.com", "SUPERVISOR")
        assert client.get(f"{API}/reports/dashboard", headers=supervisor).status_code == 200


def test_report_preview_has_no_invented_mttr() -> None:
    with TestClient(app) as client:
        owner = _register(client, "preview")
        eq = client.post(f"{API}/equipment", headers=owner, json={"code": "PV-1", "name": "Bomba"})
        assert eq.status_code == 201, eq.text
        res = client.post(f"{API}/reports/preview", headers=owner, json={"type": "MAINTENANCE_REPORT"})
        assert res.status_code == 200, res.text
        assert res.json()["summary_metrics"]["mttr_hours"] is None


def test_report_preview_mttr_uses_the_sql_repair_definition() -> None:
    with TestClient(app) as client:
        owner = _register(client, "preview-mttr")
        asyncio.run(_seed_reliability(_company_id(client, owner)))
        res = client.post(f"{API}/reports/preview", headers=owner, json={"type": "MAINTENANCE_REPORT"})
        assert res.status_code == 200, res.text
        # Repairs of the whole history (no period chosen): 2, 4, 12 and 100 h; preventive excluded.
        assert res.json()["summary_metrics"]["mttr_hours"] == pytest.approx(29.5, abs=0.05)


def test_models_declare_the_tenant_date_indexes() -> None:
    indexes = {
        table.name: {tuple(c.name for c in ix.columns) for ix in table.indexes}
        for table in Base.metadata.sorted_tables
    }
    assert ("empresa_id", "fecha_creacion") in indexes["ordenes_trabajo"]
    assert ("empresa_id", "estado") in indexes["ordenes_trabajo"]
    assert ("empresa_id", "fecha_cierre") in indexes["ordenes_trabajo"]
    assert ("empresa_id", "fecha_reporte") in indexes["incidencias"]
    assert ("equipo_id",) in indexes["planes_mantenimiento"]
    assert ("fecha_programada", "estado") in indexes["calendario_mantenimientos"]
    assert ("usuario_id", "fecha") in indexes["auditoria"]


@pytest.mark.skipif(not os.environ.get("TEST_POSTGRES_URL"), reason="TEST_POSTGRES_URL not set")
def test_kpi_sql_runs_on_postgresql_with_the_same_results() -> None:
    """The dialect-specific SQL (hours between instants, month keys) on a migrated PostgreSQL."""
    from alembic import command
    from sqlalchemy import text
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from test_migrations import _alembic_config, _reset_schema, _with_connection

    from app.models import Company
    from app.repositories.kpis import KpiRepository

    _with_connection(_reset_schema)
    command.upgrade(_alembic_config(), "head")

    async def run() -> None:
        pg = create_async_engine(os.environ["TEST_POSTGRES_URL"])
        try:
            factory = async_sessionmaker(pg, expire_on_commit=False)
            async with factory() as session:
                company = Company(name="KPI PG", nit="NIT-KPI-PG")
                session.add(company)
                await session.commit()
                company_id = company.id
            ids = await _seed_reliability(company_id, session_factory=factory)
            async with factory() as session:
                repo = KpiRepository(session)
                assert repo.dialect == "postgresql"
                now = _now()
                rel = await repo.reliability(company_id, now, 90)
                assert rel.repairs.count == 3
                assert rel.repairs.mean_hours == pytest.approx(6.0, abs=0.01)
                assert rel.repairs.p50_hours == pytest.approx(4.0, abs=0.01)
                assert rel.repairs.p90_hours == pytest.approx(12.0, abs=0.01)
                assert rel.failures == 3
                assert rel.mtbf_hours == pytest.approx((2 * 90 * 24 - 18) / 3, rel=1e-3)
                cal = await repo.calendar_counts(company_id, now.date(), 90)
                assert (cal.overdue, cal.upcoming, cal.compliance_rate) == (1, 1, 50.0)
                top = await repo.top_failing_equipment(company_id, now - timedelta(days=90))
                assert [t["equipment_id"] for t in top] == [ids["eq0"], ids["eq1"]]
                trend = await repo.monthly_trend(company_id, now.date())
                assert trend[-1].month == now.strftime("%Y-%m")
                assert sum(p.completed for p in trend) == 5 and sum(p.scheduled for p in trend) == 3
                # The C-25 indexes exist after the migrations.
                names = set(
                    (await session.execute(text(
                        "SELECT indexname FROM pg_indexes WHERE schemaname = 'smartmaintenance'"
                    ))).scalars()
                )
                assert {"ix_ordenes_trabajo_empresa_fecha", "ix_incidencias_empresa_fecha",
                        "ix_calendario_fecha_estado", "ix_auditoria_usuario_fecha"} <= names
        finally:
            await pg.dispose()

    asyncio.run(run())


def test_login_verifies_the_password_off_the_event_loop(monkeypatch: pytest.MonkeyPatch) -> None:
    """argon2 costs ~0.5 s of CPU: on the event loop it would stall every other request (C-25)."""
    import threading

    from app.core import security

    threads: list[str] = []
    real_verify = security.verify_password

    def spy(password: str, hashed: str) -> bool:
        threads.append(threading.current_thread().name)
        return real_verify(password, hashed)

    monkeypatch.setattr(security, "verify_password", spy)
    with TestClient(app) as client:
        _register(client, "login-thread")
        loop_thread = client.portal.call(lambda: threading.current_thread().name)  # type: ignore[union-attr]
        res = client.post(f"{API}/auth/login", json={"email": "owner-login-thread@kpi-example.com", "password": PASSWORD})
        assert res.status_code == 200, res.text
        bad = client.post(f"{API}/auth/login", json={"email": "owner-login-thread@kpi-example.com", "password": "nope"})
        assert bad.status_code == 401
    assert len(threads) == 2
    assert all(name != loop_thread for name in threads)
