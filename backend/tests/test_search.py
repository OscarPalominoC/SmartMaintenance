"""C-16 (RF-11): global search, isolated per company and filtered by read permissions."""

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


class Tenant:
    """A company with one matching record of each kind."""

    def __init__(self, client: TestClient, tag: str) -> None:
        self.client = client
        res = client.post(
            "/api/v1/auth/register",
            json={"company": {"name": f"Search {tag}", "nit": f"NIT-SE-{tag}"}, "first_name": f"Owner{tag}",
                  "email": f"owner-{tag}@search.co", "password": PASSWORD},
        )
        assert res.status_code == 201, res.text
        self.owner = {"Authorization": f"Bearer {res.json()['access_token']}"}
        self.roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=self.owner).json()}
        self.equipment = client.post("/api/v1/equipment", headers=self.owner,
                                     json={"code": f"TURB-{tag}", "name": "Turbina"}).json()["id"]
        self.order = client.post("/api/v1/work-orders", headers=self.owner,
                                 json={"equipment_id": self.equipment, "description": "Cambio de turbina"}).json()["id"]
        self.incident = client.post("/api/v1/incidents", headers=self.owner,
                                    json={"equipment_id": self.equipment, "description": "Ruido en turbina",
                                          "urgency": "HIGH"}).json()["id"]
        self.user_id = client.post("/api/v1/users", headers=self.owner,
                                   json={"first_name": "Turbino", "email": f"turbino-{tag}@search.co",
                                         "password": PASSWORD, "role_id": self.roles["FIELD_TECHNICIAN"]}).json()["id"]

    def search(self, q: str, headers: dict[str, str] | None = None) -> dict:  # type: ignore[type-arg]
        res = self.client.get("/api/v1/search", params={"q": q}, headers=headers or self.owner)
        assert res.status_code == 200, res.text
        return dict(res.json())

    def login_with_role(self, email: str, role_id: int) -> dict[str, str]:
        res = self.client.post("/api/v1/users", headers=self.owner,
                               json={"first_name": "R", "email": email, "password": PASSWORD, "role_id": role_id})
        assert res.status_code == 201, res.text
        token = self.client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD}).json()
        return {"Authorization": f"Bearer {token['access_token']}"}


def _ids(body: dict, group: str) -> list[int]:  # type: ignore[type-arg]
    return [item["id"] for item in body[group]]


def test_finds_every_kind_of_record() -> None:
    with TestClient(app) as client:
        t = Tenant(client, "a")
        body = t.search("turb")
        assert _ids(body, "equipments") == [t.equipment]
        assert _ids(body, "work_orders") == [t.order]
        assert _ids(body, "incidents") == [t.incident]
        assert _ids(body, "users") == [t.user_id]
        assert body["equipments"][0]["url"] == f"/equipment/{t.equipment}/history"
        assert body["work_orders"][0]["url"] == f"/work-orders?id={t.order}"


def test_a_work_order_is_found_by_its_number() -> None:
    with TestClient(app) as client:
        t = Tenant(client, "b")
        assert t.order in _ids(t.search(f"#{t.order}"), "work_orders")
        assert t.order in _ids(t.search(str(t.order)), "work_orders")


def test_never_returns_another_company_records() -> None:
    with TestClient(app) as client:
        a = Tenant(client, "c")
        b = Tenant(client, "d")
        body = a.search("turb")
        assert _ids(body, "equipments") == [a.equipment]
        assert b.equipment not in _ids(body, "equipments")
        assert b.order not in _ids(body, "work_orders")
        assert b.incident not in _ids(body, "incidents")
        assert b.user_id not in _ids(body, "users")
        # Not even by number.
        assert b.order not in _ids(a.search(f"#{b.order}"), "work_orders")


def test_only_modules_the_role_can_read() -> None:
    with TestClient(app) as client:
        t = Tenant(client, "e")
        role = client.post("/api/v1/roles", headers=t.owner, json={"name": "Equipos", "code": "EQ_ONLY"}).json()["id"]
        perms = {p["code"]: p["id"] for p in client.get("/api/v1/permissions", headers=t.owner).json()}
        res = client.post(f"/api/v1/roles/{role}/permissions", headers=t.owner,
                          json={"permission_ids": [perms["EQUIPMENT_READ"]]})
        assert res.status_code in (200, 201), res.text
        headers = t.login_with_role("eq-only-e@search.co", role)
        body = t.search("turb", headers)
        assert _ids(body, "equipments") == [t.equipment]
        assert body["work_orders"] == body["incidents"] == body["users"] == []


def test_like_wildcards_are_literal() -> None:
    with TestClient(app) as client:
        t = Tenant(client, "f")
        client.post("/api/v1/equipment", headers=t.owner, json={"code": "VAL-50", "name": "Válvula 50%"})
        # Only the name that really contains "%", not every equipment.
        assert [e["title"] for e in t.search("%")["equipments"]] == ["VAL-50 - Válvula 50%"]
        assert t.search("_")["equipments"] == []
        assert [e["title"] for e in t.search("50%")["equipments"]] == ["VAL-50 - Válvula 50%"]


@pytest.mark.parametrize("params", [{}, {"q": ""}, {"q": "   "}, {"q": "x" * 101}])
def test_an_empty_or_too_long_query_is_422(params: dict[str, str]) -> None:
    with TestClient(app) as client:
        t = Tenant(client, "g")
        assert client.get("/api/v1/search", params=params, headers=t.owner).status_code == 422


def test_search_requires_a_token() -> None:
    with TestClient(app) as client:
        assert client.get("/api/v1/search", params={"q": "turb"}).status_code == 401
