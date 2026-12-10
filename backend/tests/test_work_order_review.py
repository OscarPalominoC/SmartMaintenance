"""C-27: the technician requests closure; a SUPERVISOR or WORKSHOP_MANAGER approves with
signature and selfie, or rejects with a reason. No other path reaches COMPLETED."""

import asyncio
import base64
import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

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


def _image(fmt: str = "JPEG", size: tuple[int, int] = (320, 240), *, gps: bool = False) -> bytes:
    image = Image.new("RGB", size, (200, 120, 40))
    out = io.BytesIO()
    if gps:
        exif = Image.Exif()
        exif[0x8825] = {1: "N", 2: (4.0, 36.0, 0.0)}
        image.save(out, fmt, exif=exif)
    else:
        image.save(out, fmt)
    return out.getvalue()


SIGNATURE_PNG = _image("PNG", (300, 120))


def _signature_uri() -> str:
    """A non-blank signature-pad PNG as the data URI POST /signatures takes (C-31)."""
    return "data:image/png;base64," + base64.b64encode(SIGNATURE_PNG).decode()


# POST /submit carries the executor's signature that the work is done.
SUBMIT = {"signature": _signature_uri()}


class Tenant:
    """A company with every role and an order IN_REVIEW with start and end photos."""

    def __init__(self, client: TestClient, tag: str = "a") -> None:
        self.client = client
        res = client.post(
            "/api/v1/auth/register",
            json={"company": {"name": f"Review {tag}", "nit": f"NIT-RV-{tag}"}, "first_name": "Olga",
                  "email": f"owner-{tag}@review.co", "password": PASSWORD},
        )
        assert res.status_code == 201, res.text
        self.owner = {"Authorization": f"Bearer {res.json()['access_token']}"}
        self.roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=self.owner).json()}
        self.ids: dict[str, int] = {}
        self.h: dict[str, dict[str, str]] = {}
        for code in ("FIELD_TECHNICIAN", "SUPERVISOR", "WORKSHOP_MANAGER", "ADMIN", "OPERATOR", "EXTERNAL_CLIENT"):
            self.ids[code], self.h[code] = self.user(f"{code.lower()}-{tag}@review.co", code)
        self.tag = tag

    def user(self, email: str, role: str) -> tuple[int, dict[str, str]]:
        created = self.client.post("/api/v1/users", headers=self.owner,
                                   json={"first_name": "U", "email": email, "password": PASSWORD,
                                         "role_id": self.roles[role]})
        assert created.status_code == 201, created.text
        token = self.client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD}).json()
        return created.json()["id"], {"Authorization": f"Bearer {token['access_token']}"}

    def order(self, technician: str = "FIELD_TECHNICIAN", *, submit: bool = True) -> int:
        c = self.client
        code = f"EQ-{self.tag}-{len(self.ids)}-{technician}"
        self.ids[code] = 0
        eq = c.post("/api/v1/equipment", headers=self.owner, json={"code": code, "name": "Pump"}).json()
        order = c.post("/api/v1/work-orders", headers=self.owner,
                       json={"equipment_id": eq["id"], "technician_id": self.ids[technician]}).json()
        tech = self.h[technician]
        assert c.patch(f"/api/v1/work-orders/{order['id']}", headers=tech, json={"status": "IN_PROGRESS"}).status_code == 200
        for stage in ("BEFORE", "AFTER"):
            up = c.post(f"/api/v1/work-orders/{order['id']}/evidences", headers=tech, data={"stage": stage},
                        files=[("files", ("p.jpg", _image(), "image/jpeg"))])
            assert up.status_code == 201, up.text
        if submit:
            res = c.post(f"/api/v1/work-orders/{order['id']}/submit", headers=tech, json=SUBMIT)
            assert res.status_code == 200, res.text
        return int(order["id"])

    def approve(self, order_id: int, role: str, *, signature: bytes | None = SIGNATURE_PNG,
                selfie: bytes | None = None, notes: str | None = None,
                consent: str | None = "true"):  # type: ignore[no-untyped-def]
        files = []
        if signature is not None:
            files.append(("signature", ("signature.png", signature, "image/png")))
        if selfie is not False:
            files.append(("selfie", ("selfie.jpg", selfie if selfie is not None else _image(gps=True), "image/jpeg")))
        data = {"notes": notes} if notes else {}
        if consent is not None:
            data["consent"] = consent
        return self.client.post(f"/api/v1/work-orders/{order_id}/approve", headers=self.h[role] if role != "OWNER" else self.owner,
                                data=data, files=files)

    def status(self, order_id: int) -> str:
        return str(self.client.get(f"/api/v1/work-orders/{order_id}", headers=self.owner).json()["status"])


