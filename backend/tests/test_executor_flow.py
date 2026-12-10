"""Who executes and who closes a work order, and permission changes that apply at once.

- Field technicians and operators execute: they start their own order, upload the photos and,
  when the work is done, sign and send it to review in one step (POST /submit with signature).
- Supervisors and workshop managers approve with their signature and selfie, or send it
  back with an observation; the executor signs again when sending it back to review.
- Role permissions edited by the owner apply on the next request and survive a restart.
"""

import base64
import io

from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from tests.test_work_order_review import SIGNATURE_PNG, Tenant, _image, clean_database  # noqa: F401

SIGNED = {"signature": "data:image/png;base64," + base64.b64encode(SIGNATURE_PNG).decode()}


def _blank_signature() -> dict[str, str]:
    buf = io.BytesIO()
    Image.new("RGB", (300, 120), "white").save(buf, "PNG")
    return {"signature": "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()}


def _signatures(client: TestClient, t: Tenant, order_id: int) -> list[dict]:  # type: ignore[type-arg]
    res = client.get(f"/api/v1/work-orders/{order_id}/signatures", headers=t.owner)
    assert res.status_code == 200, res.text
    return list(res.json())


def test_an_operator_executes_signs_and_sends_the_order_to_review() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order("OPERATOR", submit=False)
        res = client.post(f"/api/v1/work-orders/{order_id}/submit", headers=t.h["OPERATOR"], json=SIGNED)
        assert res.status_code == 200, res.text
        assert res.json()["status"] == "IN_REVIEW"
        signatures = _signatures(client, t, order_id)
        assert [(s["type"], s["user_id"]) for s in signatures] == [("TECHNICIAN", t.ids["OPERATOR"])]
        assert t.approve(order_id, "SUPERVISOR").status_code == 200
        assert t.status(order_id) == "COMPLETED"


def test_executors_do_not_create_or_assign_orders() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        eq = client.post("/api/v1/equipment", headers=t.owner, json={"code": "EQ-NEW", "name": "Torno"}).json()
        for role in ("FIELD_TECHNICIAN", "OPERATOR"):
            res = client.post("/api/v1/work-orders", headers=t.h[role],
                              json={"equipment_id": eq["id"], "technician_id": t.ids[role]})
            assert res.status_code == 403, (role, res.text)
        for role in ("SUPERVISOR", "WORKSHOP_MANAGER", "ADMIN"):
            res = client.post("/api/v1/work-orders", headers=t.h[role],
                              json={"equipment_id": eq["id"], "technician_id": t.ids["OPERATOR"]})
            assert res.status_code == 201, (role, res.text)


def test_the_operator_role_can_execute_by_default() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        me = client.get("/api/v1/auth/me", headers=t.h["OPERATOR"]).json()
        assert me["permissions"]["WORK_ORDERS"]["write"] is True
        assert me["permissions"]["SIGNATURES"]["write"] is True


def test_submit_needs_a_real_signature_and_changes_nothing_without_it() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order(submit=False)
        tech = t.h["FIELD_TECHNICIAN"]
        assert client.post(f"/api/v1/work-orders/{order_id}/submit", headers=tech).status_code == 422
        assert client.post(f"/api/v1/work-orders/{order_id}/submit", headers=tech,
                           json=_blank_signature()).status_code == 422
        assert client.post(f"/api/v1/work-orders/{order_id}/submit", headers=tech,
                           json={"signature": "not-an-image"}).status_code == 422
        assert t.status(order_id) == "IN_PROGRESS"
        assert _signatures(client, t, order_id) == []


def test_a_refused_submit_keeps_no_signature() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order(submit=False)
        assert client.post(f"/api/v1/work-orders/{order_id}/submit", headers=t.h["SUPERVISOR"],
                           json=SIGNED).status_code == 403
        listed = client.get(f"/api/v1/work-orders/{order_id}/evidences", headers=t.owner).json()
        for evidence in listed:
            if evidence["stage"] == "AFTER":
                assert client.delete(f"/api/v1/work-orders/{order_id}/evidences/{evidence['id']}",
                                     headers=t.owner).status_code == 204
        res = client.post(f"/api/v1/work-orders/{order_id}/submit", headers=t.h["FIELD_TECHNICIAN"], json=SIGNED)
        assert res.status_code == 409, res.text  # no end photo
        assert _signatures(client, t, order_id) == []


def test_a_rejected_order_goes_back_with_the_observation_and_is_signed_again() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order("OPERATOR", submit=False)
        operator = t.h["OPERATOR"]
        assert client.post(f"/api/v1/work-orders/{order_id}/submit", headers=operator, json=SIGNED).status_code == 200
        observation = "Falta ajustar la tensión de la banda"
        rejected = client.post(f"/api/v1/work-orders/{order_id}/reject", headers=t.h["WORKSHOP_MANAGER"],
                               json={"reason": observation})
        assert rejected.status_code == 200, rejected.text
        assert rejected.json()["status"] == "IN_PROGRESS"
        reviews = client.get(f"/api/v1/work-orders/{order_id}/reviews", headers=operator).json()
        assert [(r["decision"], r["reason"]) for r in reviews] == [("REJECTED", observation)]

        assert client.post(f"/api/v1/work-orders/{order_id}/submit", headers=operator).status_code == 422
        assert client.post(f"/api/v1/work-orders/{order_id}/submit", headers=operator, json=SIGNED).status_code == 200
        assert [s["type"] for s in _signatures(client, t, order_id)] == ["TECHNICIAN", "TECHNICIAN"]


def _permission_ids(client: TestClient, owner: dict[str, str], *codes: str) -> list[int]:
    catalog = {p["code"]: p["id"] for p in client.get("/api/v1/permissions", headers=owner).json()}
    return [catalog[c] for c in codes]


def test_a_permission_granted_by_the_owner_applies_on_the_next_request() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        payload = {"code": "EQ-GRANT", "name": "Compresor"}
        assert client.post("/api/v1/equipment", headers=t.h["OPERATOR"], json=payload).status_code == 403
        granted = _permission_ids(client, t.owner, "EQUIPMENT_WRITE", "WORK_ORDERS_WRITE", "SIGNATURES_WRITE")
        res = client.post(f"/api/v1/roles/{t.roles['OPERATOR']}/permissions", headers=t.owner,
                          json={"permission_ids": granted})
        assert res.status_code == 200, res.text
        # Same session, no new login.
        assert client.post("/api/v1/equipment", headers=t.h["OPERATOR"], json=payload).status_code == 201
        me = client.get("/api/v1/auth/me", headers=t.h["OPERATOR"]).json()
        assert me["permissions"]["EQUIPMENT"]["write"] is True


def test_edited_system_role_permissions_survive_a_restart() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        custom = _permission_ids(client, t.owner, "EQUIPMENT_WRITE", "REPORTS_READ")
        assert client.post(f"/api/v1/roles/{t.roles['OPERATOR']}/permissions", headers=t.owner,
                           json={"permission_ids": custom}).status_code == 200
    with TestClient(app) as client:  # a new lifespan: the app starts again
        kept = client.get(f"/api/v1/roles/{t.roles['OPERATOR']}/permissions", headers=t.owner).json()
        assert sorted(p["id"] for p in kept) == sorted(custom)
