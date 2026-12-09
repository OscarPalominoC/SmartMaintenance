"""C-13 (RF-01): password recovery by email with a single-use, 30-minute token."""

import asyncio
import re
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update

from app.core.rate_limit import reset_rate_limits
from app.database.base import Base
from app.database.session import SessionLocal, engine
from app.main import app
from app.models import AuditLog, PasswordResetToken
from app.services.email import InMemoryEmailSender, provide_email_sender

PASSWORD = "Password123*"
NEW_PASSWORD = "BrandNew456*"


async def _reset_database() -> None:
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)


@pytest.fixture(autouse=True)
def clean_database() -> Iterator[None]:
    asyncio.run(_reset_database())
    reset_rate_limits()
    yield
    reset_rate_limits()


@pytest.fixture
def outbox() -> Iterator[InMemoryEmailSender]:
    sender = InMemoryEmailSender()
    app.dependency_overrides[provide_email_sender] = lambda: sender
    yield sender
    app.dependency_overrides.pop(provide_email_sender, None)


def _register(client: TestClient, email: str = "ana@reset.co") -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={"company": {"name": f"Reset {email}", "nit": f"NIT-{email}"}, "first_name": "Ana",
              "email": email, "password": PASSWORD},
    )
    assert res.status_code == 201, res.text
    return dict(res.json())


def _token_from(sender: InMemoryEmailSender) -> str:
    match = re.search(r"/reset-password\?token=([A-Za-z0-9_\-]+)", sender.sent[-1].text)
    assert match, sender.sent[-1].text
    return match.group(1)


def _login(client: TestClient, password: str, email: str = "ana@reset.co") -> int:
    return client.post("/api/v1/auth/login", json={"email": email, "password": password}).status_code


def test_full_flow_changes_the_password_and_ends_every_session(outbox: InMemoryEmailSender) -> None:
    with TestClient(app) as client:
        tokens = _register(client)
        res = client.post("/api/v1/auth/forgot-password", json={"email": "ana@reset.co"})
        assert res.status_code == 202
        assert len(outbox.sent) == 1 and outbox.sent[0].to == "ana@reset.co"
        token = _token_from(outbox)

        res = client.post("/api/v1/auth/reset-password", json={"token": token, "new_password": NEW_PASSWORD})
        assert res.status_code == 200, res.text
        assert _login(client, PASSWORD) == 401
        assert _login(client, NEW_PASSWORD) == 200
        # Sessions opened before the reset are over.
        old = {"Authorization": f"Bearer {tokens['access_token']}"}
        assert client.get("/api/v1/auth/me", headers=old).status_code == 401
        assert client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 401


def test_the_token_is_stored_as_a_hash() -> None:
    sender = InMemoryEmailSender()
    app.dependency_overrides[provide_email_sender] = lambda: sender
    try:
        with TestClient(app) as client:
            _register(client)
            client.post("/api/v1/auth/forgot-password", json={"email": "ana@reset.co"})
            token = _token_from(sender)

            async def stored() -> list[str]:
                async with SessionLocal() as session:
                    return list((await session.scalars(select(PasswordResetToken.token_hash))).all())

            hashes = asyncio.run(stored())
            assert len(hashes) == 1 and token not in hashes[0] and len(hashes[0]) == 64
    finally:
        app.dependency_overrides.pop(provide_email_sender, None)


def test_an_unknown_email_gets_the_same_answer_and_no_mail(outbox: InMemoryEmailSender) -> None:
    with TestClient(app) as client:
        _register(client)
        known = client.post("/api/v1/auth/forgot-password", json={"email": "ana@reset.co"})
        unknown = client.post("/api/v1/auth/forgot-password", json={"email": "nobody@reset.co"})
        assert known.status_code == unknown.status_code == 202
        assert known.json() == unknown.json()
        assert [m.to for m in outbox.sent] == ["ana@reset.co"]


def test_an_inactive_user_gets_no_mail(outbox: InMemoryEmailSender) -> None:
    with TestClient(app) as client:
        owner = _register(client)
        headers = {"Authorization": f"Bearer {owner['access_token']}"}
        roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=headers).json()}
        user = client.post("/api/v1/users", headers=headers, json={
            "first_name": "Leo", "email": "leo@reset.co", "password": PASSWORD, "role_id": roles["OPERATOR"]}).json()
        assert client.patch(f"/api/v1/users/{user['id']}/deactivate", headers=headers).status_code == 200
        assert client.post("/api/v1/auth/forgot-password", json={"email": "leo@reset.co"}).status_code == 202
        assert outbox.sent == []


def test_a_used_token_is_refused(outbox: InMemoryEmailSender) -> None:
    with TestClient(app) as client:
        _register(client)
        client.post("/api/v1/auth/forgot-password", json={"email": "ana@reset.co"})
        token = _token_from(outbox)
        assert client.post("/api/v1/auth/reset-password", json={"token": token, "new_password": NEW_PASSWORD}).status_code == 200
        again = client.post("/api/v1/auth/reset-password", json={"token": token, "new_password": "Another789*"})
        assert again.status_code == 400
        assert _login(client, NEW_PASSWORD) == 200


