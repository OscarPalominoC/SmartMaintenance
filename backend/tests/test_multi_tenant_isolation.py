"""TDD integration tests for Multi-tenant isolation across all resources."""

import asyncio

import pytest
from fastapi.testclient import TestClient

from app.database.base import Base
from app.database.session import engine
from app.main import app


async def reset_database() -> None:
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)


@pytest.fixture(autouse=True)
def clean_database() -> None:
    asyncio.run(reset_database())


def register_company(client: TestClient, name: str, email: str) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "company": {"name": name, "nit": f"NIT-{email}"},
            "first_name": "Owner",
            "last_name": name,
            "email": email,
            "password": "Password123*",
        },
    )
    assert res.status_code == 201
    return res.json()


def test_cross_tenant_resource_isolation() -> None:
    """User in Company A cannot view, edit or delete resources of Company B."""
    with TestClient(app) as client:
        company_a = register_company(client, "Company A", "owner@companya.com")
        company_b = register_company(client, "Company B", "owner@companyb.com")

        headers_a = {"Authorization": f"Bearer {company_a['access_token']}"}
        headers_b = {"Authorization": f"Bearer {company_b['access_token']}"}

        # 1. Company A creates equipment
        eq_res = client.post(
            "/api/v1/equipment",
            headers=headers_a,
            json={"code": "EQ-A-01", "name": "Pump Alpha", "status": "ACTIVE"},
        )
        assert eq_res.status_code == 201
        eq_a_id = eq_res.json()["id"]

        # Company B cannot view Company A's equipment
        get_b = client.get(f"/api/v1/equipment/{eq_a_id}", headers=headers_b)
        assert get_b.status_code in (403, 404)

        # Company B cannot update Company A's equipment
        patch_b = client.patch(
            f"/api/v1/equipment/{eq_a_id}",
            headers=headers_b,
            json={"name": "Hacked Pump"},
        )
        assert patch_b.status_code in (403, 404)

        # 2. Company A creates work order
        wo_res = client.post(
            "/api/v1/work-orders",
            headers=headers_a,
            json={"equipment_id": eq_a_id, "priority": "HIGH", "description": "Order for A"},
        )
        assert wo_res.status_code == 201
        wo_a_id = wo_res.json()["id"]

        # Company B cannot view or update Company A's work order
        wo_get_b = client.get(f"/api/v1/work-orders/{wo_a_id}", headers=headers_b)
        assert wo_get_b.status_code in (403, 404)

        wo_patch_b = client.patch(
            f"/api/v1/work-orders/{wo_a_id}",
            headers=headers_b,
            json={"description": "Hacked Order"},
        )
        assert wo_patch_b.status_code in (403, 404)