def _notifications(client: TestClient, headers: dict[str, str]) -> list[dict]:  # type: ignore[type-arg]
    return list(client.get("/api/v1/notifications", headers=headers).json())


def test_submit_by_the_assigned_technician_notifies_the_reviewers() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order(submit=False)
        _, other = t.user("other@review.co", "FIELD_TECHNICIAN")
        assert client.post(f"/api/v1/work-orders/{order_id}/submit", headers=other, json=SUBMIT).status_code == 403
        assert client.post(f"/api/v1/work-orders/{order_id}/submit", headers=t.h["SUPERVISOR"], json=SUBMIT).status_code == 403
        res = client.post(f"/api/v1/work-orders/{order_id}/submit", headers=t.h["FIELD_TECHNICIAN"], json=SUBMIT)
        assert res.status_code == 200, res.text
        assert res.json()["status"] == "IN_REVIEW"
        for reviewer in ("SUPERVISOR", "WORKSHOP_MANAGER"):
            assert any(str(order_id) in n["message"] for n in _notifications(client, t.h[reviewer]))
        again = client.post(f"/api/v1/work-orders/{order_id}/submit", headers=t.h["FIELD_TECHNICIAN"], json=SUBMIT)
        assert again.status_code == 409


def test_submit_needs_photos_and_an_order_in_progress() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        eq = client.post("/api/v1/equipment", headers=t.owner, json={"code": "EQ-NP", "name": "Fan"}).json()
        order = client.post("/api/v1/work-orders", headers=t.owner,
                            json={"equipment_id": eq["id"], "technician_id": t.ids["FIELD_TECHNICIAN"]}).json()
        tech = t.h["FIELD_TECHNICIAN"]
        assert client.post(f"/api/v1/work-orders/{order['id']}/submit", headers=tech, json=SUBMIT).status_code == 409  # ASSIGNED
        client.patch(f"/api/v1/work-orders/{order['id']}", headers=tech, json={"status": "IN_PROGRESS"})
        assert client.post(f"/api/v1/work-orders/{order['id']}/submit", headers=tech, json=SUBMIT).status_code == 409  # no photos


@pytest.mark.parametrize("reviewer", ["SUPERVISOR", "WORKSHOP_MANAGER"])
def test_approval_completes_with_signature_selfie_review_and_audit(reviewer: str) -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order()
        res = t.approve(order_id, reviewer, notes="Todo conforme")
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["status"] == "COMPLETED"
        assert body["closed_by"] == t.ids[reviewer]
        assert body["completion_date"]
        signatures = client.get(f"/api/v1/work-orders/{order_id}/signatures", headers=t.owner).json()
        supervisor = [s for s in signatures if s["type"] == "SUPERVISOR"]
        assert len(supervisor) == 1 and supervisor[0]["has_selfie"] is True
        assert supervisor[0]["user_id"] == t.ids[reviewer]
        assert "selfie_path" not in supervisor[0]
        reviews = client.get(f"/api/v1/work-orders/{order_id}/reviews", headers=t.owner).json()
        assert [(r["decision"], r["reviewer_id"]) for r in reviews] == [("APPROVED", t.ids[reviewer])]
        audit = client.get("/api/v1/audit", headers=t.owner).json()["data"]
        assert any(a["table_name"] == "ordenes_trabajo" and a["record_id"] == order_id
                   and "COMPLETED" in (a.get("details") or "") for a in audit)
        assert any(str(order_id) in n["message"] for n in _notifications(client, t.h["FIELD_TECHNICIAN"]))


