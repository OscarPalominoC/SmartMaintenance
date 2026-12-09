"""C-14 (HU-008): a daily email per user with the overdue and upcoming maintenances of
their company, sent once per day, in the user's language, and only to users who keep the
alerts on and can read maintenance."""

import asyncio
import smtplib
from datetime import UTC, date, datetime, timedelta
from typing import Any, ClassVar, Self

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.database.base import Base
from app.database.session import SessionLocal, engine
from app.main import app
from app.services.email import EmailMessage, EmailSendError, InMemoryEmailSender, SmtpEmailSender
from app.services.email_alerts import DailyAlertDigest, DigestSummary

PASSWORD = "Password123*"
TODAY = datetime.now(UTC).date()


async def _reset_database() -> None:
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)


@pytest.fixture(autouse=True)
def clean_database() -> None:
    asyncio.run(_reset_database())


def _run(sender: Any, today: date = TODAY, daily_limit: int = 450) -> DigestSummary:
    async def go() -> DigestSummary:
        async with SessionLocal() as session:
            return await DailyAlertDigest(session, sender, daily_limit=daily_limit).run(today)

    return asyncio.run(go())


class Company:
    """A tenant with an overdue and an upcoming maintenance on equipment `code`."""

    def __init__(self, client: TestClient, tag: str, code: str, *, schedule: bool = True) -> None:
        self.client = client
        self.tag = tag
        res = client.post(
            "/api/v1/auth/register",
            json={"company": {"name": f"Mail {tag}", "nit": f"NIT-ML-{tag}"}, "first_name": "Olga",
                  "email": f"owner-{tag}@mail.co", "password": PASSWORD},
        )
        assert res.status_code == 201, res.text
        self.owner_email = f"owner-{tag}@mail.co"
        self.owner = {"Authorization": f"Bearer {res.json()['access_token']}"}
        self.roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=self.owner).json()}
        if schedule:
            eq = client.post("/api/v1/equipment", headers=self.owner, json={"code": code, "name": "Compresor"}).json()
            type_id = client.get("/api/v1/maintenance/types", headers=self.owner).json()[0]["id"]
            plan = client.post("/api/v1/maintenance/plans", headers=self.owner,
                               json={"equipment_id": eq["id"], "maintenance_type_id": type_id, "frequency_days": 30}).json()
            for when in (TODAY - timedelta(days=3), TODAY + timedelta(days=2), TODAY + timedelta(days=30)):
                res = client.post("/api/v1/maintenance/calendar", headers=self.owner,
                                  json={"plan_id": plan["id"], "scheduled_date": when.isoformat()})
                assert res.status_code == 201, res.text

    def user(self, name: str, role: str) -> dict[str, str]:
        email = f"{name}-{self.tag}@mail.co"
        res = self.client.post("/api/v1/users", headers=self.owner,
                               json={"first_name": name, "email": email, "password": PASSWORD, "role_id": self.roles[role]})
        assert res.status_code == 201, res.text
        token = self.client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD}).json()
        return {"Authorization": f"Bearer {token['access_token']}", "email": email, "id": str(res.json()["id"])}


def _by_recipient(sender: InMemoryEmailSender) -> dict[str, EmailMessage]:
    return {m.to: m for m in sender.sent}


def test_one_digest_per_user_per_day_with_overdue_and_upcoming() -> None:
    with TestClient(app) as client:
        company = Company(client, "a", "CMP-A")
        supervisor = company.user("sup", "SUPERVISOR")
        sender = InMemoryEmailSender()
        summary = _run(sender)
        mails = _by_recipient(sender)
        assert set(mails) == {company.owner_email, supervisor["email"]}
        body = mails[company.owner_email].text
        assert "CMP-A" in body
        assert (TODAY - timedelta(days=3)).isoformat() in body
        assert (TODAY + timedelta(days=2)).isoformat() in body
        # Beyond the 7-day window: not in the digest.
        assert (TODAY + timedelta(days=30)).isoformat() not in body
        assert summary.sent == 2

        # Same day again: nothing new.
        again = InMemoryEmailSender()
        assert _run(again).sent == 0 and again.sent == []
        # The next day it is sent again.
        tomorrow = InMemoryEmailSender()
        assert _run(tomorrow, TODAY + timedelta(days=1)).sent == 2


def test_each_company_only_sees_its_own_maintenances() -> None:
    with TestClient(app) as client:
        a = Company(client, "b", "ONLY-A")
        b = Company(client, "c", "ONLY-B")
        sender = InMemoryEmailSender()
        _run(sender)
        mails = _by_recipient(sender)
        assert "ONLY-A" in mails[a.owner_email].text and "ONLY-B" not in mails[a.owner_email].text
        assert "ONLY-B" in mails[b.owner_email].text and "ONLY-A" not in mails[b.owner_email].text


