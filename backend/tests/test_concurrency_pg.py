"""C-38: race conditions on a real PostgreSQL (row locks that SQLite cannot exercise).

Runs only when TEST_POSTGRES_URL points to a disposable database (its "smartmaintenance"
schema is dropped and recreated, then migrated to head), e.g.:
    TEST_POSTGRES_URL=postgresql+asyncpg://user:pass@127.0.0.1:55991/smtest
Each test starts two simultaneous requests with asyncio.gather and checks that exactly one wins.
"""

import asyncio
import base64
import io
import os
import uuid
from collections.abc import AsyncIterator, Iterator
from datetime import UTC, datetime

import httpx
import pytest
from alembic import command
from PIL import Image
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

pytestmark = [
    pytest.mark.postgres,
    pytest.mark.skipif(not os.environ.get("TEST_POSTGRES_URL"), reason="TEST_POSTGRES_URL not set"),
]

API = "/api/v1"
PASSWORD = "Password123*"
ROLES = ("FIELD_TECHNICIAN", "SUPERVISOR", "WORKSHOP_MANAGER", "OPERATOR")


def _image(fmt: str = "JPEG", size: tuple[int, int] = (320, 240), shade: int = 0) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", size, (200, (120 + shade) % 256, 40)).save(out, fmt)
    return out.getvalue()


SIGNATURE_PNG = _image("PNG", (300, 120))
SELFIE_JPEG = _image("JPEG", (320, 240), 7)
SUBMIT = {"signature": "data:image/png;base64," + base64.b64encode(SIGNATURE_PNG).decode()}


@pytest.fixture(scope="module")
def migrated_schema() -> Iterator[None]:
    from test_migrations import _alembic_config, _reset_schema, _with_connection

    _with_connection(_reset_schema)
    command.upgrade(_alembic_config(), "head")
    yield


