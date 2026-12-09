"""C-23: a role and its permissions are created in one transaction.

Before, the client created the role and then assigned permissions in a second call: if the
second failed, an empty role was left behind. Now POST /roles accepts `permission_ids` and
either everything is saved (with one PERMISSION_CHANGE audit entry) or nothing is.
"""

import asyncio

import pytest
from fastapi.testclient import TestClient

from app.database.base import Base
from app.database.session import engine
from app.main import app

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
        json={
            "company": {"name": f"Atomic {tag}", "nit": f"NIT-ATOM-{tag}"},
            "first_name": "Olga",
            "last_name": "Owner",
            "email": f"owner-{tag}@atomic-example.com",
            "password": PASSWORD,
        },
    )
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _role_codes(client: TestClient, owner: dict[str, str]) -> set[str]:
    return {r["code"] for r in client.get("/api/v1/roles", headers=owner).json()}


def test_role_is_created_with_its_permissions_and_one_audit_entry() -> None:
    with TestClient(app) as client:
        owner = _register(client, "ok")
        chosen = sorted(p["id"] for p in client.get("/api/v1/permissions", headers=owner).json()[:3])
        res = client.post(
            "/api/v1/roles", headers=owner, json={"name": "Planner", "code": "PLANNER", "permission_ids": chosen}
        )
        assert res.status_code == 201, res.text
        role_id = res.json()["id"]
        granted = client.get(f"/api/v1/roles/{role_id}/permissions", headers=owner).json()
        assert sorted(p["id"] for p in granted) == chosen
        audit = client.get("/api/v1/audit", headers=owner, params={"page[size]": 100}).json()["data"]
        entries = [e for e in audit if e["action"] == "PERMISSION_CHANGE" and e["record_id"] == role_id]
        assert len(entries) == 1
        assert all(str(pid) in entries[0]["details"] for pid in chosen)


def test_without_permission_ids_the_role_starts_empty_and_is_not_audited_as_a_change() -> None:
    with TestClient(app) as client:
        owner = _register(client, "empty")
        res = client.post("/api/v1/roles", headers=owner, json={"name": "Empty", "code": "EMPTY"})
        assert res.status_code == 201, res.text
        assert client.get(f"/api/v1/roles/{res.json()['id']}/permissions", headers=owner).json() == []
        audit = client.get("/api/v1/audit", headers=owner, params={"page[size]": 100}).json()["data"]
        assert not [e for e in audit if e["action"] == "PERMISSION_CHANGE"]


def test_an_unknown_permission_leaves_no_role_behind() -> None:
    with TestClient(app) as client:
        owner = _register(client, "unknown")
        res = client.post(
            "/api/v1/roles", headers=owner, json={"name": "Ghost", "code": "GHOST", "permission_ids": [999_999]}
        )
        assert res.status_code == 422, res.text
        assert "GHOST" not in _role_codes(client, owner)
        # The code is still free: the failed attempt did not reserve it.
        assert client.post("/api/v1/roles", headers=owner, json={"name": "Ghost", "code": "GHOST"}).status_code == 201


def test_repeated_or_malformed_permission_ids_are_422() -> None:
    with TestClient(app) as client:
        owner = _register(client, "bad")
        perm = client.get("/api/v1/permissions", headers=owner).json()[0]["id"]
        for ids in ([perm, perm], ["x"], [-1]):
            res = client.post("/api/v1/roles", headers=owner, json={"name": "Bad", "code": "BAD", "permission_ids": ids})
            assert res.status_code == 422, (ids, res.text)
        assert "BAD" not in _role_codes(client, owner)


def test_auth_and_role_are_enforced() -> None:
    with TestClient(app) as client:
        owner = _register(client, "auth")
        body = {"name": "X", "code": "XROLE", "permission_ids": []}
        assert client.post("/api/v1/roles", json=body).status_code == 401
        roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
        created = client.post(
            "/api/v1/users",
            headers=owner,
            json={"first_name": "Ad", "last_name": "Min", "email": "admin@atomic-example.com", "password": PASSWORD, "role_id": roles["ADMIN"]},
        )
        assert created.status_code == 201, created.text
        token = client.post("/api/v1/auth/login", json={"email": "admin@atomic-example.com", "password": PASSWORD}).json()["access_token"]
        assert client.post("/api/v1/roles", headers={"Authorization": f"Bearer {token}"}, json=body).status_code == 403
        assert "XROLE" not in _role_codes(client, owner)


def test_permissions_of_the_catalog_are_global_so_another_company_can_use_them() -> None:
    # Permissions are a global catalog (no company_id): the same id works for every tenant,
    # and a role created by one company is invisible to the other (404).
    with TestClient(app) as client:
        a = _register(client, "ta")
        b = _register(client, "tb")
        perm = client.get("/api/v1/permissions", headers=a).json()[0]["id"]
        role = client.post("/api/v1/roles", headers=a, json={"name": "A", "code": "AROLE", "permission_ids": [perm]})
        assert role.status_code == 201, role.text
        assert client.get(f"/api/v1/roles/{role.json()['id']}/permissions", headers=b).status_code == 404
