"""C-28: approving a preventive work order completes its calendar occurrence and schedules
the next one at closing date + the plan's frequency, once."""

from datetime import UTC, date, datetime, timedelta

from fastapi.testclient import TestClient
from test_work_order_review import (  # the closure-review fixtures (C-27)
    SIGNATURE_PNG,
    SUBMIT,
    Tenant,
    _image,
    clean_database,  # noqa: F401  (autouse: fresh schema per test)
)

from app.main import app

API = "/api/v1"


def _today() -> date:
    return datetime.now(UTC).date()


class Preventive:
    """A tenant with an equipment, a maintenance plan and one calendar occurrence."""

    def __init__(self, t: Tenant, *, frequency: int = 30, scheduled: date | None = None) -> None:
        self.t = t
        c = t.client
        n = len(t.ids)
        t.ids[f"preventive-{n}"] = 0
        self.equipment = c.post(f"{API}/equipment", headers=t.owner,
                                json={"code": f"PV-{t.tag}-{n}", "name": "Compressor"}).json()["id"]
        mtype = c.post(f"{API}/maintenance/types", headers=t.owner,
                       json={"code": f"PREV-{t.tag}-{n}", "name": "Preventivo"})
        assert mtype.status_code == 201, mtype.text
        self.type_id = mtype.json()["id"]
        plan = c.post(f"{API}/maintenance/plans", headers=t.owner,
                      json={"equipment_id": self.equipment, "maintenance_type_id": self.type_id,
                            "frequency_days": frequency})
        assert plan.status_code == 201, plan.text
        self.plan = plan.json()["id"]
        entry = c.post(f"{API}/maintenance/calendar", headers=t.owner,
                       json={"plan_id": self.plan, "scheduled_date": (scheduled or _today()).isoformat()})
        assert entry.status_code == 201, entry.text
        self.entry = entry.json()["id"]

    def order(self, *, calendar_id: int | None = None, submit: bool = True) -> int:
        c, t = self.t.client, self.t
        res = c.post(f"{API}/work-orders", headers=t.owner,
                     json={"equipment_id": self.equipment, "maintenance_type_id": self.type_id,
                           "technician_id": t.ids["FIELD_TECHNICIAN"],
                           "calendar_id": self.entry if calendar_id is None else calendar_id})
        assert res.status_code == 201, res.text
        order_id = int(res.json()["id"])
        tech = t.h["FIELD_TECHNICIAN"]
        assert c.patch(f"{API}/work-orders/{order_id}", headers=tech, json={"status": "IN_PROGRESS"}).status_code == 200
        for stage in ("BEFORE", "AFTER"):
            up = c.post(f"{API}/work-orders/{order_id}/evidences", headers=tech, data={"stage": stage},
                        files=[("files", ("p.jpg", _image(), "image/jpeg"))])
            assert up.status_code == 201, up.text
        if submit:
            assert c.post(f"{API}/work-orders/{order_id}/submit", headers=tech, json=SUBMIT).status_code == 200
        return order_id

    def calendar(self) -> list[dict]:  # type: ignore[type-arg]
        entries = self.t.client.get(f"{API}/maintenance/calendar", headers=self.t.owner).json()
        return sorted((e for e in entries if e["plan_id"] == self.plan), key=lambda e: e["scheduled_date"])


def test_approval_completes_the_occurrence_and_schedules_the_next_from_the_closing_date() -> None:
    with TestClient(app) as client:
        p = Preventive(Tenant(client), frequency=30, scheduled=_today() - timedelta(days=5))
        order_id = p.order()
        assert client.get(f"{API}/work-orders/{order_id}", headers=p.t.owner).json()["calendar_id"] == p.entry

        res = p.t.approve(order_id, "SUPERVISOR")
        assert res.status_code == 200, res.text
        expected = (_today() + timedelta(days=30)).isoformat()
        assert res.json()["next_maintenance"]["scheduled_date"] == expected
        assert res.json()["next_maintenance"]["plan_id"] == p.plan

        entries = p.calendar()
        assert [(e["scheduled_date"], e["status"]) for e in entries] == [
            ((_today() - timedelta(days=5)).isoformat(), "COMPLETED"),
            (expected, "PENDING"),
        ]


def test_the_exceptional_closure_also_schedules_the_next_occurrence() -> None:
    with TestClient(app) as client:
        p = Preventive(Tenant(client), frequency=7)
        order_id = p.order()
        res = client.post(f"{API}/work-orders/{order_id}/approve-exception", headers=p.t.h["ADMIN"],
                          data={"justification": "La tablet del supervisor no tiene cámara frontal"},
                          files=[("signature", ("s.png", SIGNATURE_PNG, "image/png"))])
        assert res.status_code == 200, res.text
        assert res.json()["next_maintenance"]["scheduled_date"] == (_today() + timedelta(days=7)).isoformat()
        assert len(p.calendar()) == 2


def test_an_inactive_plan_gets_no_next_occurrence() -> None:
    with TestClient(app) as client:
        p = Preventive(Tenant(client))
        order_id = p.order()
        patched = client.patch(f"{API}/maintenance/plans/{p.plan}", headers=p.t.owner, json={"active": False})
        assert patched.status_code == 200, patched.text

        res = p.t.approve(order_id, "SUPERVISOR")
        assert res.status_code == 200, res.text
        assert res.json()["next_maintenance"] is None
        assert [e["status"] for e in p.calendar()] == ["COMPLETED"]


