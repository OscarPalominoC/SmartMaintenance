"""Evidence security after C-15: no references or external URLs, legacy rows served safely."""

import asyncio
import base64

import pytest
from fastapi.testclient import TestClient

from app.database.base import Base
from app.database.session import SessionLocal, engine
from app.enums import EvidenceStage
from app.main import app
from app.models import Evidence

PNG_1PX = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)


async def reset_database() -> None:
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)


@pytest.fixture(autouse=True)
def clean_database() -> None:
    asyncio.run(reset_database())


def _owner_and_order(client: TestClient) -> tuple[dict[str, str], int, int]:
    reg = client.post(
        "/api/v1/auth/register",
        json={"company": {"name": "Security Company", "nit": "NIT-SEC-1"}, "first_name": "Sec",
              "email": "sec@example.com", "password": "Password123*"},
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    owner_id = client.get("/api/v1/auth/me", headers=headers).json()["id"]
    eq = client.post("/api/v1/equipment", headers=headers, json={"code": "SEC-EQ-1", "name": "Pump"}).json()
    wo = client.post("/api/v1/work-orders", headers=headers, json={"equipment_id": eq["id"]}).json()
    return headers, int(wo["id"]), int(owner_id)


def _insert_legacy(order_id: int, user_id: int, file_path: str) -> int:
    async def insert() -> int:
        async with SessionLocal() as session:
            evidence = Evidence(order_id=order_id, user_id=user_id, file_path=file_path, stage=EvidenceStage.BEFORE)
            session.add(evidence)
            await session.commit()
            return evidence.id

    return asyncio.run(insert())


def test_json_references_and_external_urls_are_rejected() -> None:
    with TestClient(app) as client:
        headers, order_id, _ = _owner_and_order(client)
        for reference in ("https://evil.example.com/x.jpg", "/etc/passwd", "data:image/png;base64,AAAA"):
            res = client.post(f"/api/v1/work-orders/{order_id}/evidences", headers=headers,
                              json={"file_path": reference})
            assert res.status_code == 422, reference


def test_a_legacy_data_uri_evidence_is_served_as_an_image() -> None:
    with TestClient(app) as client:
        headers, order_id, owner_id = _owner_and_order(client)
        data_uri = "data:image/png;base64," + base64.b64encode(PNG_1PX).decode()
        evidence_id = _insert_legacy(order_id, owner_id, data_uri)
        listed = client.get(f"/api/v1/work-orders/{order_id}/evidences", headers=headers).json()
        assert "file_path" not in listed[0]
        res = client.get(f"/api/v1/evidences/{evidence_id}/file", headers=headers)
        assert res.status_code == 200
        assert res.headers["content-type"] == "image/png"
        assert res.content == PNG_1PX


@pytest.mark.parametrize(
    "legacy",
    ["https://example.com/foto.jpg", "/uploads/photo1.jpg", "../../etc/passwd", "data:text/html;base64,PHNjcmlwdD4="],
)
def test_other_legacy_references_are_never_fetched_or_served(legacy: str) -> None:
    with TestClient(app) as client:
        headers, order_id, owner_id = _owner_and_order(client)
        evidence_id = _insert_legacy(order_id, owner_id, legacy)
        assert client.get(f"/api/v1/evidences/{evidence_id}/file", headers=headers).status_code == 404
