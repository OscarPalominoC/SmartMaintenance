"""C-15: start/end evidences (1-10 per stage), converted to WebP without EXIF on the server."""

import asyncio
import io
import random
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.core.config import get_settings
from app.database.base import Base
from app.database.session import engine
from app.main import app
from tests.test_work_order_review import SUBMIT

PASSWORD = "Password123*"


async def _reset_database() -> None:
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)


@pytest.fixture(autouse=True)
def clean_database() -> None:
    asyncio.run(_reset_database())


def _jpeg(width: int = 2400, height: int = 1800, *, gps: bool = True, orientation: int | None = None) -> bytes:
    rng = random.Random(width * height)
    image = Image.new("RGB", (width, height))
    pixels = [(x * 255 // width, y * 255 // height, rng.randint(0, 255)) for y in range(0, height, 8) for x in range(0, width, 8)]
    small = Image.new("RGB", (width // 8, height // 8))
    small.putdata(pixels)
    image = small.resize((width, height))
    exif = Image.Exif()
    exif[0x010F] = "PhoneMaker"  # Make
    if gps:
        exif[0x8825] = {1: "N", 2: (4.0, 36.0, 0.0), 3: "W", 4: (74.0, 4.0, 0.0)}  # GPSInfo
    if orientation:
        exif[0x0112] = orientation
    out = io.BytesIO()
    image.save(out, "JPEG", quality=95, exif=exif)
    return out.getvalue()


def _png(width: int = 800, height: int = 600) -> bytes:
    out = io.BytesIO()
    Image.new("RGBA", (width, height), (10, 120, 200, 255)).save(out, "PNG")
    return out.getvalue()


def _files(*contents: bytes, name: str = "photo.jpg", mime: str = "image/jpeg") -> list[tuple[str, tuple[str, bytes, str]]]:
    return [("files", (f"{i}-{name}", content, mime)) for i, content in enumerate(contents)]


def _register(client: TestClient, tag: str) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={"company": {"name": f"Evidence {tag}", "nit": f"NIT-EV-{tag}"}, "first_name": "Olga",
              "email": f"owner-{tag}@evidence.co", "password": PASSWORD},
    )
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _user(client: TestClient, owner: dict[str, str], email: str, role: str) -> tuple[int, dict[str, str]]:
    roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
    created = client.post("/api/v1/users", headers=owner,
                          json={"first_name": "Tom", "email": email, "password": PASSWORD, "role_id": roles[role]})
    assert created.status_code == 201, created.text
    token = client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD}).json()["access_token"]
    return created.json()["id"], {"Authorization": f"Bearer {token}"}


def _order_in_progress(client: TestClient, tag: str = "a") -> tuple[dict[str, str], dict[str, str], int]:
    """Owner, assigned technician and an IN_PROGRESS work order."""
    owner = _register(client, tag)
    tech_id, tech = _user(client, owner, f"tech-{tag}@evidence.co", "FIELD_TECHNICIAN")
    equipment = client.post("/api/v1/equipment", headers=owner, json={"code": f"EQ-{tag}", "name": "Pump"}).json()
    order = client.post("/api/v1/work-orders", headers=owner,
                        json={"equipment_id": equipment["id"], "technician_id": tech_id}).json()
    started = client.patch(f"/api/v1/work-orders/{order['id']}", headers=tech, json={"status": "IN_PROGRESS"})
    assert started.status_code == 200, started.text
    return owner, tech, int(order["id"])


def _upload(client: TestClient, headers: dict[str, str], order_id: int, stage: str, files: list) -> object:  # type: ignore[type-arg]
    return client.post(f"/api/v1/work-orders/{order_id}/evidences", headers=headers, data={"stage": stage}, files=files)


def _stored_files() -> list[Path]:
    return sorted(Path(get_settings().evidence_dir).rglob("*.webp"))


def test_three_jpegs_become_three_smaller_webp_evidences() -> None:
    with TestClient(app) as client:
        _, tech, order_id = _order_in_progress(client)
        originals = [_jpeg(), _jpeg(2000, 1504), _jpeg(1800, 1200)]
        before = set(_stored_files())
        res = _upload(client, tech, order_id, "BEFORE", _files(*originals))
        assert res.status_code == 201, res.text
        body = res.json()
        assert len(body) == 3
        for item, original in zip(body, originals, strict=True):
            assert item["stage"] == "BEFORE"
            assert item["mime"] == "image/webp"
            assert item["size_bytes"] < len(original)
            assert max(item["width"], item["height"]) <= 1600
            assert item["url"] == f"/evidences/{item['id']}/file"
            assert "file_path" not in item
        assert len(set(_stored_files()) - before) == 3


def test_a_png_becomes_webp() -> None:
    with TestClient(app) as client:
        _, tech, order_id = _order_in_progress(client)
        res = _upload(client, tech, order_id, "AFTER", _files(_png(), name="shot.png", mime="image/png"))
        assert res.status_code == 201, res.text
        assert res.json()[0]["mime"] == "image/webp"


def test_a_disguised_file_is_rejected_and_nothing_is_stored() -> None:
    with TestClient(app) as client:
        _, tech, order_id = _order_in_progress(client)
        before = set(_stored_files())
        res = _upload(client, tech, order_id, "BEFORE", _files(_jpeg(), b"#!/bin/sh\necho pwned\n"))
        assert res.status_code == 422, res.text
        assert set(_stored_files()) == before
        listed = client.get(f"/api/v1/work-orders/{order_id}/evidences", headers=tech).json()
        assert listed == []


def test_more_than_ten_per_stage_is_rejected_whole() -> None:
    with TestClient(app) as client:
        _, tech, order_id = _order_in_progress(client)
        small = _jpeg(320, 240)
        assert _upload(client, tech, order_id, "BEFORE", _files(*[small] * 8)).status_code == 201
        res = _upload(client, tech, order_id, "BEFORE", _files(*[small] * 3))
        assert res.status_code == 422, res.text
        listed = client.get(f"/api/v1/work-orders/{order_id}/evidences", headers=tech).json()
        assert len(listed) == 8
        assert _upload(client, tech, order_id, "BEFORE", _files(*[small] * 2)).status_code == 201
        assert _upload(client, tech, order_id, "BEFORE", _files(small)).status_code == 422
        # The other stage has its own quota.
        assert _upload(client, tech, order_id, "AFTER", _files(small)).status_code == 201


def test_metadata_and_gps_are_removed_and_orientation_applied() -> None:
    with TestClient(app) as client:
        _, tech, order_id = _order_in_progress(client)
        rotated = _jpeg(400, 200, orientation=6)  # stored sideways: displayed 200 x 400
        evidence = _upload(client, tech, order_id, "BEFORE", _files(rotated)).json()[0]
        res = client.get(f"/api/v1{evidence['url']}", headers=tech)
        assert res.status_code == 200
        assert res.headers["content-type"] == "image/webp"
        assert "private" in res.headers["cache-control"]
        image = Image.open(io.BytesIO(res.content))
        assert image.format == "WEBP"
        assert image.size == (200, 400)
        assert not image.getexif()
        assert "exif" not in image.info and "xmp" not in image.info


def test_review_requires_start_and_end_photos() -> None:
    with TestClient(app) as client:
        _, tech, order_id = _order_in_progress(client)
        _upload(client, tech, order_id, "BEFORE", _files(_jpeg(320, 240)))
        res = client.post(f"/api/v1/work-orders/{order_id}/submit", headers=tech, json=SUBMIT)
        assert res.status_code == 409, res.text
        _upload(client, tech, order_id, "AFTER", _files(_jpeg(320, 240)))
        ok = client.post(f"/api/v1/work-orders/{order_id}/submit", headers=tech, json=SUBMIT)
        assert ok.status_code == 200, ok.text


def test_another_company_evidence_is_not_found() -> None:
    with TestClient(app) as client:
        _, tech, order_id = _order_in_progress(client, "a")
        evidence = _upload(client, tech, order_id, "BEFORE", _files(_jpeg(320, 240))).json()[0]
        other = _register(client, "b")
        assert client.get(f"/api/v1{evidence['url']}", headers=other).status_code == 404
        assert client.get(f"/api/v1/work-orders/{order_id}/evidences", headers=other).status_code == 404
        assert client.get(f"/api/v1{evidence['url']}").status_code == 401


def test_only_the_assigned_technician_uploads_while_in_progress() -> None:
    with TestClient(app) as client:
        owner, tech, order_id = _order_in_progress(client)
        assert _upload(client, owner, order_id, "BEFORE", _files(_jpeg(320, 240))).status_code == 403
        _, other_tech = _user(client, owner, "other@evidence.co", "FIELD_TECHNICIAN")
        assert _upload(client, other_tech, order_id, "BEFORE", _files(_jpeg(320, 240))).status_code == 403
        _, operator = _user(client, owner, "op@evidence.co", "OPERATOR")
        assert _upload(client, operator, order_id, "BEFORE", _files(_jpeg(320, 240))).status_code == 403
        equipment = client.post("/api/v1/equipment", headers=owner, json={"code": "EQ-2", "name": "Fan"}).json()
        tech_id = client.get("/api/v1/auth/me", headers=tech).json()["id"]
        assigned = client.post("/api/v1/work-orders", headers=owner,
                               json={"equipment_id": equipment["id"], "technician_id": tech_id}).json()
        res = _upload(client, tech, assigned["id"], "BEFORE", _files(_jpeg(320, 240)))
        assert res.status_code == 409, res.text  # ASSIGNED, not started yet


def test_invalid_requests_are_422() -> None:
    with TestClient(app) as client:
        _, tech, order_id = _order_in_progress(client)
        assert _upload(client, tech, order_id, "DURING", _files(_jpeg(320, 240))).status_code == 422
        no_files = client.post(f"/api/v1/work-orders/{order_id}/evidences", headers=tech, data={"stage": "BEFORE"})
        assert no_files.status_code == 422
        external = client.post(f"/api/v1/work-orders/{order_id}/evidences", headers=tech,
                               json={"file_path": "https://evil.example.com/x.jpg"})
        assert external.status_code == 422


def test_an_oversized_photo_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "evidence_max_bytes", 50_000)
    with TestClient(app) as client:
        _, tech, order_id = _order_in_progress(client)
        res = _upload(client, tech, order_id, "BEFORE", _files(_jpeg()))
        assert res.status_code == 413, res.text