def test_opted_out_inactive_and_roles_without_maintenance_get_nothing() -> None:
    with TestClient(app) as client:
        company = Company(client, "d", "CMP-D")
        opted_out = company.user("quiet", "SUPERVISOR")
        res = client.patch("/api/v1/auth/me/preferences", headers={"Authorization": opted_out["Authorization"]},
                           json={"email_alerts": False})
        assert res.status_code == 200, res.text
        gone = company.user("gone", "SUPERVISOR")
        assert client.patch(f"/api/v1/users/{gone['id']}/deactivate", headers=company.owner).status_code == 200
        role = client.post("/api/v1/roles", headers=company.owner, json={"name": "Nada", "code": "NADA"}).json()
        company.roles["NADA"] = role["id"]
        nothing = company.user("nothing", "NADA")
        sender = InMemoryEmailSender()
        _run(sender)
        recipients = set(_by_recipient(sender))
        assert company.owner_email in recipients
        assert not recipients & {opted_out["email"], gone["email"], nothing["email"]}


def test_no_alerts_means_no_email() -> None:
    with TestClient(app) as client:
        Company(client, "e", "CMP-E", schedule=False)
        sender = InMemoryEmailSender()
        assert _run(sender).sent == 0 and sender.sent == []


def test_the_digest_follows_the_user_language() -> None:
    with TestClient(app) as client:
        company = Company(client, "f", "CMP-F")
        english = company.user("eng", "SUPERVISOR")
        res = client.patch("/api/v1/auth/me/preferences", headers={"Authorization": english["Authorization"]},
                           json={"language": "en"})
        assert res.status_code == 200 and res.json()["language"] == "en"
        sender = InMemoryEmailSender()
        _run(sender)
        mails = _by_recipient(sender)
        assert "Overdue" in mails[english["email"]].text and "overdue" in mails[english["email"]].subject.lower()
        assert "Vencido" in mails[company.owner_email].text and "vencido" in mails[company.owner_email].subject.lower()


def test_a_failed_send_is_retried_on_the_next_run() -> None:
    class Failing(InMemoryEmailSender):
        async def send(self, message: EmailMessage) -> None:
            raise EmailSendError("smtp down")

    with TestClient(app) as client:
        company = Company(client, "g", "CMP-G")
        summary = _run(Failing())
        assert summary.sent == 0 and summary.failed == 1
        sender = InMemoryEmailSender()
        assert _run(sender).sent == 1
        assert [m.to for m in sender.sent] == [company.owner_email]


def test_the_daily_limit_is_respected() -> None:
    with TestClient(app) as client:
        company = Company(client, "h", "CMP-H")
        company.user("s1", "SUPERVISOR")
        company.user("s2", "WORKSHOP_MANAGER")
        sender = InMemoryEmailSender()
        summary = _run(sender, daily_limit=2)
        assert summary.sent == 2 and summary.skipped_by_limit == 1
        # The rest goes out on the next run of the same day once the limit allows it.
        more = InMemoryEmailSender()
        assert _run(more, daily_limit=10).sent == 1


# --- Preferences endpoint ---------------------------------------------------------


def test_preferences_are_returned_by_me() -> None:
    with TestClient(app) as client:
        company = Company(client, "i", "CMP-I", schedule=False)
        me = client.get("/api/v1/auth/me", headers=company.owner).json()
        assert me["email_alerts"] is True and me["language"] == "es"
        res = client.patch("/api/v1/auth/me/preferences", headers=company.owner,
                           json={"email_alerts": False, "language": "en"})
        assert res.status_code == 200
        me = client.get("/api/v1/auth/me", headers=company.owner).json()
        assert me["email_alerts"] is False and me["language"] == "en"


def test_preferences_require_a_token() -> None:
    with TestClient(app) as client:
        assert client.patch("/api/v1/auth/me/preferences", json={"email_alerts": False}).status_code == 401


@pytest.mark.parametrize(
    "payload",
    [{"language": "fr"}, {"email_alerts": None}, {"email_alerts": "maybe"}, {"is_owner": True}],
)
def test_preferences_reject_invalid_values(payload: dict[str, Any]) -> None:
    with TestClient(app) as client:
        company = Company(client, "j", "CMP-J", schedule=False)
        assert client.patch("/api/v1/auth/me/preferences", headers=company.owner, json=payload).status_code == 422


# --- SMTP sender -------------------------------------------------------------------