@pytest.fixture
async def client(migrated_schema: None, monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[httpx.AsyncClient]:
    import app.main as main_module
    from app.core.dependencies import get_session
    from app.core.rate_limit import reset_rate_limits

    engine = create_async_engine(os.environ["TEST_POSTGRES_URL"], pool_size=10, max_overflow=10)
    factory = async_sessionmaker(engine, expire_on_commit=False)

    async def session_override() -> AsyncIterator:  # type: ignore[type-arg]
        async with factory() as session:
            yield session

    monkeypatch.setattr(main_module, "engine", engine)
    monkeypatch.setattr(main_module, "SessionLocal", factory)
    main_module.app.dependency_overrides[get_session] = session_override
    reset_rate_limits()
    try:
        async with main_module.app.router.lifespan_context(main_module.app):
            transport = httpx.ASGITransport(app=main_module.app)
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as http:
                yield http
    finally:
        main_module.app.dependency_overrides.pop(get_session, None)
        reset_rate_limits()
        await engine.dispose()


class Tenant:
    """A fresh company with one user per role; helpers to build orders and call the API."""

    def __init__(self, http: httpx.AsyncClient) -> None:
        self.http = http
        self.tag = uuid.uuid4().hex[:10]
        self.owner: dict[str, str] = {}
        self.ids: dict[str, int] = {}
        self.h: dict[str, dict[str, str]] = {}
        self._n = 0

    @classmethod
    async def create(cls, http: httpx.AsyncClient) -> "Tenant":
        t = cls(http)
        res = await http.post(f"{API}/auth/register", json={
            "company": {"name": f"Race {t.tag}", "nit": f"NIT-{t.tag}"}, "first_name": "Olga",
            "email": f"owner-{t.tag}@race.co", "password": PASSWORD})
        assert res.status_code == 201, res.text
        t.owner = {"Authorization": f"Bearer {res.json()['access_token']}"}
        roles = {r["code"]: r["id"] for r in (await http.get(f"{API}/roles", headers=t.owner)).json()}
        for code in ROLES:
            email = f"{code.lower()}-{t.tag}@race.co"
            created = await http.post(f"{API}/users", headers=t.owner, json={
                "first_name": "U", "email": email, "password": PASSWORD, "role_id": roles[code]})
            assert created.status_code == 201, created.text
            t.ids[code] = created.json()["id"]
            login = await http.post(f"{API}/auth/login", json={"email": email, "password": PASSWORD})
            assert login.status_code == 200, login.text
            t.h[code] = {"Authorization": f"Bearer {login.json()['access_token']}"}
        return t

    async def equipment(self) -> int:
        self._n += 1
        res = await self.http.post(f"{API}/equipment", headers=self.owner,
                                   json={"code": f"EQ-{self.tag}-{self._n}", "name": "Pump"})
        assert res.status_code == 201, res.text
        return int(res.json()["id"])

    async def start_order(self, extra: dict | None = None) -> int:  # type: ignore[type-arg]
        body = {"equipment_id": await self.equipment(), "technician_id": self.ids["FIELD_TECHNICIAN"], **(extra or {})}
        res = await self.http.post(f"{API}/work-orders", headers=self.owner, json=body)
        assert res.status_code == 201, res.text
        order_id = int(res.json()["id"])
        patched = await self.http.patch(f"{API}/work-orders/{order_id}", headers=self.h["FIELD_TECHNICIAN"],
                                        json={"status": "IN_PROGRESS"})
        assert patched.status_code == 200, patched.text
        return order_id

    def upload(self, order_id: int, stage: str, count: int = 1):  # type: ignore[no-untyped-def]
        files = [("files", (f"p{i}.jpg", _image(shade=i * 11), "image/jpeg")) for i in range(count)]
        return self.http.post(f"{API}/work-orders/{order_id}/evidences", headers=self.h["FIELD_TECHNICIAN"],
                              data={"stage": stage}, files=files)

    async def order_in_review(self) -> int:
        order_id = await self.start_order()
        await self.submit(order_id)
        return order_id

    async def submit(self, order_id: int) -> None:
        for stage in ("BEFORE", "AFTER"):
            up = await self.upload(order_id, stage)
            assert up.status_code == 201, up.text
        submitted = await self.http.post(f"{API}/work-orders/{order_id}/submit", headers=self.h["FIELD_TECHNICIAN"], json=SUBMIT)
        assert submitted.status_code == 200, submitted.text

    def approve(self, order_id: int, role: str = "SUPERVISOR"):  # type: ignore[no-untyped-def]
        return self.http.post(
            f"{API}/work-orders/{order_id}/approve", headers=self.h[role], data={"consent": "true"},
            files=[("signature", ("signature.png", SIGNATURE_PNG, "image/png")),
                   ("selfie", ("selfie.jpg", SELFIE_JPEG, "image/jpeg"))])

    def reject(self, order_id: int, role: str = "WORKSHOP_MANAGER"):  # type: ignore[no-untyped-def]
        return self.http.post(f"{API}/work-orders/{order_id}/reject", headers=self.h[role],
                              json={"reason": "The weld is not finished, repeat it."})

    async def status(self, order_id: int) -> str:
        res = await self.http.get(f"{API}/work-orders/{order_id}", headers=self.owner)
        return str(res.json()["status"])


async def test_two_simultaneous_approvals_one_wins_the_other_gets_409(client: httpx.AsyncClient) -> None:
    t = await Tenant.create(client)
    order_id = await t.order_in_review()
    first, second = await asyncio.gather(t.approve(order_id), t.approve(order_id, "WORKSHOP_MANAGER"))
    assert sorted([first.status_code, second.status_code]) == [200, 409], (first.text, second.text)
    assert await t.status(order_id) == "COMPLETED"


async def test_approve_and_reject_at_the_same_time_leave_a_status_that_matches_the_winner(
    client: httpx.AsyncClient,
) -> None:
    t = await Tenant.create(client)
    order_id = await t.order_in_review()
    approved, rejected = await asyncio.gather(t.approve(order_id), t.reject(order_id))
    assert sorted([approved.status_code, rejected.status_code]) == [200, 409], (approved.text, rejected.text)
    expected = "COMPLETED" if approved.status_code == 200 else "IN_PROGRESS"
    assert await t.status(order_id) == expected


async def test_two_simultaneous_uploads_of_six_photos_never_store_twelve(client: httpx.AsyncClient) -> None:
    t = await Tenant.create(client)
    order_id = await t.start_order()
    first, second = await asyncio.gather(t.upload(order_id, "BEFORE", 6), t.upload(order_id, "BEFORE", 6))
    assert sorted([first.status_code, second.status_code]) == [201, 422], (first.text, second.text)
    listed = await client.get(f"{API}/work-orders/{order_id}/evidences", headers=t.h["FIELD_TECHNICIAN"])
    assert listed.status_code == 200, listed.text
    assert len([e for e in listed.json() if e["stage"] == "BEFORE"]) == 6


async def test_two_simultaneous_conversions_create_one_order(client: httpx.AsyncClient) -> None:
    t = await Tenant.create(client)
    equipment_id = await t.equipment()
    incident = await client.post(f"{API}/incidents", headers=t.h["OPERATOR"], json={
        "equipment_id": equipment_id, "urgency": "HIGH", "description": "Hydraulic leak"})
    assert incident.status_code == 201, incident.text
    url = f"{API}/incidents/{incident.json()['id']}/convert"
    first, second = await asyncio.gather(
        client.post(url, headers=t.owner), client.post(url, headers=t.h["WORKSHOP_MANAGER"]))
    assert sorted([first.status_code, second.status_code]) == [201, 409], (first.text, second.text)
    orders = (await client.get(f"{API}/work-orders", headers=t.owner, params={"page[size]": 100})).json()["data"]
    assert len([o for o in orders if o["equipment_id"] == equipment_id]) == 1


async def test_two_simultaneous_approvals_of_a_preventive_order_schedule_one_next_occurrence(
    client: httpx.AsyncClient,
) -> None:
    t = await Tenant.create(client)
    equipment_id = await t.equipment()
    mtype = await client.post(f"{API}/maintenance/types", headers=t.owner,
                              json={"code": f"PREV-{t.tag}", "name": "Preventivo"})
    assert mtype.status_code == 201, mtype.text
    plan = await client.post(f"{API}/maintenance/plans", headers=t.owner, json={
        "equipment_id": equipment_id, "maintenance_type_id": mtype.json()["id"], "frequency_days": 30})
    assert plan.status_code == 201, plan.text
    plan_id = plan.json()["id"]
    entry = await client.post(f"{API}/maintenance/calendar", headers=t.owner, json={
        "plan_id": plan_id, "scheduled_date": datetime.now(UTC).date().isoformat()})
    assert entry.status_code == 201, entry.text
    created = await client.post(f"{API}/work-orders", headers=t.owner, json={
        "equipment_id": equipment_id, "maintenance_type_id": mtype.json()["id"],
        "technician_id": t.ids["FIELD_TECHNICIAN"], "calendar_id": entry.json()["id"]})
    assert created.status_code == 201, created.text
    order_id = int(created.json()["id"])
    started = await client.patch(f"{API}/work-orders/{order_id}", headers=t.h["FIELD_TECHNICIAN"],
                                 json={"status": "IN_PROGRESS"})
    assert started.status_code == 200, started.text
    await t.submit(order_id)

    first, second = await asyncio.gather(t.approve(order_id), t.approve(order_id, "WORKSHOP_MANAGER"))
    assert sorted([first.status_code, second.status_code]) == [200, 409], (first.text, second.text)
    calendar = (await client.get(f"{API}/maintenance/calendar", headers=t.owner)).json()
    entries = [e for e in calendar if e["plan_id"] == plan_id]
    assert sorted(e["status"] for e in entries) == ["COMPLETED", "PENDING"]