def test_a_corrective_order_schedules_nothing() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        p = Preventive(t)
        order_id = t.order()  # no calendar occurrence
        res = t.approve(order_id, "SUPERVISOR")
        assert res.status_code == 200, res.text
        assert res.json()["next_maintenance"] is None
        assert res.json()["calendar_id"] is None
        assert [e["status"] for e in p.calendar()] == ["PENDING"]


def test_approving_twice_or_an_existing_next_date_never_duplicates_it() -> None:
    with TestClient(app) as client:
        p = Preventive(Tenant(client), frequency=10)
        # The workshop lead already put the next date in the calendar by hand.
        manual = client.post(f"{API}/maintenance/calendar", headers=p.t.owner,
                             json={"plan_id": p.plan, "scheduled_date": (_today() + timedelta(days=10)).isoformat()})
        assert manual.status_code == 201
        order_id = p.order()
        first = p.t.approve(order_id, "SUPERVISOR")
        assert first.status_code == 200, first.text
        assert first.json()["next_maintenance"]["id"] == manual.json()["id"]
        assert p.t.approve(order_id, "WORKSHOP_MANAGER").status_code == 409
        assert len(p.calendar()) == 2


def test_the_same_occurrence_and_date_cannot_be_scheduled_twice() -> None:
    with TestClient(app) as client:
        p = Preventive(Tenant(client), scheduled=_today())
        again = client.post(f"{API}/maintenance/calendar", headers=p.t.owner,
                            json={"plan_id": p.plan, "scheduled_date": _today().isoformat()})
        assert again.status_code == 409


def test_an_occurrence_feeds_one_open_order_at_a_time() -> None:
    with TestClient(app) as client:
        p = Preventive(Tenant(client))
        first = p.order(submit=False)
        body = {"equipment_id": p.equipment, "calendar_id": p.entry}
        assert client.post(f"{API}/work-orders", headers=p.t.owner, json=body).status_code == 409
        # Once the first one is cancelled the occurrence can be worked again.
        cancel = client.patch(f"{API}/work-orders/{first}", headers=p.t.owner, json={"status": "CANCELLED"})
        assert cancel.status_code == 200, cancel.text
        assert client.post(f"{API}/work-orders", headers=p.t.owner, json=body).status_code == 201


def test_the_occurrence_must_belong_to_the_tenant_the_equipment_and_be_pending() -> None:
    with TestClient(app) as client:
        a = Preventive(Tenant(client, "a"))
        b = Preventive(Tenant(client, "b"))
        owner = a.t.owner
        # Another company's occurrence, or one that does not exist: 404.
        foreign = {"equipment_id": a.equipment, "calendar_id": b.entry}
        assert client.post(f"{API}/work-orders", headers=owner, json=foreign).status_code == 404
        missing = {"equipment_id": a.equipment, "calendar_id": 999_999}
        assert client.post(f"{API}/work-orders", headers=owner, json=missing).status_code == 404
        # An occurrence of a plan for another equipment: 400.
        other_eq = client.post(f"{API}/equipment", headers=owner, json={"code": "OTHER-EQ", "name": "Fan"}).json()
        wrong = {"equipment_id": other_eq["id"], "calendar_id": a.entry}
        assert client.post(f"{API}/work-orders", headers=owner, json=wrong).status_code == 400
        # A skipped occurrence: 409 (COMPLETED only comes from an approval, C-44).
        done = client.patch(f"{API}/maintenance/calendar/{a.entry}", headers=owner,
                            json={"status": "SKIPPED", "reason": "El equipo se retira de la planta"})
        assert done.status_code == 200
        ok = {"equipment_id": a.equipment, "calendar_id": a.entry}
        assert client.post(f"{API}/work-orders", headers=owner, json=ok).status_code == 409
        # Validation.
        bad = {"equipment_id": a.equipment, "calendar_id": "x"}
        assert client.post(f"{API}/work-orders", headers=owner, json=bad).status_code == 422


def test_a_next_date_taken_concurrently_is_reused_not_a_false_409(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    """Review: two approvals of the same plan on the same day; the second insert hit the
    (plan, date) unique key and the reviewer got 'not awaiting review'."""
    from app.repositories.maintenance import MaintenanceCalendarRepository

    with TestClient(app) as client:
        p = Preventive(Tenant(client), frequency=10)
        taken = client.post(f"{API}/maintenance/calendar", headers=p.t.owner,
                            json={"plan_id": p.plan, "scheduled_date": (_today() + timedelta(days=10)).isoformat()})
        assert taken.status_code == 201
        order_id = p.order()
        real_find = MaintenanceCalendarRepository.find
        calls = {"n": 0}

        async def racing_find(self, plan_id, scheduled_date):  # type: ignore[no-untyped-def]
            calls["n"] += 1
            if calls["n"] == 1:
                return None  # the other transaction had not committed yet
            return await real_find(self, plan_id, scheduled_date)

        monkeypatch.setattr(MaintenanceCalendarRepository, "find", racing_find)
        res = p.t.approve(order_id, "SUPERVISOR")
        assert res.status_code == 200, res.text
        assert res.json()["next_maintenance"]["id"] == taken.json()["id"]
        assert p.t.status(order_id) == "COMPLETED"
        assert len(p.calendar()) == 2
