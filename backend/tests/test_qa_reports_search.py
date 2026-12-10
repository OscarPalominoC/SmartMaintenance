"""QA fixes for reports and search.

- C-34 (H-05): an AUDIT_PACKAGE is refused (403) to whoever cannot view the audit,
  instead of generating an empty file.
- C-35 (H-06): generating a report is audited.
- C-46 (H-11): search results carry structured fields the client translates.
"""

import asyncio

import pytest
from fastapi.testclient import TestClient

from app.main import app
from tests.test_work_order_review import Tenant, _reset_database

REPORTS = "/api/v1/reports"


@pytest.fixture(autouse=True)
def clean_database() -> None:
    asyncio.run(_reset_database())


def _generate(client: TestClient, headers: dict[str, str], report_type: str, fmt: str = "CSV"):  # type: ignore[no-untyped-def]
    return client.post(REPORTS, headers=headers, json={"type": report_type, "format": fmt})


def test_audit_package_without_audit_access_is_403() -> None:
    """The workshop manager generates reports but cannot view the audit."""
    with TestClient(app) as client:
        t = Tenant(client)
        res = _generate(client, t.h["WORKSHOP_MANAGER"], "AUDIT_PACKAGE")
        assert res.status_code == 403, res.text
        assert _generate(client, t.h["WORKSHOP_MANAGER"], "MAINTENANCE_REPORT").status_code == 201
        listed = client.get(REPORTS, headers=t.owner).json()["data"]
        assert [r["type"] for r in listed] == ["MAINTENANCE_REPORT"]


@pytest.mark.parametrize("who", ["OWNER", "ADMIN"])
def test_audit_package_for_owner_and_admin(who: str) -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        headers = t.owner if who == "OWNER" else t.h["ADMIN"]
        assert _generate(client, headers, "AUDIT_PACKAGE").status_code == 201


def test_generating_a_report_is_audited() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        created = _generate(client, t.owner, "MAINTENANCE_REPORT")
        assert created.status_code == 201, created.text
        logs = client.get("/api/v1/audit", headers=t.owner, params={"page[size]": 100}).json()["data"]
        rows = [x for x in logs if x["table_name"] == "reportes" and x["action"] == "INSERT"]
        assert len(rows) == 1
        assert rows[0]["record_id"] == created.json()["id"]


def test_reports_401_and_403_for_read_only_roles() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        assert client.post(REPORTS, json={"type": "MAINTENANCE_REPORT"}).status_code == 401
        assert _generate(client, t.h["OPERATOR"], "MAINTENANCE_REPORT").status_code == 403


def test_search_returns_structured_fields() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        eq = client.post("/api/v1/equipment", headers=t.owner,
                         json={"code": "BUSCA-1", "name": "Bomba buscable", "location": "Planta 2"}).json()
        client.post("/api/v1/work-orders", headers=t.owner,
                    json={"equipment_id": eq["id"], "description": "buscable", "priority": "HIGH"})
        client.post("/api/v1/incidents", headers=t.owner,
                    json={"equipment_id": eq["id"], "urgency": "HIGH", "description": "buscable"})
        body = client.get("/api/v1/search", headers=t.owner, params={"q": "buscable"}).json()
        equipment = body["equipments"][0]
        assert equipment["location"] == "Planta 2" and equipment["status"] == "ACTIVE"
        order = body["work_orders"][0]
        assert order["priority"] == "HIGH" and order["status"] == "OPEN"
        incident = body["incidents"][0]
        assert incident["urgency"] == "HIGH" and incident["status"] == "OPEN"
