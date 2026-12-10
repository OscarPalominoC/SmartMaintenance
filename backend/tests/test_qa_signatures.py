"""QA fixes for work-order signatures (C-30, C-31, C-32).

- CLIENT signatures are taken on the assigned technician's device, carry the signer's
  name and document, and only while the work is in progress (H-01, H-02).
- Every signature sent to POST /signatures is a real, non-empty PNG (H-03).
- The exceptional closure stores an EXCEPTION signature, not SUPERVISOR (H-07).
"""

import asyncio
import base64
import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from tests.test_work_order_review import SIGNATURE_PNG, Tenant, _reset_database


@pytest.fixture(autouse=True)
def clean_database() -> None:
    asyncio.run(_reset_database())


def _png_uri(color: tuple[int, int, int, int] = (20, 20, 20, 255), size: tuple[int, int] = (300, 120)) -> str:
    image = Image.new("RGBA", size, (255, 255, 255, 0))
    for x in range(20, size[0] - 20):
        image.putpixel((x, size[1] // 2), color)
    out = io.BytesIO()
    image.save(out, "PNG")
    return "data:image/png;base64," + base64.b64encode(out.getvalue()).decode()


SIGNED = _png_uri()
CLIENT = {"type": "CLIENT", "signature": SIGNED, "signer_name": "Laura Martínez", "signer_document": "CC 52123456"}
TECHNICIAN = {"type": "TECHNICIAN", "signature": SIGNED}


def _url(order_id: int) -> str:
    return f"/api/v1/work-orders/{order_id}/signatures"


def test_the_assigned_technician_records_the_client_signature_with_identity() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order(submit=False)
        res = client.post(_url(order_id), headers=t.h["FIELD_TECHNICIAN"], json=CLIENT)
        assert res.status_code == 201, res.text
        body = res.json()
        assert body["type"] == "CLIENT"
        assert body["signer_name"] == "Laura Martínez"
        assert body["signer_document"] == "CC 52123456"
        assert body["user_id"] == t.ids["FIELD_TECHNICIAN"]


@pytest.mark.parametrize("role", ["SUPERVISOR", "WORKSHOP_MANAGER", "ADMIN", "OWNER"])
def test_nobody_else_records_a_client_signature(role: str) -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order(submit=False)
        headers = t.owner if role == "OWNER" else t.h[role]
        assert client.post(_url(order_id), headers=headers, json=CLIENT).status_code == 403


def test_another_technician_cannot_sign_someone_elses_order() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order(submit=False)
        _, other = t.user("tech2@review.co", "FIELD_TECHNICIAN")
        assert client.post(_url(order_id), headers=other, json=CLIENT).status_code == 403
        assert client.post(_url(order_id), headers=other, json=TECHNICIAN).status_code == 403


@pytest.mark.parametrize("role", ["OPERATOR", "EXTERNAL_CLIENT"])
def test_read_only_roles_get_403(role: str) -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order(submit=False)
        assert client.post(_url(order_id), headers=t.h[role], json=CLIENT).status_code == 403


def test_a_second_client_signature_is_409() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order(submit=False)
        tech = t.h["FIELD_TECHNICIAN"]
        assert client.post(_url(order_id), headers=tech, json=CLIENT).status_code == 201
        assert client.post(_url(order_id), headers=tech, json=CLIENT).status_code == 409


def test_signatures_only_while_the_order_is_in_progress() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order()  # IN_REVIEW
        tech = t.h["FIELD_TECHNICIAN"]
        assert client.post(_url(order_id), headers=tech, json=CLIENT).status_code == 409
        assert client.post(_url(order_id), headers=tech, json=TECHNICIAN).status_code == 409


@pytest.mark.parametrize(
    ("payload", "why"),
    [
        ({"type": "CLIENT", "signature": SIGNED}, "client without signer"),
        ({"type": "CLIENT", "signature": SIGNED, "signer_name": "Laura"}, "client without document"),
        ({**TECHNICIAN, "signer_name": "Mateo H"}, "technician with signer"),
        ({"type": "TECHNICIAN", "signature": "hola"}, "plain text"),
        ({"type": "TECHNICIAN", "signature": "data:image/png;base64,mockSignature=="}, "not a PNG"),
        ({"type": "TECHNICIAN", "signature": "data:image/png;base64,%%%"}, "bad base64"),
        ({"type": "TECHNICIAN", "signature": "data:image/svg+xml;base64,PHN2Zz4="}, "not PNG data URI"),
        ({"type": "TECHNICIAN", "signature": _png_uri(color=(255, 255, 255, 255))}, "blank pad"),
        ({"type": "SUPERVISOR", "signature": SIGNED}, "SUPERVISOR type"),
        ({"type": "EXCEPTION", "signature": SIGNED}, "EXCEPTION type"),
    ],
)
def test_invalid_signatures_are_422(payload: dict[str, str], why: str) -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order(submit=False)
        res = client.post(_url(order_id), headers=t.h["FIELD_TECHNICIAN"], json=payload)
        assert res.status_code == 422, why


def test_without_token_401_and_other_company_404() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order(submit=False)
        assert client.post(_url(order_id), json=CLIENT).status_code == 401
        other = Tenant(client, tag="b")
        assert client.post(_url(order_id), headers=other.h["FIELD_TECHNICIAN"], json=CLIENT).status_code == 404


def test_the_signature_is_audited_without_the_image() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order(submit=False)
        created = client.post(_url(order_id), headers=t.h["FIELD_TECHNICIAN"], json=CLIENT)
        assert created.status_code == 201
        logs = client.get("/api/v1/audit", headers=t.owner, params={"page[size]": 100}).json()["data"]
        rows = [x for x in logs if x["table_name"] == "firmas_digitales"]
        assert len(rows) == 1
        assert rows[0]["record_id"] == created.json()["id"]
        assert "CLIENT" in rows[0]["details"] and "Laura" in rows[0]["details"]
        assert "base64" not in rows[0]["details"]


def test_the_exceptional_closure_signature_is_exception_type() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order()
        res = client.post(
            f"/api/v1/work-orders/{order_id}/approve-exception", headers=t.owner,
            data={"justification": "La cámara de la tablet del taller está dañada hoy."},
            files={"signature": ("s.png", SIGNATURE_PNG, "image/png")},
        )
        assert res.status_code == 200, res.text
        types = [s["type"] for s in client.get(_url(order_id), headers=t.owner).json()]
        # The executor's signature from the request for review, then the exceptional closure.
        assert types == ["TECHNICIAN", "EXCEPTION"]


def test_a_blank_closure_signature_is_422() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = t.order()
        blank = io.BytesIO()
        Image.new("RGBA", (300, 120), (255, 255, 255, 0)).save(blank, "PNG")
        res = t.approve(order_id, "SUPERVISOR", signature=blank.getvalue())
        assert res.status_code == 422
        assert t.status(order_id) == "IN_REVIEW"