def test_an_expired_token_is_refused(outbox: InMemoryEmailSender) -> None:
    with TestClient(app) as client:
        _register(client)
        client.post("/api/v1/auth/forgot-password", json={"email": "ana@reset.co"})
        token = _token_from(outbox)

        async def expire() -> None:
            async with SessionLocal() as session:
                await session.execute(update(PasswordResetToken).values(expires_at=datetime.now(UTC) - timedelta(minutes=1)))
                await session.commit()

        asyncio.run(expire())
        res = client.post("/api/v1/auth/reset-password", json={"token": token, "new_password": NEW_PASSWORD})
        assert res.status_code == 400
        assert _login(client, PASSWORD) == 200


def test_a_new_request_invalidates_the_previous_link(outbox: InMemoryEmailSender) -> None:
    with TestClient(app) as client:
        _register(client)
        client.post("/api/v1/auth/forgot-password", json={"email": "ana@reset.co"})
        first = _token_from(outbox)
        client.post("/api/v1/auth/forgot-password", json={"email": "ana@reset.co"})
        second = _token_from(outbox)
        assert first != second
        assert client.post("/api/v1/auth/reset-password", json={"token": first, "new_password": NEW_PASSWORD}).status_code == 400
        assert client.post("/api/v1/auth/reset-password", json={"token": second, "new_password": NEW_PASSWORD}).status_code == 200


def test_an_unknown_token_is_refused(outbox: InMemoryEmailSender) -> None:
    with TestClient(app) as client:
        res = client.post("/api/v1/auth/reset-password", json={"token": "x" * 43, "new_password": NEW_PASSWORD})
        assert res.status_code == 400


def test_the_reset_is_audited(outbox: InMemoryEmailSender) -> None:
    with TestClient(app) as client:
        _register(client)
        client.post("/api/v1/auth/forgot-password", json={"email": "ana@reset.co"})
        client.post("/api/v1/auth/reset-password", json={"token": _token_from(outbox), "new_password": NEW_PASSWORD})

        async def logs() -> list[str]:
            async with SessionLocal() as session:
                rows = await session.scalars(select(AuditLog).where(AuditLog.table_name == "usuarios"))
                return [str(r.details) for r in rows.all()]

        assert any("password reset" in d for d in asyncio.run(logs()))


def test_the_mail_follows_the_user_language(outbox: InMemoryEmailSender) -> None:
    with TestClient(app) as client:
        tokens = _register(client)
        client.patch("/api/v1/auth/me/preferences", headers={"Authorization": f"Bearer {tokens['access_token']}"},
                     json={"language": "en"})
        client.post("/api/v1/auth/forgot-password", json={"email": "ana@reset.co"})
        assert "password" in outbox.sent[-1].subject.lower()
        assert "30 minutes" in outbox.sent[-1].text


@pytest.mark.parametrize(
    ("path", "payload"),
    [
        ("/api/v1/auth/forgot-password", {"email": "not-an-email"}),
        ("/api/v1/auth/forgot-password", {"email": "a@b.co", "extra": 1}),
        ("/api/v1/auth/reset-password", {"token": "abc", "new_password": "short"}),
        ("/api/v1/auth/reset-password", {"new_password": NEW_PASSWORD}),
    ],
)
def test_invalid_payloads_are_422(outbox: InMemoryEmailSender, path: str, payload: dict[str, object]) -> None:
    with TestClient(app) as client:
        assert client.post(path, json=payload).status_code == 422


def test_forgot_password_is_rate_limited(outbox: InMemoryEmailSender) -> None:
    with TestClient(app) as client:
        _register(client)
        codes = [client.post("/api/v1/auth/forgot-password", json={"email": "ana@reset.co"}).status_code
                 for _ in range(4)]
        assert codes[:3] == [202, 202, 202]
        assert codes[3] == 429
        limited = client.post("/api/v1/auth/forgot-password", json={"email": "ana@reset.co"})
        assert int(limited.headers["Retry-After"]) > 0
        # Only the accepted requests sent mail.
        assert len(outbox.sent) == 3


def test_reset_password_is_rate_limited(outbox: InMemoryEmailSender) -> None:
    with TestClient(app) as client:
        codes = [client.post("/api/v1/auth/reset-password", json={"token": f"guess{i:040d}", "new_password": NEW_PASSWORD}).status_code
                 for i in range(11)]
        assert codes[:10] == [400] * 10
        assert codes[10] == 429


def test_the_answer_does_the_same_work_for_any_address(monkeypatch: pytest.MonkeyPatch) -> None:
    """Review: an existing account wrote and committed its token before the 202, so the
    response time told which addresses exist. The lookup and the token now run after
    the response, identically for every address."""
    import app.api.auth.router as auth_router

    scheduled: list[str] = []

    async def record(email: str, sender: object) -> None:
        scheduled.append(email)

    monkeypatch.setattr(auth_router, "issue_reset_link", record)
    with TestClient(app) as client:
        _register(client)
        for email in ("ana@reset.co", "nobody@reset.co"):
            res = client.post("/api/v1/auth/forgot-password", json={"email": email})
            assert res.status_code == 202
    assert scheduled == ["ana@reset.co", "nobody@reset.co"]

    async def tokens() -> int:
        async with SessionLocal() as session:
            return len((await session.scalars(select(PasswordResetToken))).all())

    assert asyncio.run(tokens()) == 0  # nothing was written while answering
