"""TDD unit and integration tests for the Professional Maintenance Reports module."""

import asyncio
from datetime import date, datetime, timedelta, timezone
import os
import io
import pytest
from fastapi.testclient import TestClient

from app.database.base import Base
from app.database.session import engine
from app.main import app
from app.enums import EquipmentStatus, Criticality, Priority, WorkOrderStatus, SignatureType, IncidentStatus, Urgency


async def reset_database() -> None:
    """Reset schema before test execution."""
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)


@pytest.fixture(autouse=True)
def clean_database() -> None:
    """Ensure clean isolated DB for each test."""
    asyncio.run(reset_database())


def register_user(
    client: TestClient, email: str = "manager@plant.com", company_name: str = "Industrial Corp"
) -> dict[str, str]:
    """Helper to register tenant owner and return tokens."""
    res = client.post(
        "/api/v1/auth/register",
        json={
            # NITs are unique per company since C-19.
            "company": {"name": company_name, "nit": f"NIT-{company_name}"},
            "first_name": "Carlos",
            "last_name": "Mendoza",
            "email": email,
            "password": "Password123!",
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def get_headers(tokens: dict[str, str]) -> dict[str, str]:
    """Helper to construct Bearer auth header."""
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def _force_completed(order_id: int) -> None:
    from app.database.session import SessionLocal
    from app.models import WorkOrder

    async def complete() -> None:
        async with SessionLocal() as session:
            order = await session.get(WorkOrder, order_id)
            assert order is not None
            order.status = WorkOrderStatus.COMPLETED
            order.completion_date = datetime.now(timezone.utc)
            await session.commit()

    asyncio.run(complete())


def setup_sample_maintenance_data(client: TestClient, headers: dict[str, str]) -> dict:
    """Seed comprehensive operational maintenance data."""
    # 1. Create a Technician user
    tech_res = client.post(
        "/api/v1/users",
        headers=headers,
        json={
            "first_name": "Juan",
            "last_name": "Pérez",
            "email": "juan.perez@plant.com",
            "password": "TechPassword123!",
            "phone": "+57 300 1234567",
        },
    )
    assert tech_res.status_code == 201
    tech_id = tech_res.json()["id"]

    # 2. Create Equipment 1 (Compressor)
    eq1_res = client.post(
        "/api/v1/equipment",
        headers=headers,
        json={
            "code": "CMP-001",
            "name": "Compresor Principal de Tornillo",
            "brand": "Atlas Copco",
            "model": "GA 37 VSD",
            "location": "Planta de Compresores A",
            "criticality": "HIGH",
            "status": "ACTIVE",
        },
    )
    assert eq1_res.status_code == 201
    eq1_id = eq1_res.json()["id"]

    # 3. Create Equipment 2 (CNC Machine)
    eq2_res = client.post(
        "/api/v1/equipment",
        headers=headers,
        json={
            "code": "CNC-002",
            "name": "Centro de Mecanizado 5 Ejes",
            "brand": "Haas",
            "model": "UMC-750",
            "location": "Taller de Mecanizado",
            "criticality": "HIGH",
            "status": "MAINTENANCE",
        },
    )
    assert eq2_res.status_code == 201
    eq2_id = eq2_res.json()["id"]

    # 4. Create Equipment 3 (Pumping Unit - not in selection test)
    eq3_res = client.post(
        "/api/v1/equipment",
        headers=headers,
        json={
            "code": "BOM-003",
            "name": "Bomba Centrífuga de Enfriamiento",
            "brand": "Grundfos",
            "model": "CR 15-3",
            "location": "Torre de Enfriamiento",
            "criticality": "LOW",
            "status": "ACTIVE",
        },
    )
    assert eq3_res.status_code == 201
    eq3_id = eq3_res.json()["id"]

    # 5. Create Work Order 1 on EQ1 (Completed with Technician, Activities, Signature)
    now = datetime.now(timezone.utc)
    wo1_res = client.post(
        "/api/v1/work-orders",
        headers=headers,
        json={
            "equipment_id": eq1_id,
            "technician_id": tech_id,
            "priority": "HIGH",
            "description": "Mantenimiento preventivo semestral y cambio de filtros",
            "notes": "Cambio de aceite sintético y reemplazo de filtro separador de aire",
            "estimated_hours": 3.5,
            "scheduled_date": (now - timedelta(days=5)).isoformat(),
            "start_date": (now - timedelta(days=5, hours=3)).isoformat(),
            "completion_date": (now - timedelta(days=5, hours=1)).isoformat(),
        },
    )
    assert wo1_res.status_code == 201
    wo1_id = wo1_res.json()["id"]

    # Add Activity to WO1
    client.post(
        f"/api/v1/work-orders/{wo1_id}/activities",
        headers=headers,
        json={"description": "Drenado y cambio de lubricante mineral a sintético"},
    )
    client.post(
        f"/api/v1/work-orders/{wo1_id}/activities",
        headers=headers,
        json={"description": "Inspección de válvulas termostáticas"},
    )

    # Add Signature to WO1
    client.post(
        f"/api/v1/work-orders/{wo1_id}/signatures",
        headers=headers,
        json={
            "type": "TECHNICIAN",
            "signature": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        },
    )

    # Mark WO1 completed. PATCH no longer closes orders (C-27) and the approval flow is
    # tested in test_work_order_review.py: here the sample data is written directly.
    _force_completed(wo1_id)

    # 6. Create Work Order 2 on EQ2 (In Progress)
    wo2_res = client.post(
        "/api/v1/work-orders",
        headers=headers,
        json={
            "equipment_id": eq2_id,
            "technician_id": tech_id,
            "priority": "CRITICAL",
            "description": "Falla en husillo principal por sobrecalentamiento",
            "notes": "Desmontaje de rodamientos de precisión",
            "estimated_hours": 6.0,
            "scheduled_date": (now - timedelta(days=2)).isoformat(),
            "start_date": (now - timedelta(days=1)).isoformat(),
        },
    )
    assert wo2_res.status_code == 201
    wo2_id = wo2_res.json()["id"]

    client.patch(
        f"/api/v1/work-orders/{wo2_id}",
        headers=headers,
        json={"status": "IN_PROGRESS"},
    )

    # 7. Create Incident on EQ2
    inc_res = client.post(
        "/api/v1/incidents",
        headers=headers,
        json={
            "equipment_id": eq2_id,
            "urgency": "HIGH",
            "description": "Vibración anómala detectada en eje Z antes de parada",
        },
    )
    assert inc_res.status_code == 201

    return {
        "tech_id": tech_id,
        "eq1_id": eq1_id,
        "eq2_id": eq2_id,
        "eq3_id": eq3_id,
        "wo1_id": wo1_id,
        "wo2_id": wo2_id,
    }


def test_report_preview_endpoint_returns_operational_data() -> None:
    """TDD: POST /api/v1/reports/preview calculates live KPIs and preview data for selected machines."""
    with TestClient(app) as client:
        tokens = register_user(client, "supervisor@plant.com", "Acme Precision")
        headers = get_headers(tokens)
        seed = setup_sample_maintenance_data(client, headers)

        today = date.today()
        start_date = (today - timedelta(days=30)).isoformat()
        end_date = (today + timedelta(days=5)).isoformat()

        # Request preview only for EQ1 and EQ2
        preview_res = client.post(
            "/api/v1/reports/preview",
            headers=headers,
            json={
                "type": "MAINTENANCE_REPORT",
                "equipment_ids": [seed["eq1_id"], seed["eq2_id"]],
                "start_date": start_date,
                "end_date": end_date,
                "sections": ["summary", "equipment", "maintenance", "metrics", "charts"],
            },
        )
        assert preview_res.status_code == 200, preview_res.text
        data = preview_res.json()

        # Assert correct scope
        assert data["selected_equipment_count"] == 2
        assert len(data["equipment_summary"]) == 2
        
        # Verify equipment details are present
        eq_codes = [e["code"] for e in data["equipment_summary"]]
        assert "CMP-001" in eq_codes
        assert "CNC-002" in eq_codes
        assert "BOM-003" not in eq_codes  # EQ3 was not selected!

        # Assert operational metrics
        assert data["summary_metrics"]["total_work_orders"] == 2
        assert data["summary_metrics"]["completed_work_orders"] == 1
        assert data["summary_metrics"]["in_progress_work_orders"] == 1
        assert data["summary_metrics"]["total_incidents"] == 1
        assert "trend_charts" in data


def test_report_generation_with_explicit_equipment_selection() -> None:
    """TDD: POST /api/v1/reports persists a report with equipment_ids and builds professional PDF."""
    with TestClient(app) as client:
        tokens = register_user(client, "plant_lead@plant.com", "Turbine Works")
        headers = get_headers(tokens)
        seed = setup_sample_maintenance_data(client, headers)

        today = date.today()
        start_date = (today - timedelta(days=15)).isoformat()
        end_date = (today + timedelta(days=5)).isoformat()

        # Generate report for CMP-001 only
        gen_res = client.post(
            "/api/v1/reports",
            headers=headers,
            json={
                "type": "MAINTENANCE_REPORT",
                "format": "PDF",
                "equipment_ids": [seed["eq1_id"]],
                "start_date": start_date,
                "end_date": end_date,
                "sections": [
                    "summary",
                    "equipment",
                    "maintenance",
                    "technicians",
                    "approvals_signatures",
                    "charts",
                ],
            },
        )
        assert gen_res.status_code == 201, gen_res.text
        report_data = gen_res.json()
        report_id = report_data["id"]

        # Download the generated PDF
        dl_res = client.get(f"/api/v1/reports/{report_id}/download", headers=headers)
        assert dl_res.status_code == 200
        assert dl_res.headers["content-type"] == "application/pdf"
        
        # Verify PDF size is non-trivial and valid
        pdf_bytes = dl_res.content
        assert len(pdf_bytes) > 2000
        assert pdf_bytes.startswith(b"%PDF")


def test_report_tenant_isolation_cannot_include_other_company_equipment() -> None:
    """TDD: Tenant 1 cannot generate reports for Tenant 2 equipment."""
    with TestClient(app) as client:
        tokens1 = register_user(client, "tenant1@corp.com", "Company One")
        headers1 = get_headers(tokens1)
        seed1 = setup_sample_maintenance_data(client, headers1)

        tokens2 = register_user(client, "tenant2@corp.com", "Company Two")
        headers2 = get_headers(tokens2)

        # Tenant 2 tries to generate report specifying Tenant 1's equipment ID
        today = date.today()
        res = client.post(
            "/api/v1/reports/preview",
            headers=headers2,
            json={
                "type": "MAINTENANCE_REPORT",
                "equipment_ids": [seed1["eq1_id"]],
                "start_date": (today - timedelta(days=10)).isoformat(),
                "end_date": today.isoformat(),
            },
        )
        # Should return 404 or empty list with 0 machines
        if res.status_code == 200:
            assert res.json()["selected_equipment_count"] == 0
        else:
            assert res.status_code in {400, 403, 404}


def test_report_excel_and_csv_generation_with_operational_data() -> None:
    """TDD: XLSX and CSV exports contain real equipment and work order data."""
    with TestClient(app) as client:
        tokens = register_user(client, "audit@plant.com", "Audit Corp")
        headers = get_headers(tokens)
        seed = setup_sample_maintenance_data(client, headers)

        today = date.today()
        # Generate XLSX
        xlsx_res = client.post(
            "/api/v1/reports",
            headers=headers,
            json={
                "type": "MAINTENANCE_REPORT",
                "format": "XLSX",
                "equipment_ids": [seed["eq1_id"], seed["eq2_id"]],
                "start_date": (today - timedelta(days=15)).isoformat(),
                "end_date": (today + timedelta(days=5)).isoformat(),
            },
        )
        assert xlsx_res.status_code == 201
        xlsx_id = xlsx_res.json()["id"]

        dl_xlsx = client.get(f"/api/v1/reports/{xlsx_id}/download", headers=headers)
        assert dl_xlsx.status_code == 200
        assert "spreadsheetml" in dl_xlsx.headers["content-type"]
        assert len(dl_xlsx.content) > 1000

        # Generate CSV
        csv_res = client.post(
            "/api/v1/reports",
            headers=headers,
            json={
                "type": "MAINTENANCE_REPORT",
                "format": "CSV",
                "equipment_ids": [seed["eq1_id"]],
                "start_date": (today - timedelta(days=15)).isoformat(),
                "end_date": (today + timedelta(days=5)).isoformat(),
            },
        )
        assert csv_res.status_code == 201
        csv_id = csv_res.json()["id"]

        dl_csv = client.get(f"/api/v1/reports/{csv_id}/download", headers=headers)
        assert dl_csv.status_code == 200
        assert "text/csv" in dl_csv.headers["content-type"]
        csv_text = dl_csv.text
        assert "CMP-001" in csv_text
        assert "Compresor Principal de Tornillo" in csv_text