class FakeSMTP:
    instances: ClassVar[list["FakeSMTP"]] = []

    def __init__(self, host: str, port: int, timeout: float) -> None:
        self.host, self.port, self.timeout = host, port, timeout
        self.calls: list[str] = []
        self.messages: list[Any] = []
        FakeSMTP.instances.append(self)

    def __enter__(self) -> Self:
        return self

    def __exit__(self, *exc: object) -> None:
        self.calls.append("quit")

    def starttls(self, context: Any = None) -> None:
        assert context is not None
        self.calls.append("starttls")

    def login(self, user: str, password: str) -> None:
        self.calls.append(f"login:{user}")

    def send_message(self, message: Any) -> None:
        self.messages.append(message)


def _settings(**overrides: Any) -> Settings:
    base: dict[str, Any] = {"smtp_host": "smtp.gmail.com", "smtp_port": 587, "smtp_user": "alerts@example.com",
                            "smtp_password": "app-password", "smtp_from": "SmartMaintenance <alerts@example.com>",
                            "smtp_use_tls": True}
    base.update(overrides)
    return Settings(**base)


def test_smtp_sender_uses_starttls_and_login(monkeypatch: pytest.MonkeyPatch) -> None:
    FakeSMTP.instances.clear()
    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    sender = SmtpEmailSender(_settings())
    asyncio.run(sender.send(EmailMessage(to="ana@example.com", subject="Hola", text="Cuerpo")))
    smtp = FakeSMTP.instances[0]
    assert (smtp.host, smtp.port) == ("smtp.gmail.com", 587)
    assert smtp.calls[:2] == ["starttls", "login:alerts@example.com"]
    sent = smtp.messages[0]
    assert sent["To"] == "ana@example.com" and sent["Subject"] == "Hola"
    assert sent["From"] == "SmartMaintenance <alerts@example.com>"


def test_smtp_errors_become_email_send_error(monkeypatch: pytest.MonkeyPatch) -> None:
    class Broken(FakeSMTP):
        def send_message(self, message: Any) -> None:
            raise smtplib.SMTPServerDisconnected("bye")

    monkeypatch.setattr(smtplib, "SMTP", Broken)
    with pytest.raises(EmailSendError):
        asyncio.run(SmtpEmailSender(_settings()).send(EmailMessage(to="a@example.com", subject="s", text="t")))


def test_header_injection_is_refused() -> None:
    with pytest.raises(ValueError):
        EmailMessage(to="a@example.com\nBcc: x@evil.com", subject="s", text="t")
    with pytest.raises(ValueError):
        EmailMessage(to="a@example.com", subject="s\r\nBcc: x@evil.com", text="t")


# --- Scheduling ----------------------------------------------------------------------


def test_seconds_until_the_next_run() -> None:
    from app.jobs.daily_alerts import seconds_until

    morning = datetime(2026, 12, 8, 5, 30, tzinfo=UTC)
    assert seconds_until(6, morning) == 30 * 60
    assert seconds_until(5, morning) == 23 * 3600 + 30 * 60
    assert seconds_until(5, datetime(2026, 12, 8, 5, 0, tzinfo=UTC)) == 24 * 3600


def test_the_job_entry_point_sends_with_the_given_sender() -> None:
    from app.jobs.daily_alerts import run_once

    with TestClient(app) as client:
        company = Company(client, "k", "CMP-K")
        sender = InMemoryEmailSender()
        summary = asyncio.run(run_once(sender))
        assert summary.sent == 1 and sender.sent[0].to == company.owner_email


def test_no_scheduler_without_an_hour() -> None:
    from app.jobs.daily_alerts import start_scheduler

    assert start_scheduler(Settings(alert_email_hour_utc=None)) is None


def test_an_empty_hour_in_the_environment_means_no_scheduler(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ALERT_EMAIL_HOUR_UTC", "")
    assert Settings().alert_email_hour_utc is None
    monkeypatch.setenv("ALERT_EMAIL_HOUR_UTC", "6")
    assert Settings().alert_email_hour_utc == 6


@pytest.mark.parametrize(("started", "runs_at_start"), [(2, False), (6, True), (9, True)])
def test_a_restart_before_the_hour_does_not_send_early(
    monkeypatch: pytest.MonkeyPatch, started: int, runs_at_start: bool
) -> None:
    """Review: the digest went out at whatever hour the app started, not at ALERT_EMAIL_HOUR_UTC."""
    import app.jobs.daily_alerts as job

    runs: list[str] = []
    naps: list[float] = []

    async def fake_run_once() -> None:
        runs.append("run")

    async def stop_after_first_nap(seconds: float) -> None:
        naps.append(seconds)
        raise asyncio.CancelledError

    monkeypatch.setattr(job, "run_once", fake_run_once)
    monkeypatch.setattr(job.asyncio, "sleep", stop_after_first_nap)
    clock = datetime(2026, 12, 9, started, 0, tzinfo=UTC)
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(job._loop(6, clock=lambda: clock))
    assert runs == (["run"] if runs_at_start else [])
    assert naps == [job.seconds_until(6, clock)]