def test_the_selfie_is_a_metadata_free_webp_seen_only_by_managers() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order()
        assert t.approve(order_id, "SUPERVISOR").status_code == 200
        sig = next(s for s in client.get(f"/api/v1/work-orders/{order_id}/signatures", headers=t.owner).json()
                   if s["type"] == "SUPERVISOR")
        url = f"/api/v1/signatures/{sig['id']}/selfie"
        for allowed in (t.owner, t.h["ADMIN"], t.h["SUPERVISOR"], t.h["WORKSHOP_MANAGER"]):
            res = client.get(url, headers=allowed)
            assert res.status_code == 200, res.text
            assert res.headers["content-type"] == "image/webp"
            assert "private" in res.headers["cache-control"]
        image = Image.open(io.BytesIO(res.content))
        assert image.format == "WEBP" and not image.getexif()
        for denied in ("FIELD_TECHNICIAN", "EXTERNAL_CLIENT", "OPERATOR"):
            assert client.get(url, headers=t.h[denied]).status_code == 403
        other = Tenant(client, "b")
        assert client.get(url, headers=other.owner).status_code == 404
        assert client.get(url).status_code == 401
        assert client.get("/api/v1/signatures/abc/selfie", headers=t.owner).status_code == 422


def test_the_assigned_technician_never_approves_even_as_supervisor() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order("SUPERVISOR")  # a supervisor executed the work
        assert t.approve(order_id, "SUPERVISOR").status_code == 403
        assert t.approve(order_id, "WORKSHOP_MANAGER").status_code == 200


@pytest.mark.parametrize("role", ["FIELD_TECHNICIAN", "OPERATOR", "ADMIN", "OWNER"])
def test_other_roles_cannot_approve(role: str) -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order()
        if role == "FIELD_TECHNICIAN":
            _, other = t.user("tech2@review.co", "FIELD_TECHNICIAN")
            t.h["FIELD_TECHNICIAN"] = other
        assert t.approve(order_id, role).status_code == 403
        assert t.status(order_id) == "IN_REVIEW"


def test_approval_without_signature_or_selfie_is_422_and_changes_nothing() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order()
        assert t.approve(order_id, "SUPERVISOR", signature=None).status_code == 422
        assert t.approve(order_id, "SUPERVISOR", selfie=False).status_code == 422  # type: ignore[arg-type]
        assert t.approve(order_id, "SUPERVISOR", signature=b"not an image").status_code == 422
        assert t.approve(order_id, "SUPERVISOR", selfie=b"#!/bin/sh").status_code == 422
        assert t.status(order_id) == "IN_REVIEW"
        signatures = client.get(f"/api/v1/work-orders/{order_id}/signatures", headers=t.owner).json()
        assert [s["type"] for s in signatures] == ["TECHNICIAN"]  # only the executor's, from /submit


def test_rejection_needs_a_reason_and_returns_the_order_to_the_technician() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order()
        url = f"/api/v1/work-orders/{order_id}/reject"
        assert client.post(url, headers=t.h["SUPERVISOR"], json={}).status_code == 422
        assert client.post(url, headers=t.h["SUPERVISOR"], json={"reason": "corto"}).status_code == 422
        assert client.post(url, headers=t.h["SUPERVISOR"], json={"reason": "x" * 501}).status_code == 422
        assert client.post(url, headers=t.h["FIELD_TECHNICIAN"], json={"reason": "Falta la foto del sello"}).status_code == 403
        res = client.post(url, headers=t.h["SUPERVISOR"], json={"reason": "Falta la foto del sello nuevo"})
        assert res.status_code == 200, res.text
        assert res.json()["status"] == "IN_PROGRESS"
        reviews = client.get(f"/api/v1/work-orders/{order_id}/reviews", headers=t.h["FIELD_TECHNICIAN"]).json()
        assert reviews[0]["decision"] == "REJECTED" and reviews[0]["reason"] == "Falta la foto del sello nuevo"
        assert any("Falta la foto del sello nuevo" in n["message"]
                   for n in _notifications(client, t.h["FIELD_TECHNICIAN"]))
        # The technician fixes it and asks again; the history keeps both decisions.
        assert client.post(f"/api/v1/work-orders/{order_id}/submit", headers=t.h["FIELD_TECHNICIAN"], json=SUBMIT).status_code == 200
        assert t.approve(order_id, "WORKSHOP_MANAGER").status_code == 200
        decisions = [r["decision"] for r in client.get(f"/api/v1/work-orders/{order_id}/reviews", headers=t.owner).json()]
        assert decisions == ["REJECTED", "APPROVED"]


def test_review_decisions_outside_in_review_are_409() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order(submit=False)
        assert t.approve(order_id, "SUPERVISOR").status_code == 409
        assert client.post(f"/api/v1/work-orders/{order_id}/reject", headers=t.h["SUPERVISOR"],
                           json={"reason": "No corresponde todavía"}).status_code == 409
        client.post(f"/api/v1/work-orders/{order_id}/submit", headers=t.h["FIELD_TECHNICIAN"], json=SUBMIT)
        assert t.approve(order_id, "SUPERVISOR").status_code == 200
        assert t.approve(order_id, "WORKSHOP_MANAGER").status_code == 409


