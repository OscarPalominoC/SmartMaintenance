"""C-03: registration conflicts must be distinguishable and honest.

The frontend maps the exact `detail` of each 409 to a specific message
(frontend/src/features/auth/authErrors.ts), so these strings are a contract.
"""

import asyncio

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.base import Base
from app.database.session import engine
from app.main import app
from app.services.auth import COMPANY_TAKEN_DETAIL, EMAIL_TAKEN_DETAIL


async def _reset_database() -> None:
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)


@pytest.fixture(autouse=True)
def clean_database() -> None:
    asyncio.run(_reset_database())


def _payload(email: str, nit: str, name: str = "Acme SAS") -> dict[str, object]:
    return {
        "company": {"name": name, "nit": nit},
        "first_name": "Ana",
        "last_name": "Ruiz",
        "email": email,
        "password": "Password123*",
    }


def test_conflict_details_are_a_stable_contract() -> None:
    assert EMAIL_TAKEN_DETAIL == "Email already registered"
    assert COMPANY_TAKEN_DETAIL == "Company registration failed due to existing name or NIT"


def test_duplicate_email_returns_email_taken() -> None:
    with TestClient(app) as client:
        assert client.post("/api/v1/auth/register", json=_payload("a@x.com", "NIT-1")).status_code == 201
        dup = client.post("/api/v1/auth/register", json=_payload("a@x.com", "NIT-2", "Other SAS"))
    assert dup.status_code == 409
    assert dup.json()["detail"] == EMAIL_TAKEN_DETAIL


def test_integrity_error_on_commit_returns_company_taken(monkeypatch: pytest.MonkeyPatch) -> None:
    """IntegrityError at commit is the only path to the company 409.

    Note: empresas has no UNIQUE on nombre/nit yet (schema change pending C-19),
    so a duplicate NIT is not rejected today; the mapping is tested directly.
    """
    from sqlalchemy.exc import IntegrityError

    original_commit = AsyncSession.commit

    async def integrity_commit(self: AsyncSession) -> None:
        if getattr(integrity_commit, "armed", False):
            integrity_commit.armed = False  # type: ignore[attr-defined]  # fail only the registration commit
            raise IntegrityError("COMMIT", {}, Exception('duplicate key value violates unique constraint "empresas_nit_key"'))
        await original_commit(self)

    monkeypatch.setattr(AsyncSession, "commit", integrity_commit)
    with TestClient(app) as client:
        integrity_commit.armed = True  # type: ignore[attr-defined]
        dup = client.post("/api/v1/auth/register", json=_payload("b@x.com", "NIT-1"))
    assert dup.status_code == 409
    assert dup.json()["detail"] == COMPANY_TAKEN_DETAIL


def test_non_integrity_commit_failure_is_not_reported_as_conflict(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A lost DB connection must not tell the user the company already exists."""
    original_commit = AsyncSession.commit

    async def failing_commit(self: AsyncSession) -> None:
        if getattr(failing_commit, "armed", False):
            failing_commit.armed = False  # type: ignore[attr-defined]  # fail one commit only
            raise OperationalError("COMMIT", {}, Exception("connection lost"))
        await original_commit(self)

    monkeypatch.setattr(AsyncSession, "commit", failing_commit)
    with TestClient(app, raise_server_exceptions=False) as client:
        failing_commit.armed = True  # type: ignore[attr-defined]
        response = client.post("/api/v1/auth/register", json=_payload("c@x.com", "NIT-9"))
    assert response.status_code == 500

    # Registration is atomic: nothing from the failed attempt may persist.
    from sqlalchemy import func, select

    from app.database.session import SessionLocal
    from app.models import Company

    async def companies() -> int:
        async with SessionLocal() as session:
            return await session.scalar(select(func.count()).select_from(Company)) or 0

    assert asyncio.run(companies()) == 0


def test_concurrent_duplicate_email_is_a_409_email_taken(monkeypatch: pytest.MonkeyPatch) -> None:
    """Code review C-03 (3rd): the unique-email violation raised at flush must be a 409,
    with the email message, not an uncaught 500."""
    from app.repositories.users import UserRepository

    with TestClient(app) as client:
        assert client.post("/api/v1/auth/register", json=_payload("same@x.com", "NIT-1")).status_code == 201

        async def not_found(self: UserRepository, email: str) -> None:
            return None  # simulates the race: both requests passed the pre-check

        monkeypatch.setattr(UserRepository, "by_email", not_found)
        dup = client.post("/api/v1/auth/register", json=_payload("same@x.com", "NIT-2", "Other SAS"))
    assert dup.status_code == 409
    assert dup.json()["detail"] == EMAIL_TAKEN_DETAIL


def test_catalog_endpoints_do_not_write() -> None:
    """Code review C-03 (3rd): GET /permissions* must be read-only (the catalog is
    ensured at startup); a flush-only repair there was silently rolled back."""
    from app.services.permissions import PermissionService

    calls: list[str] = []
    original = PermissionService.ensure_system_catalog

    async def spy(self: PermissionService):  # type: ignore[no-untyped-def]
        calls.append("ensure")
        return await original(self)

    with TestClient(app) as client:
        headers = {
            "Authorization": "Bearer "
            + client.post("/api/v1/auth/register", json=_payload("p@x.com", "NIT-P")).json()["access_token"]
        }
        PermissionService.ensure_system_catalog = spy  # type: ignore[method-assign]
        try:
            assert client.get("/api/v1/permissions/modules", headers=headers).status_code == 200
            assert client.get("/api/v1/permissions", headers=headers).status_code == 200
        finally:
            PermissionService.ensure_system_catalog = original  # type: ignore[method-assign]
    assert calls == []


@pytest.mark.parametrize(
    ("driver_message", "expected"),
    [
        ("UNIQUE constraint failed: usuarios.correo", EMAIL_TAKEN_DETAIL),  # SQLite
        ('duplicate key value violates unique constraint "ix_usuarios_correo"', EMAIL_TAKEN_DETAIL),  # PostgreSQL
        ('duplicate key value violates unique constraint "empresas_nit_key"', COMPANY_TAKEN_DETAIL),
        # User-entered values in the message must not fool the classifier:
        ('null value in column "nombre" violates not-null; Failing row contains (correo@acme.com)', None),
        ('duplicate key value violates unique constraint "permisos_codigo_key"', None),
    ],
)
def test_integrity_errors_are_classified_by_constraint(driver_message: str, expected: str | None) -> None:
    """Code review C-03 (4th): decide from the violated constraint, not any 'correo' substring."""
    from app.services.auth import conflict_detail_for

    assert conflict_detail_for(driver_message) == expected
