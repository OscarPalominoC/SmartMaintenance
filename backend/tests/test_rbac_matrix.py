"""C-07: server-side RBAC on every module (role x endpoint matrix).

Defaults come from PermissionService.assign_default_role_permissions (informe.md §11).
A forbidden call must be 403 regardless of the payload (the permission dependency
runs before body validation), so empty bodies are enough here.
"""

import asyncio

import pytest
from fastapi.testclient import TestClient

from app.database.base import Base
from app.database.session import engine
from app.main import app

ROLES = ("ADMIN", "WORKSHOP_MANAGER", "SUPERVISOR", "FIELD_TECHNICIAN", "OPERATOR", "EXTERNAL_CLIENT")


async def _reset_database() -> None:
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)


@pytest.fixture(scope="module")
def tenant() -> dict[str, dict[str, str]]:
    """One company with an owner and one user per system role; returns auth headers."""
    asyncio.run(_reset_database())
    with TestClient(app) as client:
        reg = client.post(
            "/api/v1/auth/register",
            json={
                "company": {"name": "RBAC SAS", "nit": "NIT-RBAC"},
                "first_name": "Carlos",
                "last_name": "Owner",
                "email": "owner@rbac-example.com",
                "password": "Password123*",
            },
        )
        assert reg.status_code == 201, reg.text
        owner = {"Authorization": f"Bearer {reg.json()['access_token']}"}
        roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
        headers: dict[str, dict[str, str]] = {"OWNER": owner}
        for code in ROLES:
            email = f"{code.lower()}@rbac-example.com"
            created = client.post(
                "/api/v1/users",
                headers=owner,
                json={"first_name": code.title(), "last_name": "User", "email": email,
                      "password": "Password123*", "role_id": roles[code]},
            )
            assert created.status_code == 201, created.text
            token = client.post("/api/v1/auth/login", json={"email": email, "password": "Password123*"}).json()
            headers[code] = {"Authorization": f"Bearer {token['access_token']}"}
        # Fixtures referenced by id below.
        eq = client.post("/api/v1/equipment", headers=owner, json={"name": "Bomba P-1", "code": "EQ-RBAC-1"})
        assert eq.status_code == 201, eq.text
        wo = client.post("/api/v1/work-orders", headers=owner,
                         json={"equipment_id": eq.json()["id"], "priority": "HIGH", "description": "OT RBAC"})
        assert wo.status_code == 201, wo.text
        headers["_ids"] = {"equipment": str(eq.json()["id"]), "work_order": str(wo.json()["id"])}
    return headers


# (role, method, path, allowed)
CASES = [
    # EQUIPMENT / categories
    ("OPERATOR", "GET", "/equipment", True),
    ("OPERATOR", "POST", "/equipment", False),
    ("OPERATOR", "DELETE", "/equipment/{equipment}", False),
    ("EXTERNAL_CLIENT", "PATCH", "/equipment/{equipment}", False),
    ("WORKSHOP_MANAGER", "POST", "/equipment", True),
    ("SUPERVISOR", "POST", "/equipment", False),
    ("OPERATOR", "POST", "/categories", False),
    ("OPERATOR", "GET", "/categories", True),
    ("FIELD_TECHNICIAN", "PUT", "/equipment/{equipment}/spec", False),
    # MAINTENANCE
    ("OPERATOR", "GET", "/maintenance/plans", True),
    ("OPERATOR", "POST", "/maintenance/plans", False),
    ("FIELD_TECHNICIAN", "POST", "/maintenance/plans", False),
    ("SUPERVISOR", "POST", "/maintenance/plans", True),
    # INCIDENTS
    ("OPERATOR", "POST", "/incidents", True),
    ("EXTERNAL_CLIENT", "POST", "/incidents", False),
    ("EXTERNAL_CLIENT", "GET", "/incidents", True),
    # REPORTS
    ("OPERATOR", "GET", "/reports", False),
    ("OPERATOR", "GET", "/reports/dashboard", False),
    ("OPERATOR", "POST", "/reports", False),
    ("SUPERVISOR", "GET", "/reports", True),
    ("EXTERNAL_CLIENT", "GET", "/reports/dashboard", True),
    # AUDIT: owner/admin only
    ("OPERATOR", "GET", "/audit", False),
    ("SUPERVISOR", "GET", "/audit", False),
    ("WORKSHOP_MANAGER", "GET", "/audit", False),
    ("ADMIN", "GET", "/audit", True),
    ("OWNER", "GET", "/audit", True),
    # SIGNATURES on work orders
    ("OPERATOR", "POST", "/work-orders/{work_order}/signatures", True),  # executes its own orders
    ("EXTERNAL_CLIENT", "POST", "/work-orders/{work_order}/signatures", False),
    ("FIELD_TECHNICIAN", "POST", "/work-orders/{work_order}/signatures", True),
    ("OPERATOR", "GET", "/work-orders/{work_order}/signatures", True),  # SIGNATURES_READ
    ("EXTERNAL_CLIENT", "GET", "/work-orders/{work_order}/signatures", True),
    # Report generation writes files/rows: REPORTS:write (C-07 review); read-only roles cannot.
    ("EXTERNAL_CLIENT", "POST", "/reports", False),
    ("SUPERVISOR", "POST", "/reports", False),
    ("WORKSHOP_MANAGER", "POST", "/reports", True),
    ("EXTERNAL_CLIENT", "POST", "/reports/preview", True),
    # Evidence belongs to SIGNATURES ("Firmas y Evidencias")
    ("OPERATOR", "GET", "/work-orders/{work_order}/evidences", True),  # SIGNATURES_READ
    ("OPERATOR", "POST", "/work-orders/{work_order}/evidences", True),  # SIGNATURES_WRITE
    ("FIELD_TECHNICIAN", "POST", "/work-orders/{work_order}/evidences", True),
    # Maintenance types belong to the company since C-19: MAINTENANCE:write.
    ("ADMIN", "POST", "/maintenance/types", True),
    ("SUPERVISOR", "POST", "/maintenance/types", True),
    ("FIELD_TECHNICIAN", "POST", "/maintenance/types", False),
    ("OPERATOR", "POST", "/maintenance/types", False),
    ("OWNER", "POST", "/maintenance/types", True),
    # ALERTS (maintenance-derived)
    ("OPERATOR", "GET", "/alerts", True),
]