@pytest.mark.parametrize("target", ["COMPLETED", "IN_REVIEW"])
def test_patch_never_reaches_review_or_completion(target: str) -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order(submit=False)
        res = client.patch(f"/api/v1/work-orders/{order_id}", headers=t.h["FIELD_TECHNICIAN"], json={"status": target})
        assert res.status_code == 409, res.text
        assert "/submit" in res.json()["detail"] or "/approve" in res.json()["detail"]


def test_a_completed_order_is_read_only() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order()
        t.approve(order_id, "SUPERVISOR")
        evidence = client.get(f"/api/v1/work-orders/{order_id}/evidences", headers=t.owner).json()[0]
        assert client.delete(f"/api/v1/work-orders/{order_id}/evidences/{evidence['id']}", headers=t.owner).status_code == 409
        assert client.patch(f"/api/v1/work-orders/{order_id}", headers=t.owner, json={"notes": "x"}).status_code == 409
        assert client.patch(f"/api/v1/work-orders/{order_id}", headers=t.owner, json={"status": "CANCELLED"}).status_code == 409
        assert client.post(f"/api/v1/work-orders/{order_id}/activities", headers=t.owner,
                           json={"description": "late"}).status_code == 409
        assert client.post(f"/api/v1/work-orders/{order_id}/signatures", headers=t.owner,
                           json={"type": "CLIENT", "signature": _signature_uri(), "signer_name": "Ana Ruiz",
                                 "signer_document": "CC 1020"}).status_code == 409


def test_cancellation_replaces_deletion() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order(submit=False)
        assert client.delete(f"/api/v1/work-orders/{order_id}", headers=t.owner).status_code == 405
        res = client.patch(f"/api/v1/work-orders/{order_id}", headers=t.owner, json={"status": "CANCELLED"})
        assert res.status_code == 200
        assert client.patch(f"/api/v1/work-orders/{order_id}", headers=t.owner,
                            json={"status": "IN_PROGRESS"}).status_code == 409


def test_another_company_order_is_not_found() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order()
        other = Tenant(client, "b")
        assert other.approve(order_id, "SUPERVISOR").status_code == 404
        assert client.post(f"/api/v1/work-orders/{order_id}/reject", headers=other.h["SUPERVISOR"],
                           json={"reason": "No es de mi empresa"}).status_code == 404
        assert client.post(f"/api/v1/work-orders/{order_id}/submit", headers=other.h["FIELD_TECHNICIAN"], json=SUBMIT).status_code == 404
        assert client.get(f"/api/v1/work-orders/{order_id}/reviews", headers=other.owner).status_code == 404
        assert client.post(f"/api/v1/work-orders/{order_id}/submit").status_code == 401


def test_supervisor_signatures_only_come_from_the_approval() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order(submit=False)
        url = f"/api/v1/work-orders/{order_id}/signatures"
        sup = client.post(url, headers=t.h["SUPERVISOR"], json={"type": "SUPERVISOR", "signature": _signature_uri()})
        assert sup.status_code == 422
        # A technician signature is the assigned technician's own.
        other_tech = client.post(url, headers=t.h["SUPERVISOR"], json={"type": "TECHNICIAN", "signature": _signature_uri()})
        assert other_tech.status_code == 403
        own = client.post(url, headers=t.h["FIELD_TECHNICIAN"], json={"type": "TECHNICIAN", "signature": _signature_uri()})
        assert own.status_code == 201


def test_exceptional_closure_without_camera_is_for_owner_or_admin() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order()
        url = f"/api/v1/work-orders/{order_id}/approve-exception"
        files = [("signature", ("s.png", SIGNATURE_PNG, "image/png"))]
        justification = {"justification": "La tablet del supervisor no tiene cámara frontal operativa"}
        assert client.post(url, headers=t.h["SUPERVISOR"], data=justification, files=files).status_code == 403
        assert client.post(url, headers=t.h["ADMIN"], data={"justification": "corta"}, files=files).status_code == 422
        assert client.post(url, headers=t.h["ADMIN"], data=justification).status_code == 422
        res = client.post(url, headers=t.h["ADMIN"], data=justification, files=files)
        assert res.status_code == 200, res.text
        assert res.json()["status"] == "COMPLETED"
        assert res.json()["exceptional_close"] is True
        audit = client.get("/api/v1/audit", headers=t.owner).json()["data"]
        assert any(a["action"] == "EXCEPTIONAL_CLOSE" and a["record_id"] == order_id for a in audit)
        sig = next(s for s in client.get(f"/api/v1/work-orders/{order_id}/signatures", headers=t.owner).json()
                   if s["type"] == "EXCEPTION")  # C-32
        assert sig["has_selfie"] is False


