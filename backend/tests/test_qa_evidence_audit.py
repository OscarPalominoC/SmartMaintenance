"""QA fixes for evidences: uploads and deletions are audited (C-35, H-06), and each photo
records how it was taken and how old it was (C-40), for the reviewer."""

import asyncio
import io
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from tests.test_work_order_review import Tenant, _image, _reset_database


@pytest.fixture(autouse=True)
def clean_database() -> None:
    asyncio.run(_reset_database())


def _photo_taken(when: datetime) -> bytes:
    image = Image.new("RGB", (320, 240), (90, 140, 60))
    exif = Image.Exif()
    exif.get_ifd(0x8769)[0x9003] = when.strftime("%Y:%m:%d %H:%M:%S")
    out = io.BytesIO()
    image.save(out, "JPEG", exif=exif)
    return out.getvalue()


def _in_progress(t: Tenant) -> int:
    eq = t.client.post("/api/v1/equipment", headers=t.owner, json={"code": "EQ-EV", "name": "Fan"}).json()
    order = t.client.post("/api/v1/work-orders", headers=t.owner,
                          json={"equipment_id": eq["id"], "technician_id": t.ids["FIELD_TECHNICIAN"]}).json()
    t.client.patch(f"/api/v1/work-orders/{order['id']}", headers=t.h["FIELD_TECHNICIAN"], json={"status": "IN_PROGRESS"})
    return int(order["id"])


def _upload(t: Tenant, order_id: int, photo: bytes, source: str | None = None):  # type: ignore[no-untyped-def]
    data = {"stage": "BEFORE"}
    if source is not None:
        data["source"] = source
    return t.client.post(f"/api/v1/work-orders/{order_id}/evidences", headers=t.h["FIELD_TECHNICIAN"],
                         data=data, files=[("files", ("p.jpg", photo, "image/jpeg"))])


def _audit(t: Tenant) -> list[dict]:  # type: ignore[type-arg]
    logs = t.client.get("/api/v1/audit", headers=t.owner, params={"page[size]": 100}).json()["data"]
    return [x for x in logs if x["table_name"] == "evidencias"]


def test_upload_and_delete_are_audited() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = _in_progress(t)
        res = _upload(t, order_id, _image())
        assert res.status_code == 201, res.text
        evidence_id = res.json()[0]["id"]
        # Deleting needs SIGNATURES:delete, which the technician does not have.
        deleted = client.delete(f"/api/v1/work-orders/{order_id}/evidences/{evidence_id}", headers=t.owner)
        assert deleted.status_code == 204, deleted.text
        rows = _audit(t)
        assert sorted(x["action"] for x in rows) == ["DELETE", "INSERT"]
        # Each entry points to the evidence row itself, not to the work order.
        assert {x["record_id"] for x in rows} == {evidence_id}


def test_source_is_stored_and_defaults_to_unknown() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = _in_progress(t)
        assert _upload(t, order_id, _image(), "LIVE").json()[0]["source"] == "LIVE"
        assert _upload(t, order_id, _image(), "FALLBACK").json()[0]["source"] == "FALLBACK"
        assert _upload(t, order_id, _image()).json()[0]["source"] is None


def test_an_unknown_source_is_422() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = _in_progress(t)
        assert _upload(t, order_id, _image(), "GALLERY").status_code == 422


def test_the_photo_age_comes_from_its_exif_date() -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        order_id = _in_progress(t)
        old = _upload(t, order_id, _photo_taken(datetime.now(UTC) - timedelta(days=3))).json()[0]
        assert old["exif_age_minutes"] >= 2 * 24 * 60
        assert _upload(t, order_id, _image()).json()[0]["exif_age_minutes"] is None