@pytest.mark.parametrize(("role", "method", "path", "allowed"), CASES)
def test_rbac_matrix(tenant: dict[str, dict[str, str]], role: str, method: str, path: str, allowed: bool) -> None:
    url = "/api/v1" + path.format(**tenant["_ids"])
    with TestClient(app) as client:
        response = client.request(method, url, headers=tenant[role], json={})
    if allowed:
        assert response.status_code not in (401, 403), f"{role} {method} {path}: {response.status_code} {response.text}"
    else:
        assert response.status_code == 403, f"{role} {method} {path}: {response.status_code} {response.text}"


def test_unauthenticated_calls_are_401(tenant: dict[str, dict[str, str]]) -> None:
    with TestClient(app) as client:
        for path in ("/equipment", "/categories", "/maintenance/plans", "/incidents", "/reports", "/audit", "/alerts"):
            assert client.get("/api/v1" + path).status_code == 401, path


def test_search_only_returns_modules_the_role_can_read(tenant: dict[str, dict[str, str]]) -> None:
    """OPERATOR has no USERS:read -> the search must not leak the user directory."""
    with TestClient(app) as client:
        operator = client.get("/api/v1/search", params={"q": "Carlos"}, headers=tenant["OPERATOR"]).json()
        admin = client.get("/api/v1/search", params={"q": "Carlos"}, headers=tenant["ADMIN"]).json()
    assert operator["users"] == []
    assert admin["users"], "ADMIN (USERS:read) must still find users"


def test_inactive_admin_role_cannot_read_audit(tenant: dict[str, dict[str, str]]) -> None:
    """C-07 review: a deactivated ADMIN role must not keep access to the audit log."""
    with TestClient(app) as client:
        roles = client.get("/api/v1/roles", headers=tenant["OWNER"]).json()
        admin_role = next(r for r in roles if r["code"] == "ADMIN")
        try:
            assert client.patch(f"/api/v1/roles/{admin_role['id']}", headers=tenant["OWNER"], json={"active": False}).status_code == 200
            assert client.get("/api/v1/audit", headers=tenant["ADMIN"]).status_code == 403
        finally:
            client.patch(f"/api/v1/roles/{admin_role['id']}", headers=tenant["OWNER"], json={"active": True})


def test_search_skips_queries_for_unreadable_modules(tenant: dict[str, dict[str, str]], monkeypatch: pytest.MonkeyPatch) -> None:
    """C-07 review: the user directory is not even queried for roles without USERS:read."""
    from app.services import search as search_module

    executed: list[str] = []
    original = search_module.GlobalSearchService.search

    async def spy(self, query, actor):  # type: ignore[no-untyped-def]
        original_execute = self.session.execute
        original_scalars = self.session.scalars

        async def scalars(stmt, *a, **k):  # type: ignore[no-untyped-def]
            executed.append(str(stmt))
            return await original_scalars(stmt, *a, **k)

        async def execute(stmt, *a, **k):  # type: ignore[no-untyped-def]
            executed.append(str(stmt))
            return await original_execute(stmt, *a, **k)

        self.session.scalars = scalars
        self.session.execute = execute
        return await original(self, query, actor)

    monkeypatch.setattr(search_module.GlobalSearchService, "search", spy)
    with TestClient(app) as client:
        client.get("/api/v1/search", params={"q": "Carlos"}, headers=tenant["OPERATOR"])
    import re

    user_table_queries = [sql for sql in executed if re.search(r"FROM (smartmaintenance\.)?usuarios\s", sql)]
    assert executed, "the spy must have seen the search queries"
    assert user_table_queries == []


