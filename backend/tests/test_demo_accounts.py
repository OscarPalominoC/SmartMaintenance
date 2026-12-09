"""Public demo accounts: an idempotent, non-destructive demo tenant and a public list of its
logins, only when DEMO_PASSWORD is set."""

import asyncio
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import func, select, update

from app.core.config import Settings, get_settings
from app.core.rate_limit import reset_rate_limits
from app.database.base import Base
from app.database.session import SessionLocal, engine
from app.jobs import demo as demo_job
from app.main import app
from app.models import Company, User
from app.services.demo import DEMO_ACCOUNTS, DEMO_COMPANY_NIT, DemoService

DEMO_PASSWORD = "DemoPass2026*"


async def _reset_database() -> None:
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)


async def _ensure_demo(password: str = DEMO_PASSWORD) -> None:
    async with SessionLocal() as session:
        await DemoService(session).ensure(password)


@pytest.fixture(autouse=True)
def clean_database() -> Iterator[None]:
    asyncio.run(_reset_database())
    reset_rate_limits()
    yield
    reset_rate_limits()


@pytest.fixture
def demo_enabled(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "demo_password", DEMO_PASSWORD)


def _login(client: TestClient, email: str, password: str = DEMO_PASSWORD) -> dict[str, str]:
    response = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200, (email, response.text)
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _total(client: TestClient, path: str, headers: dict[str, str]) -> int:
    response = client.get(path, headers=headers)
    assert response.status_code == 200, response.text
    return int(response.json()["meta"]["total"])


def test_the_demo_list_is_empty_while_the_demo_is_disabled() -> None:
    asyncio.run(_ensure_demo())
    with TestClient(app) as client:
        response = client.get("/api/v1/auth/demo-accounts")
    assert response.status_code == 200
    assert response.json() == {"password": None, "accounts": []}


def test_an_enabled_demo_lists_only_accounts_that_exist(demo_enabled: None) -> None:
    with TestClient(app) as client:
        assert client.get("/api/v1/auth/demo-accounts").json() == {"password": None, "accounts": []}


def test_the_demo_accounts_are_public_and_every_one_signs_in(demo_enabled: None) -> None:
    asyncio.run(_ensure_demo())
    with TestClient(app) as client:
        body = client.get("/api/v1/auth/demo-accounts").json()
        assert body["password"] == DEMO_PASSWORD
        assert [(a["email"], a["role"]) for a in body["accounts"]] == [
            (account.email, account.role) for account in DEMO_ACCOUNTS
        ]
        for account in DEMO_ACCOUNTS:
            me = client.get("/api/v1/auth/me", headers=_login(client, account.email)).json()
            assert me["is_owner"] == (account.role == "OWNER")
            assert account.role in [role["code"] for role in me["roles"]]


def test_the_demo_company_comes_with_sample_data() -> None:
    asyncio.run(_ensure_demo())
    with TestClient(app) as client:
        owner = _login(client, DEMO_ACCOUNTS[0].email)
        assert _total(client, "/api/v1/equipment", owner) >= 5
        assert _total(client, "/api/v1/work-orders", owner) >= 3
        assert _total(client, "/api/v1/incidents", owner) >= 2
        statuses = {o["status"] for o in client.get("/api/v1/work-orders", headers=owner).json()["data"]}
        # Nothing is COMPLETED without the evidence and approval the workflow demands.
        assert "COMPLETED" not in statuses


def test_rerunning_restores_the_logins_without_duplicating_data() -> None:
    asyncio.run(_ensure_demo())
    technician = next(a.email for a in DEMO_ACCOUNTS if a.role == "FIELD_TECHNICIAN")

    async def _vandalize() -> None:
        async with SessionLocal() as session:
            await session.execute(update(User).where(User.email == DEMO_ACCOUNTS[0].email).values(password_hash="x"))
            await session.execute(update(User).where(User.email == technician).values(active=False))
            await session.commit()

    asyncio.run(_vandalize())
    asyncio.run(_ensure_demo())

    async def _companies() -> int:
        async with SessionLocal() as session:
            return int(await session.scalar(select(func.count()).select_from(Company).where(Company.nit == DEMO_COMPANY_NIT)) or 0)

    assert asyncio.run(_companies()) == 1
    with TestClient(app) as client:
        owner = _login(client, DEMO_ACCOUNTS[0].email)
        _login(client, technician)
        assert _total(client, "/api/v1/equipment", owner) == 5


def test_the_demo_never_touches_other_companies() -> None:
    with TestClient(app) as client:
        reg = client.post(
            "/api/v1/auth/register",
            json={"company": {"name": "Cliente Real SAS", "nit": "NIT-REAL"}, "first_name": "Ana",
                  "email": "ana@real-example.com", "password": "Password123*"},
        )
        assert reg.status_code == 201, reg.text
    asyncio.run(_ensure_demo())
    asyncio.run(_ensure_demo())
    with TestClient(app) as client:
        real = _login(client, "ana@real-example.com", "Password123*")
        assert _total(client, "/api/v1/equipment", real) == 0


def test_the_command_refuses_to_run_without_a_demo_password(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "demo_password", "")
    assert demo_job.main() == 1


def test_the_command_creates_the_demo(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "demo_password", DEMO_PASSWORD)
    assert demo_job.main() == 0
    with TestClient(app) as client:
        _login(client, DEMO_ACCOUNTS[0].email)


@pytest.mark.parametrize("password", ["short", "       "])
def test_a_weak_demo_password_is_rejected(password: str) -> None:
    with pytest.raises(ValidationError):
        Settings(demo_password=password)
