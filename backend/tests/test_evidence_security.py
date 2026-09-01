"""TDD integration tests for Evidence validation and security."""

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


def test_evidence_file_security_validation() -> None:
    with TestClient(app) as client:
        # Register owner
        reg_res = client.post(
            "/api/v1/auth/register",
            json={
                "company": {"name": "Security Company", "nit": "NIT-SEC-1"},
                "first_name": "Sec",
                "last_name": "Owner",
                "email": "sec@example.com",
                "password": "Password123*",
            },
        )
        assert reg_res.status_code == 201
        headers = {"Authorization": f"Bearer {reg_res.json()['access_token']}"}

        # Create equipment & work order
        eq_res = client.post(
            "/api/v1/equipment",
            headers=headers,
            json={"code": "SEC-EQ-1", "name": "Security Pump", "status": "ACTIVE"},
        )
        assert eq_res.status_code == 201
        eq_id = eq_res.json()["id"]

        wo_res = client.post(
            "/api/v1/work-orders",
            headers=headers,
            json={"equipment_id": eq_id, "priority": "HIGH", "description": "Security test order"},
        )
        assert wo_res.status_code == 201
        wo_id = wo_res.json()["id"]

        # 1. Valid base64 JPEG evidence
        valid_b64 = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA="
        ev_ok = client.post(
            f"/api/v1/work-orders/{wo_id}/evidences",
            headers=headers,
            json={"file_path": valid_b64, "description": "Foto antes del mantenimiento"},
        )
        assert ev_ok.status_code == 201
        assert ev_ok.json()["description"] == "Foto antes del mantenimiento"

        # 2. Reject executable / invalid mime data URI
        invalid_mime = "data:application/x-msdownload;base64,TVqQAAMAAAAEAAAA//8AALgAAAAAAAAAQAA"
        ev_bad_mime = client.post(
            f"/api/v1/work-orders/{wo_id}/evidences",
            headers=headers,
            json={"file_path": invalid_mime, "description": "Malicious payload"},
        )
        assert ev_bad_mime.status_code == 400

        # 3. Reject oversized payload (> 2.5MB)
        large_payload = "data:image/png;base64," + ("A" * (3 * 1024 * 1024))
        ev_large = client.post(
            f"/api/v1/work-orders/{wo_id}/evidences",
            headers=headers,
            json={"file_path": large_payload, "description": "Giant image"},
        )
        assert ev_large.status_code == 400
