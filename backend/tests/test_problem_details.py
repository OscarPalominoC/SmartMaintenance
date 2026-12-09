"""C-10: RFC 7807 errors (keeping `detail`) and X-Request-ID correlation."""

import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app

PROBLEM = "application/problem+json"


def _owner(client: TestClient) -> dict[str, str]:
    suffix = uuid.uuid4().hex[:8]
    res = client.post(
        "/api/v1/auth/register",
        json={
            "company": {"name": f"Problem {suffix}", "nit": f"NIT-P-{suffix}"},
            "first_name": "Pia",
            "last_name": "Problem",
            "email": f"problem-{suffix}@example.com",
            "password": "Password123*",
        },
    )
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _assert_problem(res, status: int) -> dict:  # type: ignore[no-untyped-def]
    assert res.status_code == status, res.text
    assert res.headers["content-type"].startswith(PROBLEM)
    body = res.json()
    assert body["status"] == status
    assert body["title"]
    assert body["type"]
    assert body["instance"]
    assert body["request_id"] == res.headers["x-request-id"]
    assert "detail" in body
    return body


def test_404_is_a_problem_detail_that_keeps_detail() -> None:
    with TestClient(app) as client:
        res = client.get("/api/v1/equipment/999999", headers=_owner(client))
        body = _assert_problem(res, 404)
        assert isinstance(body["detail"], str) and body["detail"]
        assert body["instance"] == "/api/v1/equipment/999999"


def test_401_keeps_the_www_authenticate_header() -> None:
    with TestClient(app) as client:
        res = client.get("/api/v1/equipment")
        _assert_problem(res, 401)
        assert res.headers.get("www-authenticate") == "Bearer"


def test_422_is_sanitized_and_keeps_the_field_list_in_detail() -> None:
    with TestClient(app) as client:
        res = client.post(
            "/api/v1/equipment", headers=_owner(client), json={"name": "x" * 151, "code": "EQ-422", "secret": "s3cr3t"}
        )
        body = _assert_problem(res, 422)
        assert isinstance(body["detail"], list) and body["detail"]
        assert body["errors"] == body["detail"]
        for error in body["detail"]:
            assert set(error) == {"loc", "msg", "type"}
        assert "s3cr3t" not in res.text
        assert "x" * 151 not in res.text


def test_an_unhandled_error_is_a_generic_500_with_a_reference(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.services.equipment import EquipmentService

    async def boom(*_args: object, **_kwargs: object) -> None:
        raise RuntimeError("database password is hunter2")

    monkeypatch.setattr(EquipmentService, "page", boom, raising=False)
    monkeypatch.setattr(EquipmentService, "list_equipment", boom, raising=False)
    with TestClient(app, raise_server_exceptions=False) as client:
        res = client.get("/api/v1/equipment", headers=_owner(client))
        body = _assert_problem(res, 500)
        assert "hunter2" not in res.text
        assert "Traceback" not in res.text
        assert body["request_id"]


def test_success_responses_carry_a_generated_request_id() -> None:
    with TestClient(app) as client:
        res = client.get("/health/live")
        assert res.status_code == 200
        assert len(res.headers["x-request-id"]) >= 16


def test_a_client_request_id_is_never_trusted() -> None:
    """The id identifies audit entries: the server always generates its own (C-10)."""
    with TestClient(app) as client:
        res = client.get("/api/v1/equipment", headers={"X-Request-ID": "abc-123_DEF.456"})
        assert res.headers["x-request-id"] != "abc-123_DEF.456"
        assert res.json()["request_id"] == res.headers["x-request-id"]


def test_each_request_gets_a_distinct_id() -> None:
    with TestClient(app) as client:
        ids = {client.get("/health/live").headers["x-request-id"] for _ in range(5)}
        assert len(ids) == 5


def test_cors_exposes_the_request_id() -> None:
    with TestClient(app) as client:
        res = client.get("/health/live", headers={"Origin": "http://localhost:5173"})
        exposed = res.headers.get("access-control-expose-headers", "").lower()
        assert "x-request-id" in exposed


def test_audit_entries_record_the_request_id() -> None:
    with TestClient(app) as client:
        owner = _owner(client)
        rid = client.post("/api/v1/reports", headers=owner, json={"format": "CSV"}).json()["id"]
        res = client.get(f"/api/v1/reports/{rid}/download", headers={**owner, "X-Request-ID": "spoofed-1"})
        assert res.status_code == 200
        entries = [e for e in client.get("/api/v1/audit", headers=owner).json()["data"] if e["action"] == "DOWNLOAD"]
        assert entries[0]["request_id"] == res.headers["x-request-id"]
        assert entries[0]["request_id"] != "spoofed-1"


def _production_like_app(tmp_path):  # type: ignore[no-untyped-def]
    """Same order as main.py: problem handlers, CORS, request id, routes, then the SPA."""
    from fastapi import FastAPI, HTTPException
    from fastapi.middleware.cors import CORSMiddleware

    from app.core.problems import register_problem_handlers, register_request_id
    from app.core.spa import register_spa

    dist = tmp_path / "static"
    dist.mkdir()
    (dist / "index.html").write_text("<div id='root'></div>", encoding="utf-8")
    prod = FastAPI()
    register_problem_handlers(prod)
    prod.add_middleware(
        CORSMiddleware, allow_origins=["http://localhost:5173"], allow_methods=["*"], allow_headers=["*"],
        expose_headers=["X-Request-ID"],
    )
    register_request_id(prod)

    @prod.get("/api/v1/missing")
    async def missing() -> None:
        raise HTTPException(status_code=404, detail="Equipment not found")

    @prod.get("/api/v1/crash")
    async def crash() -> None:
        raise RuntimeError("secret internals")

    @prod.get("/api/v1/not-modified")
    async def not_modified() -> None:
        raise HTTPException(status_code=304)

    register_spa(prod, dist)
    return prod


def test_errors_stay_problem_details_when_the_spa_is_served(tmp_path) -> None:  # type: ignore[no-untyped-def]
    with TestClient(_production_like_app(tmp_path)) as client:
        body = _assert_problem(client.get("/api/v1/missing"), 404)
        assert body["detail"] == "Equipment not found"
        _assert_problem(client.post("/api/v1/unknown-route"), 404)
        assert "id='root'" in client.get("/work-orders/3").text


def test_an_unhandled_500_passes_through_cors(tmp_path) -> None:  # type: ignore[no-untyped-def]
    with TestClient(_production_like_app(tmp_path), raise_server_exceptions=False) as client:
        res = client.get("/api/v1/crash", headers={"Origin": "http://localhost:5173"})
        _assert_problem(res, 500)
        assert res.headers.get("access-control-allow-origin") == "http://localhost:5173"
        assert "secret internals" not in res.text


def test_a_status_without_body_gets_no_body(tmp_path) -> None:  # type: ignore[no-untyped-def]
    with TestClient(_production_like_app(tmp_path)) as client:
        res = client.get("/api/v1/not-modified")
        assert res.status_code == 304
        assert res.content == b""
        assert res.headers["x-request-id"]


def test_a_cors_preflight_also_carries_a_request_id() -> None:
    with TestClient(app) as client:
        res = client.options(
            "/api/v1/equipment",
            headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"},
        )
        assert res.headers.get("x-request-id")