def _user(email: str):  # type: ignore[no-untyped-def]
    from sqlalchemy import select

    from app.database.session import SessionLocal
    from app.models import User

    async def load():  # type: ignore[no-untyped-def]
        async with SessionLocal() as session:
            return await session.scalar(select(User).where(User.email == email))

    return asyncio.run(load())


def _audit_rows_in_report(email: str) -> int:
    from app.database.session import SessionLocal
    from app.schemas import ReportCreate
    from app.services.reports import ReportService

    actor = _user(email)

    async def build() -> int:
        async with SessionLocal() as session:
            dataset = await ReportService(session)._build_report_dataset(
                ReportCreate(type="AUDIT_PACKAGE", format="PDF", sections=["audit"]), actor
            )
            return len(dataset["audits"])

    return asyncio.run(build())


def test_report_audit_section_only_for_owner_or_admin(tenant: dict[str, dict[str, str]]) -> None:
    """C-07 review: reports must not become a side door to the audit log (GET /audit is owner/ADMIN)."""
    assert _audit_rows_in_report("workshop_manager@rbac-example.com") == 0
    assert _audit_rows_in_report("external_client@rbac-example.com") == 0
    assert _audit_rows_in_report("admin@rbac-example.com") > 0
    assert _audit_rows_in_report("owner@rbac-example.com") > 0


def test_deactivated_role_grants_no_permissions(tenant: dict[str, dict[str, str]]) -> None:
    """C-07 review: an inactive role must not keep granting module permissions."""
    with TestClient(app) as client:
        roles = client.get("/api/v1/roles", headers=tenant["OWNER"]).json()
        supervisor = next(r for r in roles if r["code"] == "SUPERVISOR")
        assert client.get("/api/v1/work-orders", headers=tenant["SUPERVISOR"]).status_code == 200
        try:
            client.patch(f"/api/v1/roles/{supervisor['id']}", headers=tenant["OWNER"], json={"active": False})
            assert client.get("/api/v1/work-orders", headers=tenant["SUPERVISOR"]).status_code == 403
        finally:
            client.patch(f"/api/v1/roles/{supervisor['id']}", headers=tenant["OWNER"], json={"active": True})


def test_audit_package_is_hidden_from_non_admin_report_readers(tenant: dict[str, dict[str, str]]) -> None:
    """C-07 review: a stored AUDIT_PACKAGE must not be listed/downloaded by REPORTS:read roles."""
    with TestClient(app) as client:
        created = client.post("/api/v1/reports", headers=tenant["ADMIN"], json={"type": "AUDIT_PACKAGE", "format": "CSV"})
        assert created.status_code == 201, created.text
        rid = created.json()["id"]
        listed = [r["id"] for r in client.get("/api/v1/reports", headers=tenant["EXTERNAL_CLIENT"]).json()["data"]]
        assert rid not in listed
        assert client.get(f"/api/v1/reports/{rid}/download", headers=tenant["EXTERNAL_CLIENT"]).status_code == 404
        assert client.get(f"/api/v1/reports/{rid}/download", headers=tenant["ADMIN"]).status_code == 200


def test_regular_reports_never_embed_audit_rows(tenant: dict[str, dict[str, str]]) -> None:
    """Only AUDIT_PACKAGE reports carry audit data, so other reports are safe for every reader."""
    from app.database.session import SessionLocal
    from app.schemas import ReportCreate
    from app.services.reports import ReportService

    admin = _user("admin@rbac-example.com")

    async def rows() -> int:
        async with SessionLocal() as session:
            data = await ReportService(session)._build_report_dataset(
                ReportCreate(type="MAINTENANCE_REPORT", format="PDF", sections=["audit"]), admin
            )
            return len(data["audits"])

    assert asyncio.run(rows()) == 0


def test_deleting_evidence_requires_delete_permission(tenant: dict[str, dict[str, str]]) -> None:
    with TestClient(app) as client:
        wo = tenant["_ids"]["work_order"]
        response = client.delete(f"/api/v1/work-orders/{wo}/evidences/999999", headers=tenant["FIELD_TECHNICIAN"])
    assert response.status_code == 403


def test_dashboard_compliance_is_null_without_data(tenant: dict[str, dict[str, str]]) -> None:
    """No invented 88.5% compliance for a tenant without maintenance calendar data: null (C-25)."""
    with TestClient(app) as client:
        stats = client.get("/api/v1/reports/dashboard", headers=tenant["OWNER"]).json()
    assert stats["preventive_compliance_rate"] is None
