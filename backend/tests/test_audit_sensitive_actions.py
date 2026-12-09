"""C-08: sensitive actions leave exactly one audit entry with actor, company, IP and context."""

import asyncio
from typing import Any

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
            "company": {"name": f"Audit {tag}", "nit": f"NIT-AUD-{tag}"},
            "first_name": "Olga",
            "last_name": "Owner",
            "email": f"owner-{tag}@audit-example.com",
            "password": PASSWORD,
        },
    )
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _user(client: TestClient, owner: dict[str, str], email: str, role_code: str) -> tuple[int, dict[str, str]]:
    roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
    created = client.post(
        "/api/v1/users",
        headers=owner,
        json={"first_name": "Ana", "last_name": "User", "email": email, "password": PASSWORD, "role_id": roles[role_code]},
    )
    assert created.status_code == 201, created.text
    token = client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD}).json()["access_token"]
    return created.json()["id"], {"Authorization": f"Bearer {token}"}


def _me(client: TestClient, headers: dict[str, str]) -> int:
    return int(client.get("/api/v1/auth/me", headers=headers).json()["id"])


def _entries(client: TestClient, owner: dict[str, str], action: str) -> list[dict[str, Any]]:
    res = client.get("/api/v1/audit", headers=owner, params={"page[size]": 100})
    assert res.status_code == 200, res.text
    return [e for e in res.json()["data"] if e["action"] == action]


def test_report_download_is_audited_once_with_actor_and_ip() -> None:
    with TestClient(app) as client:
        owner = _register(client, "dl")
        rid = client.post("/api/v1/reports", headers=owner, json={"format": "CSV"}).json()["id"]
        assert client.get(f"/api/v1/reports/{rid}/download", headers=owner).status_code == 200
        [entry] = _entries(client, owner, "DOWNLOAD")
        assert entry["table_name"] == "reportes"
        assert entry["record_id"] == rid
        assert entry["user_id"] == _me(client, owner)
        assert entry["ip"]
        assert "CSV" in (entry["details"] or "")


def test_failed_download_is_not_audited() -> None:
    with TestClient(app) as client:
        company_a, company_b = _register(client, "a"), _register(client, "b")
        rid = client.post("/api/v1/reports", headers=company_a, json={"format": "CSV"}).json()["id"]
        assert client.get(f"/api/v1/reports/{rid}/download", headers=company_b).status_code == 404
        assert _entries(client, company_a, "DOWNLOAD") == []
        assert _entries(client, company_b, "DOWNLOAD") == []


def test_role_permission_change_is_audited_with_the_diff() -> None:
    with TestClient(app) as client:
        owner = _register(client, "perm")
        role = client.post("/api/v1/roles", headers=owner, json={"name": "Auditor", "code": "AUDITOR"})
        assert role.status_code == 201, role.text
        role_id = role.json()["id"]
        perms = client.get("/api/v1/permissions", headers=owner).json()
        chosen = sorted(p["id"] for p in perms[:2])
        res = client.post(f"/api/v1/roles/{role_id}/permissions", headers=owner, json={"permission_ids": chosen})
        assert res.status_code == 200, res.text
        [entry] = _entries(client, owner, "PERMISSION_CHANGE")
        assert entry["table_name"] == "roles"
        assert entry["record_id"] == role_id
        assert entry["user_id"] == _me(client, owner)
        assert all(str(pid) in entry["details"] for pid in chosen)


def test_role_deactivation_is_audited_as_a_permission_change() -> None:
    with TestClient(app) as client:
        owner = _register(client, "roleoff")
        role_id = client.post("/api/v1/roles", headers=owner, json={"name": "Temp", "code": "TEMP"}).json()["id"]
        assert client.patch(f"/api/v1/roles/{role_id}", headers=owner, json={"active": False}).status_code == 200
        [entry] = _entries(client, owner, "PERMISSION_CHANGE")
        assert entry["record_id"] == role_id
        assert "active" in entry["details"]
        # Renaming does not change what the role grants: no entry.
        assert client.patch(f"/api/v1/roles/{role_id}", headers=owner, json={"name": "Temp 2"}).status_code == 200
        assert len(_entries(client, owner, "PERMISSION_CHANGE")) == 1


def test_user_role_change_is_audited_as_a_permission_change() -> None:
    with TestClient(app) as client:
        owner = _register(client, "uroles")
        user_id, _ = _user(client, owner, "tech@audit-example.com", "FIELD_TECHNICIAN")
        roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
        before = {e["id"] for e in _entries(client, owner, "PERMISSION_CHANGE")}
        res = client.patch(f"/api/v1/users/{user_id}", headers=owner, json={"role_ids": [roles["SUPERVISOR"]]})
        assert res.status_code == 200, res.text
        [entry] = [e for e in _entries(client, owner, "PERMISSION_CHANGE") if e["id"] not in before]
        assert entry["table_name"] == "usuarios"
        assert entry["record_id"] == user_id
        assert str(roles["SUPERVISOR"]) in entry["details"]