@pytest.mark.parametrize("field", ["technician_id", "start_date", "completion_date"])
def test_an_order_in_review_keeps_its_technician_and_dates(field: str) -> None:
    """Review: reassigning an IN_REVIEW order let its own technician approve it."""
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order("WORKSHOP_MANAGER")  # the workshop lead did the work
        value = t.ids["FIELD_TECHNICIAN"] if field == "technician_id" else "2026-01-01T08:00:00Z"
        res = client.patch(f"/api/v1/work-orders/{order_id}", headers=t.h["WORKSHOP_MANAGER"], json={field: value})
        assert res.status_code == 409, res.text
        assert t.approve(order_id, "WORKSHOP_MANAGER").status_code == 403
        assert t.status(order_id) == "IN_REVIEW"
        # Other fields can still be edited while the order waits, even when the edit form
        # resends the unchanged technician.
        same = {"notes": "ok", "technician_id": t.ids["WORKSHOP_MANAGER"]}
        assert client.patch(f"/api/v1/work-orders/{order_id}", headers=t.owner, json=same).status_code == 200


def test_the_exceptional_closure_is_never_by_the_assigned_technician() -> None:
    """Review: an ADMIN who was also the technician closed their own work without a reviewer."""
    with TestClient(app) as client:
        t = Tenant(client)
        admin_id = t.ids["ADMIN"]
        res = client.patch(f"/api/v1/users/{admin_id}", headers=t.owner,
                           json={"role_ids": [t.roles["ADMIN"], t.roles["SUPERVISOR"]]})
        assert res.status_code == 200, res.text
        order_id = t.order("ADMIN")
        res = client.post(f"/api/v1/work-orders/{order_id}/approve-exception", headers=t.h["ADMIN"],
                          data={"justification": "La tablet del supervisor no tiene cámara frontal operativa"},
                          files=[("signature", ("s.png", SIGNATURE_PNG, "image/png"))])
        assert res.status_code == 403, res.text
        assert t.status(order_id) == "IN_REVIEW"


def test_evidence_files_are_read_off_the_event_loop(monkeypatch: pytest.MonkeyPatch) -> None:
    """Review: a gallery of 20 photos read each file on the loop thread, stalling other requests."""
    import threading

    from app.services import evidence_files

    threads: list[str] = []
    real_read = evidence_files.read

    def spy(path: str):  # type: ignore[no-untyped-def]
        threads.append(threading.current_thread().name)
        return real_read(path)

    monkeypatch.setattr(evidence_files, "read", spy)
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order()
        loop_thread = client.portal.call(lambda: threading.current_thread().name)  # type: ignore[union-attr]
        evidences = client.get(f"/api/v1/work-orders/{order_id}/evidences", headers=t.owner).json()
        res = client.get(f"/api/v1/evidences/{evidences[0]['id']}/file", headers=t.owner)
        assert res.status_code == 200, res.text
    assert threads and all(name != loop_thread for name in threads)


@pytest.mark.parametrize("consent", [None, "false", "yes"])
def test_approval_needs_the_reviewers_consent_to_the_selfie(consent: str | None) -> None:
    """Final review: the selfie notice was only shown; now accepting it is required and recorded."""
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order()
        res = t.approve(order_id, "SUPERVISOR", consent=consent)
        assert res.status_code == 422, res.text
        assert t.status(order_id) == "IN_REVIEW"


def test_the_selfie_consent_is_recorded_with_the_notice_version() -> None:
    from app.services.work_orders import PRIVACY_NOTICE_VERSION

    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order()
        assert t.approve(order_id, "SUPERVISOR").status_code == 200
        audit = client.get("/api/v1/audit", headers=t.owner, params={"page[size]": 100}).json()["data"]
        approval = next(a for a in audit if a["record_id"] == order_id and "approved" in (a["details"] or ""))
        assert f"selfie consent accepted (privacy notice {PRIVACY_NOTICE_VERSION})" in approval["details"]
