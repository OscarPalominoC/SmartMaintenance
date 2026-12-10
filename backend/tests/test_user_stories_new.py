"""Integration tests for extended User Stories (HU-011 through HU-042)."""

import asyncio
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.database.base import Base
from app.database.session import engine
from app.main import app
from tests.test_qa_signatures import SIGNED


async def reset_database() -> None:
    """Clear and recreate local test schema before each test."""
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)


@pytest.fixture(autouse=True)
def clean_database() -> None:
    """Provide isolated schema for each test."""
    asyncio.run(reset_database())



def register_user(
    client: TestClient, email: str = "supervisor@example.com", company_name: str = "Planta Industrial S.A."
) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "company": {"name": company_name, "nit": f"NIT-{email}"},
            "first_name": "Supervisor",
            "last_name": "Planta",
            "email": email,
            "password": "SecurePassword123!",
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def get_headers(tokens: dict[str, str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


# --- HU-011 to HU-014: Supervisor de Planta Tests ---

def test_supervisor_dashboard_metrics_and_kpis() -> None:
    with TestClient(app) as client:
        tokens = register_user(client, "supervisor_kpi@example.com")
        headers = get_headers(tokens)

        # Create Category and Equipment
        cat = client.post(
            "/api/v1/categories",
            headers=headers,
            json={"code": "CNC", "name": "Mecanizado"},
        ).json()

        client.post(
            "/api/v1/equipment",
            headers=headers,
            json={
                "code": "CNC-01",
                "name": "Torno Haas",
                "category_id": cat["id"],
                "status": "ACTIVE",
                "criticality": "HIGH",
            },
        ).json()

        client.post(
            "/api/v1/equipment",
            headers=headers,
            json={
                "code": "PMP-01",
                "name": "Bomba Hidráulica",
                "category_id": cat["id"],
                "status": "MAINTENANCE",
                "criticality": "MEDIUM",
            },
        ).json()

        # Query metrics dashboard
        res = client.get("/api/v1/reports/dashboard", headers=headers)
        assert res.status_code == 200, res.text
        data = res.json()
        assert "total_equipment" in data
        assert "preventive_compliance_rate" in data
        assert "mttr_hours" in data
        assert data["total_equipment"] == 2


# --- HU-015 to HU-020: Jefe de Taller (Kanban, Reprogramación, Carga) ---

def test_workshop_manager_kanban_and_workload() -> None:
    with TestClient(app) as client:
        tokens = register_user(client, "jefe_taller@example.com")
        headers = get_headers(tokens)

        cat = client.post(
            "/api/v1/categories",
            headers=headers,
            json={"code": "GEN", "name": "General"},
        ).json()

        eq = client.post(
            "/api/v1/equipment",
            headers=headers,
            json={"code": "EQ-100", "name": "Compresor", "category_id": cat["id"]},
        ).json()

        # Create Work Order with estimated_hours
        wo = client.post(
            "/api/v1/work-orders",
            headers=headers,
            json={
                "equipment_id": eq["id"],
                "priority": "HIGH",
                "description": "Cambio de rodamientos",
                "estimated_hours": 3.5,
                "notes": "Requiere kit SKF",
                "scheduled_date": datetime.now(UTC).isoformat(),
            },
        ).json()

        assert wo["status"] == "OPEN"

        # Review is requested with POST /submit, never through PATCH (C-27).
        patch_res = client.patch(
            f"/api/v1/work-orders/{wo['id']}",
            headers=headers,
            json={"status": "IN_REVIEW"},
        )
        assert patch_res.status_code == 409

        # Reprogram Work Order
        new_date = (datetime.now(UTC) + timedelta(days=2)).isoformat()
        reprog_res = client.patch(
            f"/api/v1/work-orders/{wo['id']}",
            headers=headers,
            json={
                "scheduled_date": new_date,
                "notes": "Reprogramado por falta de repuestos SKF",
            },
        )
        assert reprog_res.status_code == 200
        assert reprog_res.json()["notes"] == "Reprogramado por falta de repuestos SKF"

        # Technicians workload endpoint
        workload_res = client.get("/api/v1/users/technicians-workload", headers=headers)
        assert workload_res.status_code == 200
        assert isinstance(workload_res.json(), list)


# --- HU-021 to HU-027: Técnico de Mantenimiento ---

def test_technician_workflow_start_evidence_signature() -> None:
    with TestClient(app) as client:
        tokens = register_user(client, "tecnico_flow@example.com")
        headers = get_headers(tokens)

        cat = client.post(
            "/api/v1/categories",
            headers=headers,
            json={"code": "MEC", "name": "Mecánica"},
        ).json()

        eq = client.post(
            "/api/v1/equipment",
            headers=headers,
            json={"code": "EQ-200", "name": "Banda Transportadora", "category_id": cat["id"]},
        ).json()

        wo = client.post(
            "/api/v1/work-orders",
            headers=headers,
            json={
                "equipment_id": eq["id"],
                "priority": "HIGH",
                "description": "Alineación de cinta",
            },
        ).json()

        # Add Activity
        act = client.post(
            f"/api/v1/work-orders/{wo['id']}/activities",
            headers=headers,
            json={"description": "Bloqueo y etiquetado LOTO"},  # new activities start pending (C-09)
        ).json()

        # Complete Activity
        act_done = client.patch(
            f"/api/v1/work-orders/{wo['id']}/activities/{act['id']}",
            headers=headers,
            json={"completed": True},
        ).json()
        assert act_done["completed"] is True

        # External photo URLs are refused (C-15): evidences are uploaded files only.
        evi = client.post(
            f"/api/v1/work-orders/{wo['id']}/evidences",
            headers=headers,
            json={"file_path": "https://example.com/foto_antes.jpg", "description": "Estado inicial"},
        )
        assert evi.status_code == 422

        # A TECHNICIAN signature is the assigned technician's own (C-27); the client signs too.
        own = client.post(
            f"/api/v1/work-orders/{wo['id']}/signatures",
            headers=headers,
            json={"type": "TECHNICIAN", "signature": SIGNED},
        )
        assert own.status_code == 403
        # The client signs on the assigned technician's device, never the owner's (C-30).
        client_sig = client.post(
            f"/api/v1/work-orders/{wo['id']}/signatures",
            headers=headers,
            json={"type": "CLIENT", "signature": SIGNED, "signer_name": "Ana Ruiz", "signer_document": "CC 1020"},
        )
        assert client_sig.status_code == 403


# --- HU-038 & HU-040: Notificaciones y Búsqueda Global ---

def test_notifications_and_global_search() -> None:
    with TestClient(app) as client:
        tokens = register_user(client, "global_user@example.com")
        headers = get_headers(tokens)

        # Notifications endpoint
        notifs_res = client.get("/api/v1/notifications", headers=headers)
        assert notifs_res.status_code == 200
        assert isinstance(notifs_res.json(), list)

        # Mark all read endpoint
        mark_res = client.post("/api/v1/notifications/mark-all-read", headers=headers)
        assert mark_res.status_code in [200, 204]

        # Global Search
        search_res = client.get("/api/v1/search?q=Planta", headers=headers)
        assert search_res.status_code == 200
        sdata = search_res.json()
        assert "equipments" in sdata
        assert "work_orders" in sdata
        assert "incidents" in sdata