def test_deleting_an_evidence_removes_its_file() -> None:
    with TestClient(app) as client:
        owner, tech, order_id = _order_in_progress(client)
        evidence = _upload(client, tech, order_id, "BEFORE", _files(_jpeg(320, 240))).json()[0]
        assert len(_stored_files()) >= 1
        before = set(_stored_files())
        assert client.delete(f"/api/v1/work-orders/{order_id}/evidences/{evidence['id']}", headers=owner).status_code == 204
        assert len(before - set(_stored_files())) == 1
        assert client.get(f"/api/v1{evidence['url']}", headers=owner).status_code == 404


def test_images_over_the_pixel_limit_are_refused_before_decoding(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.services import images

    # Pillow only raises above twice its limit; ours must hold at the limit itself.
    monkeypatch.setattr(images, "MAX_PIXELS", 100_000)
    with TestClient(app) as client:
        _, tech, order_id = _order_in_progress(client)
        res = _upload(client, tech, order_id, "BEFORE", _files(_png(400, 300), name="big.png", mime="image/png"))
        assert res.status_code == 422, res.text


def test_evidences_are_deleted_only_while_the_order_is_in_progress() -> None:
    with TestClient(app) as client:
        owner, tech, order_id = _order_in_progress(client)
        before = _upload(client, tech, order_id, "BEFORE", _files(_jpeg(320, 240))).json()[0]
        _upload(client, tech, order_id, "AFTER", _files(_jpeg(320, 240)))
        assert client.post(f"/api/v1/work-orders/{order_id}/submit", headers=tech, json=SUBMIT).status_code == 200
        res = client.delete(f"/api/v1/work-orders/{order_id}/evidences/{before['id']}", headers=owner)
        assert res.status_code == 409, res.text
        assert client.get(f"/api/v1{before['url']}", headers=owner).status_code == 200


def test_only_the_assigned_technician_requests_review() -> None:
    with TestClient(app) as client:
        owner, tech, order_id = _order_in_progress(client)
        _upload(client, tech, order_id, "BEFORE", _files(_jpeg(320, 240)))
        _upload(client, tech, order_id, "AFTER", _files(_jpeg(320, 240)))
        res = client.post(f"/api/v1/work-orders/{order_id}/submit", headers=owner, json=SUBMIT)
        assert res.status_code == 403, res.text
        assert client.post(f"/api/v1/work-orders/{order_id}/submit", headers=tech, json=SUBMIT).status_code == 200


def test_the_photo_needs_signatures_read() -> None:
    with TestClient(app) as client:
        owner, tech, order_id = _order_in_progress(client)
        evidence = _upload(client, tech, order_id, "BEFORE", _files(_jpeg(320, 240))).json()[0]
        _, operator = _user(client, owner, "op-read@evidence.co", "OPERATOR")
        assert client.get(f"/api/v1{evidence['url']}", headers=operator).status_code == 200
        role = next(r for r in client.get("/api/v1/roles", headers=owner).json() if r["code"] == "OPERATOR")
        assert client.patch(f"/api/v1/roles/{role['id']}", headers=owner, json={"active": False}).status_code == 200
        assert client.get(f"/api/v1{evidence['url']}", headers=operator).status_code == 403


def test_a_non_integer_evidence_id_is_422() -> None:
    with TestClient(app) as client:
        owner = _register(client, "x")
        assert client.get("/api/v1/evidences/abc/file", headers=owner).status_code == 422


def test_requesting_review_while_reassigning_is_checked_against_the_new_technician() -> None:
    with TestClient(app) as client:
        owner, tech, order_id = _order_in_progress(client)
        other_id, _ = _user(client, owner, "other-rev@evidence.co", "FIELD_TECHNICIAN")
        _upload(client, tech, order_id, "BEFORE", _files(_jpeg(320, 240)))
        _upload(client, tech, order_id, "AFTER", _files(_jpeg(320, 240)))
        res = client.patch(f"/api/v1/work-orders/{order_id}", headers=tech,
                           json={"technician_id": other_id, "status": "IN_REVIEW"})
        assert res.status_code == 409, res.text  # review only through POST /submit (C-27)
        order = client.get(f"/api/v1/work-orders/{order_id}", headers=owner).json()
        assert (order["status"], order["technician_id"]) != ("IN_REVIEW", other_id)


def test_an_oversized_request_body_is_refused_before_parsing(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "evidence_max_bytes", 20_000)
    with TestClient(app) as client:
        _, tech, order_id = _order_in_progress(client)
        # Larger than 10 photos at the limit plus the form overhead: refused by its
        # Content-Length before the parts are parsed (the invalid stage is never seen).
        res = _upload(client, tech, order_id, "DURING", _files(bytes([0xFF, 0xD8, 0xFF]) + b"0" * 400_000))
        assert res.status_code == 413, res.text


def test_report_dataset_never_exposes_the_storage_path() -> None:
    from app.services.reports import ReportService

    with TestClient(app) as client:
        _, tech, order_id = _order_in_progress(client)
        _upload(client, tech, order_id, "BEFORE", _files(_jpeg(320, 240)))
    source = Path(ReportService.__module__.replace(".", "/") + ".py").read_text(encoding="utf-8")
    assert "Ruta de archivo" not in source
    assert '"file_path": e.file_path' not in source
