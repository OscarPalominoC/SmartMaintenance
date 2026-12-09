"""C-24: the long listings are paginated: never more than 100 items per response.

GET /equipment, /work-orders, /incidents, /audit and /reports return
{"data": [...], "meta": {page, size, total, pages}, "links": {self, first, last, prev, next}}
with page[number] (from 1) and page[size] (1-100, default 50). Newest first, stable order.
"""

import asyncio
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.database.base import Base
from app.database.session import engine
from app.main import app

PASSWORD = "Password123*"
LISTS = ["/api/v1/equipment", "/api/v1/work-orders", "/api/v1/incidents", "/api/v1/audit", "/api/v1/reports"]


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
            "company": {"name": f"Pages {tag}", "nit": f"NIT-PAGE-{tag}"},
            "first_name": "Olga",
            "last_name": "Owner",
            "email": f"owner-{tag}@pages-example.com",
            "password": PASSWORD,
        },
    )
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _user(client: TestClient, owner: dict[str, str], email: str, role_code: str) -> dict[str, str]:
    roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
    created = client.post(
        "/api/v1/users",
        headers=owner,
        json={"first_name": "Ana", "last_name": "User", "email": email, "password": PASSWORD, "role_id": roles[role_code]},
    )
    assert created.status_code == 201, created.text
    token = client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD}).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _seed(client: TestClient, owner: dict[str, str], count: int, tag: str = "") -> list[int]:
    """count equipment, work orders and incidents (and their audit entries); returns equipment ids."""
    ids = []
    for i in range(count):
        eq = client.post("/api/v1/equipment", headers=owner, json={"code": f"EQ{tag}{i}", "name": f"Equipo {i}"})
        assert eq.status_code == 201, eq.text
        ids.append(eq.json()["id"])
        assert client.post("/api/v1/work-orders", headers=owner, json={"equipment_id": ids[-1]}).status_code == 201
        assert client.post("/api/v1/incidents", headers=owner, json={"equipment_id": ids[-1]}).status_code == 201
    return ids


async def _add_audit_entries(user_id: int, count: int) -> None:
    from app.database.session import SessionLocal
    from app.enums import AuditAction
    from app.models import AuditLog

    async with SessionLocal() as session:
        session.add_all(
            AuditLog(user_id=user_id, table_name="equipos", record_id=i, action=AuditAction.UPDATE) for i in range(count)
        )
        await session.commit()


def _page(client: TestClient, headers: dict[str, str], url: str, **params: Any) -> Any:
    query = {f"page[{key}]": value for key, value in params.items()}
    return client.get(url, headers=headers, params=query)


def test_every_list_returns_the_envelope_with_default_size() -> None:
    with TestClient(app) as client:
        owner = _register(client, "env")
        _seed(client, owner, 3)
        assert client.post("/api/v1/reports", headers=owner, json={"format": "CSV"}).status_code == 201
        for url in LISTS:
            res = client.get(url, headers=owner)
            assert res.status_code == 200, (url, res.text)
            body = res.json()
            assert set(body) == {"data", "meta", "links"}, url
            assert body["meta"]["page"] == 1
            assert body["meta"]["size"] == 50
            assert body["meta"]["total"] == len(body["data"]) > 0, url
            assert body["meta"]["pages"] == 1
            assert body["links"]["prev"] is None and body["links"]["next"] is None


def test_pages_split_the_list_with_metadata_and_links() -> None:
    with TestClient(app) as client:
        owner = _register(client, "split")
        _seed(client, owner, 5)
        for url in ["/api/v1/equipment", "/api/v1/work-orders", "/api/v1/incidents"]:
            first = _page(client, owner, url, number=1, size=2).json()
            assert len(first["data"]) == 2
            assert first["meta"] == {"page": 1, "size": 2, "total": 5, "pages": 3}
            assert first["links"]["prev"] is None
            assert "page%5Bnumber%5D=2" in first["links"]["next"] or "page[number]=2" in first["links"]["next"]
            last = _page(client, owner, url, number=3, size=2).json()
            assert len(last["data"]) == 1
            assert last["links"]["next"] is None
            seen = [item["id"] for n in (1, 2, 3) for item in _page(client, owner, url, number=n, size=2).json()["data"]]
            # Every item exactly once, newest first.
            assert len(seen) == len(set(seen)) == 5
            assert seen == sorted(seen, reverse=True), url


def test_a_page_past_the_end_is_empty_not_an_error() -> None:
    with TestClient(app) as client:
        owner = _register(client, "past")
        _seed(client, owner, 1)
        res = _page(client, owner, "/api/v1/equipment", number=9, size=10)
        assert res.status_code == 200
        assert res.json()["data"] == []
        assert res.json()["meta"]["total"] == 1


@pytest.mark.parametrize("params", [{"size": 101}, {"size": 0}, {"number": 0}, {"size": "x"}, {"number": -1}])
def test_invalid_page_parameters_are_422(params: dict[str, Any]) -> None:
    with TestClient(app) as client:
        owner = _register(client, "bad")
        for url in LISTS:
            res = _page(client, owner, url, **params)
            assert res.status_code == 422, (url, params, res.text)


def test_no_response_exceeds_100_items() -> None:
    with TestClient(app) as client:
        owner = _register(client, "max")
        me = client.get("/api/v1/auth/me", headers=owner).json()["id"]
        asyncio.run(_add_audit_entries(me, 120))
        body = _page(client, owner, "/api/v1/audit", size=100).json()
        assert len(body["data"]) == 100
        assert body["meta"]["total"] > 100
        assert body["links"]["next"] is not None


def test_totals_and_items_belong_to_the_callers_company_only() -> None:
    with TestClient(app) as client:
        a = _register(client, "ta")
        b = _register(client, "tb")
        _seed(client, a, 4, "A")
        _seed(client, b, 1, "B")
        for url in ["/api/v1/equipment", "/api/v1/work-orders", "/api/v1/incidents"]:
            body = client.get(url, headers=b).json()
            assert body["meta"]["total"] == 1, url
            assert len(body["data"]) == 1


def test_audit_packages_are_not_counted_for_roles_that_cannot_see_them() -> None:
    with TestClient(app) as client:
        owner = _register(client, "rep")
        for fmt in ("CSV", "PDF"):
            assert client.post("/api/v1/reports", headers=owner, json={"format": fmt}).status_code == 201
        package = client.post("/api/v1/reports", headers=owner, json={"type": "AUDIT_PACKAGE", "format": "PDF"})
        assert package.status_code == 201, package.text
        assert client.get("/api/v1/reports", headers=owner).json()["meta"]["total"] == 3
        supervisor = _user(client, owner, "sup@pages-example.com", "SUPERVISOR")
        res = client.get("/api/v1/reports", headers=supervisor)
        if res.status_code == 200:  # SUPERVISOR may read reports; never the audit package
            body = res.json()
            assert body["meta"]["total"] == 2
            assert all(r["type"] != "AUDIT_PACKAGE" for r in body["data"])


def test_authentication_and_permissions_still_apply() -> None:
    with TestClient(app) as client:
        owner = _register(client, "auth")
        for url in LISTS:
            assert client.get(url).status_code == 401, url
        operator = _user(client, owner, "op@pages-example.com", "OPERATOR")
        assert client.get("/api/v1/audit", headers=operator).status_code == 403
