"""C-29: an incident becomes a work order in one transaction; it can never yield two."""

from fastapi.testclient import TestClient
from test_work_order_review import (  # tenant with every role (C-27)
    Tenant,
    clean_database,  # noqa: F401  (autouse: fresh schema per test)
)

from app.main import app

API = "/api/v1"


def _incident(t: Tenant, *, urgency: str = "HIGH", code: str | None = None) -> tuple[int, int]:
    c = t.client
    n = len(t.ids)
    t.ids[f"incident-{n}"] = 0
    eq = c.post(f"{API}/equipment", headers=t.owner,
                json={"code": code or f"INC-{t.tag}-{n}", "name": "Press"})
    assert eq.status_code == 201, eq.text
    inc = c.post(f"{API}/incidents", headers=t.h["OPERATOR"],
                 json={"equipment_id": eq.json()["id"], "urgency": urgency, "description": "Hydraulic leak"})
    assert inc.status_code == 201, inc.text
    return int(inc.json()["id"]), int(eq.json()["id"])


def _orders_for(t: Tenant, equipment_id: int) -> list[dict]:  # type: ignore[type-arg]
    return [o for o in t.client.get(f"{API}/work-orders", headers=t.owner, params={"page[size]": 100}).json()["data"] if o["equipment_id"] == equipment_id]


def test_conversion_creates_the_order_and_closes_the_incident_at_once() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        incident_id, equipment_id = _incident(t, urgency="HIGH")
        res = client.post(f"{API}/incidents/{incident_id}/convert", headers=t.h["WORKSHOP_MANAGER"],
                          json={"technician_id": t.ids["FIELD_TECHNICIAN"]})
        assert res.status_code == 201, res.text
        body = res.json()
        order = body["work_order"]
        assert order["equipment_id"] == equipment_id
        assert order["priority"] == "HIGH"
        assert order["status"] == "ASSIGNED"
        assert order["technician_id"] == t.ids["FIELD_TECHNICIAN"]
        assert "Hydraulic leak" in order["description"]
        assert f"#{incident_id}" in order["description"]
        assert body["incident"]["status"] == "CLOSED"
        assert body["incident"]["work_order_id"] == order["id"]
        stored = client.get(f"{API}/incidents/{incident_id}", headers=t.owner).json()
        assert stored["work_order_id"] == order["id"]
        assert stored["status"] == "CLOSED"


def test_the_body_is_optional_and_the_order_starts_open() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        incident_id, _ = _incident(t, urgency="LOW")
        res = client.post(f"{API}/incidents/{incident_id}/convert", headers=t.owner)
        assert res.status_code == 201, res.text
        assert res.json()["work_order"]["status"] == "OPEN"
        assert res.json()["work_order"]["priority"] == "LOW"


def test_a_second_conversion_is_a_conflict_naming_the_existing_order() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        incident_id, equipment_id = _incident(t)
        first = client.post(f"{API}/incidents/{incident_id}/convert", headers=t.owner)
        assert first.status_code == 201, first.text
        again = client.post(f"{API}/incidents/{incident_id}/convert", headers=t.owner)
        assert again.status_code == 409
        order_id = first.json()["work_order"]["id"]
        assert f"#{order_id}" in again.json()["detail"]
        assert again.headers["location"].endswith(f"/work-orders/{order_id}")
        assert len(_orders_for(t, equipment_id)) == 1


def test_a_closed_incident_without_order_is_not_converted() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        incident_id, equipment_id = _incident(t)
        closed = client.patch(f"{API}/incidents/{incident_id}", headers=t.owner, json={"status": "CLOSED"})
        assert closed.status_code == 200
        assert client.post(f"{API}/incidents/{incident_id}/convert", headers=t.owner).status_code == 409
        assert _orders_for(t, equipment_id) == []


def test_a_failing_order_leaves_the_incident_untouched() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        incident_id, equipment_id = _incident(t)
        # An external client cannot be assigned work orders: 400, and nothing is half-done.
        res = client.post(f"{API}/incidents/{incident_id}/convert", headers=t.owner,
                          json={"technician_id": t.ids["EXTERNAL_CLIENT"]})
        assert res.status_code == 400, res.text
        stored = client.get(f"{API}/incidents/{incident_id}", headers=t.owner).json()
        assert stored["status"] == "OPEN"
        assert stored["work_order_id"] is None
        assert _orders_for(t, equipment_id) == []


def test_conversion_needs_a_token_and_both_permissions() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        incident_id, _ = _incident(t)
        url = f"{API}/incidents/{incident_id}/convert"
        assert client.post(url).status_code == 401
        # OPERATOR writes incidents and executes work orders, but creating one is for
        # dispatchers (C-33); EXTERNAL_CLIENT only reads.
        assert client.post(url, headers=t.h["OPERATOR"]).status_code == 403
        assert client.post(url, headers=t.h["EXTERNAL_CLIENT"]).status_code == 403


def test_another_companys_incident_is_not_found() -> None:
    with TestClient(app) as client:
        a = Tenant(client, "a")
        b = Tenant(client, "b")
        incident_id, _ = _incident(b)
        assert client.post(f"{API}/incidents/{incident_id}/convert", headers=a.owner).status_code == 404
        assert client.post(f"{API}/incidents/999999/convert", headers=a.owner).status_code == 404
        stored = client.get(f"{API}/incidents/{incident_id}", headers=b.owner).json()
        assert stored["status"] == "OPEN"


def test_invalid_bodies_are_rejected() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        incident_id, _ = _incident(t)
        url = f"{API}/incidents/{incident_id}/convert"
        assert client.post(url, headers=t.owner, json={"technician_id": "x"}).status_code == 422
        assert client.post(url, headers=t.owner, json={"status": "COMPLETED"}).status_code == 422


def test_the_conflict_location_keeps_the_public_prefix(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    """Review: Location was a hardcoded /api/v1/... that 404s behind /smartmaintenance."""
    monkeypatch.setattr(app, "root_path", "/smartmaintenance")
    with TestClient(app) as client:
        t = Tenant(client)
        incident_id, _ = _incident(t)
        first = client.post(f"{API}/incidents/{incident_id}/convert", headers=t.owner)
        assert first.status_code == 201, first.text
        again = client.post(f"{API}/incidents/{incident_id}/convert", headers=t.owner)
        assert again.status_code == 409
        order_id = first.json()["work_order"]["id"]
        assert again.headers["location"] == f"/smartmaintenance/api/v1/work-orders/{order_id}"