@pytest.mark.parametrize("route", ["deactivate", "patch"])
def test_user_deactivation_is_audited_once(route: str) -> None:
    with TestClient(app) as client:
        owner = _register(client, f"off-{route}")
        user_id, _ = _user(client, owner, "op@audit-example.com", "OPERATOR")
        if route == "deactivate":
            res = client.patch(f"/api/v1/users/{user_id}/deactivate", headers=owner)
        else:
            res = client.patch(f"/api/v1/users/{user_id}", headers=owner, json={"active": False})
        assert res.status_code == 200, res.text
        [entry] = _entries(client, owner, "DEACTIVATE")
        assert entry["table_name"] == "usuarios"
        assert entry["record_id"] == user_id
        assert entry["user_id"] == _me(client, owner)


def test_updating_an_already_inactive_user_is_not_a_new_deactivation() -> None:
    with TestClient(app) as client:
        owner = _register(client, "twice")
        user_id, _ = _user(client, owner, "op2@audit-example.com", "OPERATOR")
        assert client.patch(f"/api/v1/users/{user_id}", headers=owner, json={"active": False}).status_code == 200
        assert client.patch(f"/api/v1/users/{user_id}", headers=owner, json={"active": False}).status_code == 200
        assert len(_entries(client, owner, "DEACTIVATE")) == 1


def test_work_order_status_change_is_audited_with_from_and_to() -> None:
    with TestClient(app) as client:
        owner = _register(client, "wo")
        eq = client.post("/api/v1/equipment", headers=owner, json={"name": "Bomba", "code": "EQ-AUD-1"}).json()["id"]
        wo = client.post("/api/v1/work-orders", headers=owner, json={"equipment_id": eq, "description": "x"})
        assert wo.status_code == 201, wo.text
        wo_id, initial = wo.json()["id"], wo.json()["status"]
        # Editing without a status change leaves no STATUS_CHANGE entry.
        assert client.patch(f"/api/v1/work-orders/{wo_id}", headers=owner, json={"notes": "n"}).status_code == 200
        assert _entries(client, owner, "STATUS_CHANGE") == []
        res = client.patch(f"/api/v1/work-orders/{wo_id}", headers=owner, json={"status": "CANCELLED"})
        assert res.status_code == 200, res.text
        [entry] = _entries(client, owner, "STATUS_CHANGE")
        assert entry["table_name"] == "ordenes_trabajo"
        assert entry["record_id"] == wo_id
        assert initial in entry["details"] and "CANCELLED" in entry["details"]


def test_assigning_a_technician_audits_the_implicit_status_change() -> None:
    with TestClient(app) as client:
        owner = _register(client, "assign")
        tech_id, _ = _user(client, owner, "t@audit-example.com", "FIELD_TECHNICIAN")
        eq = client.post("/api/v1/equipment", headers=owner, json={"name": "Torno", "code": "EQ-AUD-2"}).json()["id"]
        wo = client.post("/api/v1/work-orders", headers=owner, json={"equipment_id": eq}).json()
        assert wo["status"] == "OPEN"
        res = client.patch(f"/api/v1/work-orders/{wo['id']}", headers=owner, json={"technician_id": tech_id})
        assert res.status_code == 200, res.text
        [entry] = _entries(client, owner, "STATUS_CHANGE")
        assert "OPEN" in entry["details"] and "ASSIGNED" in entry["details"]


def test_new_audit_events_are_not_visible_to_another_company() -> None:
    with TestClient(app) as client:
        company_a, company_b = _register(client, "ta"), _register(client, "tb")
        rid = client.post("/api/v1/reports", headers=company_a, json={"format": "CSV"}).json()["id"]
        assert client.get(f"/api/v1/reports/{rid}/download", headers=company_a).status_code == 200
        assert len(_entries(client, company_a, "DOWNLOAD")) == 1
        assert _entries(client, company_b, "DOWNLOAD") == []


def test_admin_sees_the_new_events_and_a_technician_does_not() -> None:
    with TestClient(app) as client:
        owner = _register(client, "vis")
        _, admin = _user(client, owner, "admin@audit-example.com", "ADMIN")
        _, tech = _user(client, owner, "tech2@audit-example.com", "FIELD_TECHNICIAN")
        rid = client.post("/api/v1/reports", headers=owner, json={"format": "CSV"}).json()["id"]
        assert client.get(f"/api/v1/reports/{rid}/download", headers=owner).status_code == 200
        assert len(_entries(client, admin, "DOWNLOAD")) == 1
        assert client.get("/api/v1/audit", headers=tech).status_code == 403


