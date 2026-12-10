"""C-33 (H-04): a technician acts only on their own work orders, starts them and adds
notes; reassigning, cancelling or re-planning is for the supervisors and managers."""

import asyncio

import pytest
from fastapi.testclient import TestClient

from app.main import app
from tests.test_work_order_review import Tenant, _reset_database


@pytest.fixture(autouse=True)
def clean_database() -> None:
    asyncio.run(_reset_database())


def _assigned(t: Tenant) -> int:
    eq = t.client.post("/api/v1/equipment", headers=t.owner, json={"code": "EQ-SC", "name": "Pump"}).json()
    order = t.client.post("/api/v1/work-orders", headers=t.owner,
                          json={"equipment_id": eq["id"], "technician_id": t.ids["FIELD_TECHNICIAN"]})
    assert order.status_code == 201, order.text
    return int(order.json()["id"])


def _url(order_id: int) -> str:
    return f"/api/v1/work-orders/{order_id}"


def test_the_assigned_technician_starts_the_order_and_adds_notes() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = _assigned(t)
        tech = t.h["FIELD_TECHNICIAN"]
        res = client.patch(_url(order_id), headers=tech, json={"status": "IN_PROGRESS", "notes": "Llegué al sitio"})
        assert res.status_code == 200, res.text
        assert res.json()["status"] == "IN_PROGRESS"
        assert client.patch(_url(order_id), headers=tech, json={"notes": "Cambio de rodamiento"}).status_code == 200


@pytest.mark.parametrize(
    "payload",
    [
        {"status": "CANCELLED"},
        {"status": "OPEN"},
        {"priority": "HIGH"},
        {"description": "otra cosa"},
        {"estimated_hours": 3},
        {"scheduled_date": "2027-01-10T08:00:00Z"},
    ],
)
def test_the_technician_cannot_cancel_reassign_or_replan(payload: dict[str, object]) -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = _assigned(t)
        assert client.patch(_url(order_id), headers=t.h["FIELD_TECHNICIAN"], json=payload).status_code == 403
        assert client.get(_url(order_id), headers=t.owner).json()["status"] == "ASSIGNED"


def test_the_technician_cannot_reassign_or_return_an_order_in_progress() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = _assigned(t)
        tech = t.h["FIELD_TECHNICIAN"]
        client.patch(_url(order_id), headers=tech, json={"status": "IN_PROGRESS"})
        other_id, _ = t.user("tech2@review.co", "FIELD_TECHNICIAN")
        assert client.patch(_url(order_id), headers=tech, json={"technician_id": other_id}).status_code == 403
        assert client.patch(_url(order_id), headers=tech, json={"status": "ASSIGNED"}).status_code == 403


def test_a_technician_cannot_touch_someone_elses_order() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = _assigned(t)
        _, other = t.user("tech2@review.co", "FIELD_TECHNICIAN")
        assert client.patch(_url(order_id), headers=other, json={"status": "IN_PROGRESS"}).status_code == 403
        assert client.post(f"{_url(order_id)}/activities", headers=other,
                           json={"description": "Revisar"}).status_code == 403


@pytest.mark.parametrize("role", ["SUPERVISOR", "WORKSHOP_MANAGER", "ADMIN", "OWNER"])
def test_supervisors_managers_and_admins_still_reassign_and_cancel(role: str) -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = _assigned(t)
        headers = t.owner if role == "OWNER" else t.h[role]
        other_id, _ = t.user("tech2@review.co", "FIELD_TECHNICIAN")
        assert client.patch(_url(order_id), headers=headers,
                            json={"technician_id": other_id, "priority": "HIGH"}).status_code == 200
        assert client.patch(_url(order_id), headers=headers, json={"status": "CANCELLED"}).status_code == 200


def test_the_assigned_technician_manages_the_checklist() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = _assigned(t)
        tech = t.h["FIELD_TECHNICIAN"]
        created = client.post(f"{_url(order_id)}/activities", headers=tech, json={"description": "Revisar sello"})
        assert created.status_code == 201, created.text
        activity = created.json()["id"]
        _, other = t.user("tech2@review.co", "FIELD_TECHNICIAN")
        assert client.patch(f"{_url(order_id)}/activities/{activity}", headers=other,
                            json={"completed": True}).status_code == 403
        assert client.patch(f"{_url(order_id)}/activities/{activity}", headers=tech,
                            json={"completed": True}).status_code == 200


def test_401_without_token_and_404_from_another_company() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = _assigned(t)
        assert client.patch(_url(order_id), json={"notes": "x"}).status_code == 401
        other = Tenant(client, tag="b")
        assert client.patch(_url(order_id), headers=other.h["FIELD_TECHNICIAN"], json={"notes": "x"}).status_code == 404
