"""C-12 (RF-07 / HU-004): an equipment's history as a timeline of work orders and incidents,
newest first, with optional date and type filters."""

import asyncio
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import update

from app.database.base import Base
from app.database.session import SessionLocal, engine
from app.main import app
from app.models import Incident, WorkOrder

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
        "/api/v1/auth/register",
        json={"company": {"name": f"History {tag}", "nit": f"NIT-HI-{tag}"}, "first_name": "Hugo",
              "email": f"owner-{tag}@history.co", "password": PASSWORD},
    )
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


async def _set_dates(orders: dict[int, datetime], incidents: dict[int, datetime]) -> None:
    async with SessionLocal() as session:
        for order_id, when in orders.items():
            await session.execute(update(WorkOrder).where(WorkOrder.id == order_id).values(created_at=when))
        for incident_id, when in incidents.items():
            await session.execute(update(Incident).where(Incident.id == incident_id).values(reported_at=when))
        await session.commit()


NOW = datetime.now(UTC).replace(microsecond=0)


def _equipment_with_history(client: TestClient, owner: dict[str, str]) -> tuple[int, dict[str, int]]:
    """Two orders and one incident on the equipment, one order on another equipment."""
    eq = client.post("/api/v1/equipment", headers=owner, json={"code": "PUMP-1", "name": "Pump"}).json()["id"]
    other = client.post("/api/v1/equipment", headers=owner, json={"code": "PUMP-2", "name": "Pump 2"}).json()["id"]
    old = client.post("/api/v1/work-orders", headers=owner, json={"equipment_id": eq, "description": "old"}).json()["id"]
    new = client.post("/api/v1/work-orders", headers=owner, json={"equipment_id": eq, "description": "new"}).json()["id"]
    client.post("/api/v1/work-orders", headers=owner, json={"equipment_id": other, "description": "elsewhere"})
    act = client.post(f"/api/v1/work-orders/{new}/activities", headers=owner, json={"description": "Check seals"})
    assert act.status_code == 201, act.text
    inc = client.post("/api/v1/incidents", headers=owner,
                      json={"equipment_id": eq, "description": "Leak", "urgency": "HIGH"})
    assert inc.status_code == 201, inc.text
    ids = {"old": old, "new": new, "incident": inc.json()["id"]}
    asyncio.run(_set_dates(
        {old: NOW - timedelta(days=40), new: NOW - timedelta(days=2)},
        {ids["incident"]: NOW - timedelta(days=10)},
    ))
    return eq, ids


def test_history_is_a_timeline_newest_first() -> None:
    with TestClient(app) as client:
        owner = _register(client, "a")
        eq, ids = _equipment_with_history(client, owner)
        res = client.get(f"/api/v1/equipment/{eq}/history", headers=owner)
        assert res.status_code == 200, res.text
        body = res.json()
        timeline = body["timeline"]
        assert [(e["kind"], e["id"]) for e in timeline] == [
            ("WORK_ORDER", ids["new"]), ("INCIDENT", ids["incident"]), ("WORK_ORDER", ids["old"]),
        ]
        newest = timeline[0]
        assert newest["activities_total"] == 1 and newest["activities_completed"] == 0
        assert newest["evidence_count"] == 0
        assert newest["description"] == "new" and newest["status"] == "OPEN"
        assert timeline[1]["priority"] == "HIGH"
        # The plain lists keep working and are newest first too.
        assert [o["id"] for o in body["work_orders"]] == [ids["new"], ids["old"]]
        assert [i["id"] for i in body["incidents"]] == [ids["incident"]]


def test_history_filters_by_date_and_type() -> None:
    with TestClient(app) as client:
        owner = _register(client, "b")
        eq, ids = _equipment_with_history(client, owner)
        since = (NOW - timedelta(days=15)).date().isoformat()
        res = client.get(f"/api/v1/equipment/{eq}/history", headers=owner, params={"date_from": since})
        assert [e["id"] for e in res.json()["timeline"]] == [ids["new"], ids["incident"]]

        until = (NOW - timedelta(days=5)).date().isoformat()
        res = client.get(f"/api/v1/equipment/{eq}/history", headers=owner,
                         params={"date_from": since, "date_to": until})
        assert [(e["kind"], e["id"]) for e in res.json()["timeline"]] == [("INCIDENT", ids["incident"])]

        res = client.get(f"/api/v1/equipment/{eq}/history", headers=owner, params={"type": "WORK_ORDER"})
        body = res.json()
        assert [e["id"] for e in body["timeline"]] == [ids["new"], ids["old"]]
        assert body["incidents"] == []

        res = client.get(f"/api/v1/equipment/{eq}/history", headers=owner, params={"type": "INCIDENT"})
        assert [e["kind"] for e in res.json()["timeline"]] == ["INCIDENT"]
        assert res.json()["work_orders"] == []


def test_history_date_to_includes_the_whole_day() -> None:
    with TestClient(app) as client:
        owner = _register(client, "c")
        eq, ids = _equipment_with_history(client, owner)
        day = (NOW - timedelta(days=2)).date().isoformat()
        res = client.get(f"/api/v1/equipment/{eq}/history", headers=owner, params={"date_from": day, "date_to": day})
        assert [e["id"] for e in res.json()["timeline"]] == [ids["new"]]


@pytest.mark.parametrize(
    "params",
    [{"type": "SOMETHING"}, {"date_from": "not-a-date"}, {"date_from": "2026-05-10", "date_to": "2026-05-01"}],
)
def test_history_rejects_invalid_filters(params: dict[str, str]) -> None:
    with TestClient(app) as client:
        owner = _register(client, "d")
        eq = client.post("/api/v1/equipment", headers=owner, json={"code": "X", "name": "X"}).json()["id"]
        assert client.get(f"/api/v1/equipment/{eq}/history", headers=owner, params=params).status_code == 422


def test_history_requires_a_token() -> None:
    with TestClient(app) as client:
        owner = _register(client, "e")
        eq = client.post("/api/v1/equipment", headers=owner, json={"code": "X", "name": "X"}).json()["id"]
        assert client.get(f"/api/v1/equipment/{eq}/history").status_code == 401


def test_history_requires_equipment_read() -> None:
    with TestClient(app) as client:
        owner = _register(client, "f")
        eq = client.post("/api/v1/equipment", headers=owner, json={"code": "X", "name": "X"}).json()["id"]
        role = client.post("/api/v1/roles", headers=owner, json={"name": "Nothing", "code": "NOTHING"}).json()["id"]
        user = client.post("/api/v1/users", headers=owner,
                           json={"first_name": "N", "email": "n-f@history.co", "password": PASSWORD, "role_id": role})
        assert user.status_code == 201, user.text
        token = client.post("/api/v1/auth/login", json={"email": "n-f@history.co", "password": PASSWORD}).json()
        headers = {"Authorization": f"Bearer {token['access_token']}"}
        assert client.get(f"/api/v1/equipment/{eq}/history", headers=headers).status_code == 403


def test_history_of_another_company_is_404() -> None:
    with TestClient(app) as client:
        owner_a = _register(client, "g")
        owner_b = _register(client, "h")
        eq, _ = _equipment_with_history(client, owner_a)
        assert client.get(f"/api/v1/equipment/{eq}/history", headers=owner_b).status_code == 404
