"""C-44 and C-45 (H-09, H-10): a calendar occurrence is completed only by approving its
work order; it can be skipped with a reason, or rescheduled while nothing executes it."""

import asyncio
from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.main import app
from tests.test_work_order_review import Tenant, _reset_database

API = "/api/v1/maintenance"


@pytest.fixture(autouse=True)
def clean_database() -> None:
    asyncio.run(_reset_database())


def _plan(t: Tenant) -> tuple[int, int]:
    c = t.client
    eq = c.post("/api/v1/equipment", headers=t.owner, json={"code": "EQ-CAL", "name": "Compresor"}).json()
    c.post(f"{API}/types", headers=t.owner, json={"code": "PREV-QA", "name": "Preventivo"})
    type_id = c.get(f"{API}/types", headers=t.owner).json()[0]["id"]
    plan = c.post(f"{API}/plans", headers=t.owner,
                  json={"equipment_id": eq["id"], "maintenance_type_id": type_id, "frequency_days": 30})
    assert plan.status_code == 201, plan.text
    return int(plan.json()["id"]), int(eq["id"])


def _occurrence(t: Tenant, plan_id: int, day: date) -> int:
    res = t.client.post(f"{API}/calendar", headers=t.owner, json={"plan_id": plan_id, "scheduled_date": day.isoformat()})
    assert res.status_code == 201, res.text
    return int(res.json()["id"])


def _patch(t: Tenant, item: int, payload: dict[str, object], headers: dict[str, str] | None = None):  # type: ignore[no-untyped-def]
    return t.client.patch(f"{API}/calendar/{item}", headers=headers or t.owner, json=payload)


TODAY = datetime.now(UTC).date()  # the service's "today"
REASON = "El equipo fue dado de baja esta semana"


def test_completed_only_comes_from_the_work_order() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        plan_id, _ = _plan(t)
        item = _occurrence(t, plan_id, TODAY + timedelta(days=5))
        res = _patch(t, item, {"status": "COMPLETED"})
        assert res.status_code == 409
        assert "approv" in res.json()["detail"].lower()


def test_skip_needs_a_reason_and_is_audited() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        plan_id, _ = _plan(t)
        item = _occurrence(t, plan_id, TODAY - timedelta(days=3))
        assert _patch(t, item, {"status": "SKIPPED"}).status_code == 422
        assert _patch(t, item, {"status": "SKIPPED", "reason": "corto"}).status_code == 422
        res = _patch(t, item, {"status": "SKIPPED", "reason": REASON})
        assert res.status_code == 200, res.text
        assert res.json()["status"] == "SKIPPED"
        assert res.json()["skip_reason"] == REASON
        logs = client.get("/api/v1/audit", headers=t.owner, params={"page[size]": 100}).json()["data"]
        assert any(x["table_name"] == "calendario_mantenimientos" and REASON in (x["details"] or "") for x in logs)


def test_a_skipped_occurrence_is_neither_overdue_nor_due() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        plan_id, _ = _plan(t)
        item = _occurrence(t, plan_id, TODAY - timedelta(days=3))
        assert _patch(t, item, {"status": "SKIPPED", "reason": REASON}).status_code == 200
        body = client.get("/api/v1/reports/dashboard", headers=t.owner).json()
        assert body["overdue_maintenances"] == 0
        assert body["preventive_compliance_rate"] is None
        alerts = client.get("/api/v1/alerts", headers=t.owner)
        if alerts.status_code == 200:
            assert all(a["id"] != item for a in alerts.json())
        # Listing the calendar does not turn it back into OVERDUE.
        listed = client.get(f"{API}/calendar", headers=t.owner).json()
        assert next(x for x in listed if x["id"] == item)["status"] == "SKIPPED"


def test_reschedule_an_overdue_occurrence_back_to_pending() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        plan_id, _ = _plan(t)
        item = _occurrence(t, plan_id, TODAY - timedelta(days=2))
        new_day = TODAY + timedelta(days=4)
        res = _patch(t, item, {"scheduled_date": new_day.isoformat()})
        assert res.status_code == 200, res.text
        assert res.json()["scheduled_date"] == new_day.isoformat()
        assert res.json()["status"] == "PENDING"
        logs = client.get("/api/v1/audit", headers=t.owner, params={"page[size]": 100}).json()["data"]
        assert any(x["table_name"] == "calendario_mantenimientos" and new_day.isoformat() in (x["details"] or "")
                   for x in logs)


def test_reschedule_onto_a_taken_date_is_409() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        plan_id, _ = _plan(t)
        taken = TODAY + timedelta(days=10)
        _occurrence(t, plan_id, taken)
        item = _occurrence(t, plan_id, TODAY + timedelta(days=3))
        assert _patch(t, item, {"scheduled_date": taken.isoformat()}).status_code == 409


def test_reschedule_with_an_open_work_order_or_skipped_is_409() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        plan_id, eq_id = _plan(t)
        item = _occurrence(t, plan_id, TODAY + timedelta(days=3))
        order = client.post("/api/v1/work-orders", headers=t.owner,
                            json={"equipment_id": eq_id, "calendar_id": item})
        assert order.status_code == 201, order.text
        assert _patch(t, item, {"scheduled_date": (TODAY + timedelta(days=8)).isoformat()}).status_code == 409
        other = _occurrence(t, plan_id, TODAY + timedelta(days=20))
        assert _patch(t, other, {"status": "SKIPPED", "reason": REASON}).status_code == 200
        assert _patch(t, other, {"scheduled_date": (TODAY + timedelta(days=25)).isoformat()}).status_code == 409


def test_empty_payload_is_422_and_null_status_is_422() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        plan_id, _ = _plan(t)
        item = _occurrence(t, plan_id, TODAY + timedelta(days=3))
        assert _patch(t, item, {}).status_code == 422
        assert _patch(t, item, {"status": None}).status_code == 422


def test_401_403_and_404_from_another_company() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        plan_id, _ = _plan(t)
        item = _occurrence(t, plan_id, TODAY + timedelta(days=3))
        payload = {"status": "SKIPPED", "reason": REASON}
        assert client.patch(f"{API}/calendar/{item}", json=payload).status_code == 401
        assert _patch(t, item, payload, t.h["EXTERNAL_CLIENT"]).status_code == 403
        other = Tenant(client, tag="b")
        assert _patch(t, item, payload, other.owner).status_code == 404