def test_a_large_permission_change_keeps_every_id() -> None:
    with TestClient(app) as client:
        owner = _register(client, "big")
        role_id = client.post("/api/v1/roles", headers=owner, json={"name": "Big", "code": "BIG"}).json()["id"]
        all_ids = sorted(p["id"] for p in client.get("/api/v1/permissions", headers=owner).json())
        assert len(all_ids) > 20
        res = client.post(f"/api/v1/roles/{role_id}/permissions", headers=owner, json={"permission_ids": all_ids})
        assert res.status_code == 200, res.text
        [entry] = _entries(client, owner, "PERMISSION_CHANGE")
        assert str(all_ids) in entry["details"]


def test_reactivating_a_user_is_audited() -> None:
    with TestClient(app) as client:
        owner = _register(client, "react")
        user_id, _ = _user(client, owner, "op3@audit-example.com", "OPERATOR")
        assert client.patch(f"/api/v1/users/{user_id}", headers=owner, json={"active": False}).status_code == 200
        assert client.patch(f"/api/v1/users/{user_id}", headers=owner, json={"active": True}).status_code == 200
        [entry] = _entries(client, owner, "REACTIVATE")
        assert entry["record_id"] == user_id
        assert entry["user_id"] == _me(client, owner)


def test_deleting_a_role_is_audited_with_its_code() -> None:
    with TestClient(app) as client:
        owner = _register(client, "delrole")
        role_id = client.post("/api/v1/roles", headers=owner, json={"name": "Gone", "code": "GONE"}).json()["id"]
        assert client.delete(f"/api/v1/roles/{role_id}", headers=owner).status_code == 204
        [entry] = _entries(client, owner, "PERMISSION_CHANGE")
        assert entry["table_name"] == "roles"
        assert entry["record_id"] == role_id
        assert "GONE" in entry["details"]


@pytest.mark.parametrize("path_kind", ["role", "user"])
def test_active_null_is_rejected_and_not_audited(path_kind: str) -> None:
    with TestClient(app) as client:
        owner = _register(client, f"null-{path_kind}")
        if path_kind == "role":
            rid = client.post("/api/v1/roles", headers=owner, json={"name": "N", "code": "NUL"}).json()["id"]
            before = len(_entries(client, owner, "PERMISSION_CHANGE"))
            res = client.patch(f"/api/v1/roles/{rid}", headers=owner, json={"active": None})
        else:
            uid, _ = _user(client, owner, "op4@audit-example.com", "OPERATOR")
            before = len(_entries(client, owner, "PERMISSION_CHANGE"))
            res = client.patch(f"/api/v1/users/{uid}", headers=owner, json={"active": None})
        assert res.status_code == 422, res.text
        assert len(_entries(client, owner, "PERMISSION_CHANGE")) == before
        assert _entries(client, owner, "DEACTIVATE") == []


def test_record_keeps_long_details_intact() -> None:
    """The permission/role diff is forensic data: it must never be silently cut."""
    from sqlalchemy import select

    from app.database.session import SessionLocal
    from app.enums import AuditAction
    from app.models import AuditLog, User
    from app.services.audit import AuditService

    with TestClient(app) as client:
        owner = _register(client, "long")
        owner_id = _me(client, owner)

    details = "added: " + str(list(range(1000, 1400)))
    assert len(details) > 255

    async def _run() -> str | None:
        async with SessionLocal() as session:
            actor = await session.get(User, owner_id)
            assert actor is not None
            entry = await AuditService(session).record(actor, "roles", 1, AuditAction.PERMISSION_CHANGE, details=details)
            await session.commit()
            return (await session.scalar(select(AuditLog.details).where(AuditLog.id == entry.id)))

    assert asyncio.run(_run()) == details


def test_deleting_a_user_is_audited() -> None:
    with TestClient(app) as client:
        owner = _register(client, "deluser")
        # Created but never signed in: no audit row of their own blocks the delete.
        roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
        created = client.post(
            "/api/v1/users",
            headers=owner,
            json={"first_name": "Del", "last_name": "User", "email": "del@audit-example.com",
                  "password": PASSWORD, "role_id": roles["OPERATOR"]},
        )
        user_id = created.json()["id"]
        assert client.delete(f"/api/v1/users/{user_id}", headers=owner).status_code == 204
        [entry] = [e for e in _entries(client, owner, "DELETE") if e["table_name"] == "usuarios"]
        assert entry["record_id"] == user_id
        assert entry["user_id"] == _me(client, owner)
        assert "del@audit-example.com" in entry["details"]


def test_roles_granted_at_creation_are_audited() -> None:
    with TestClient(app) as client:
        owner = _register(client, "newroles")
        roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
        user_id, _ = _user(client, owner, "newadmin@audit-example.com", "ADMIN")
        [entry] = _entries(client, owner, "PERMISSION_CHANGE")
        assert entry["table_name"] == "usuarios"
        assert entry["record_id"] == user_id
        assert str(roles["ADMIN"]) in entry["details"]
