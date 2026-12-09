"""Deployment tests: health probes, SPA static serving and environment configuration (C-20)."""

import asyncio
from pathlib import Path

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.spa import register_spa
from app.database.base import Base
from app.database.session import engine
from app.main import app


async def _reset_database() -> None:
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)


INDEX_HTML = "<!doctype html><html><body><div id='root'>SPA</div></body></html>"


# --- Health probes ---------------------------------------------------------


def test_health_live_returns_ok() -> None:
    with TestClient(app) as client:
        response = client.get("/health/live")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_health_ready_checks_database() -> None:
    with TestClient(app) as client:
        response = client.get("/health/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_legacy_health_endpoint_still_available() -> None:
    with TestClient(app) as client:
        assert client.get("/health").status_code == 200


# --- SPA static serving ----------------------------------------------------


@pytest.fixture
def static_dir(tmp_path: Path) -> Path:
    dist = tmp_path / "static"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text(INDEX_HTML, encoding="utf-8")
    (dist / "assets" / "app.js").write_text("console.log('app');", encoding="utf-8")
    (dist / "favicon.svg").write_text("<svg></svg>", encoding="utf-8")
    (tmp_path / "secret.txt").write_text("TOP-SECRET", encoding="utf-8")
    return dist


@pytest.fixture
def spa_client(static_dir: Path) -> TestClient:
    spa_app = FastAPI()

    @spa_app.get("/api/v1/ping")
    async def ping() -> dict[str, str]:
        return {"pong": "ok"}

    @spa_app.post("/api/v1/items", status_code=201)
    async def create_item() -> dict[str, str]:
        return {"created": "ok"}

    @spa_app.get("/api/v1/missing-resource")
    async def missing_resource() -> dict[str, str]:
        raise HTTPException(status_code=404, detail="Equipment not found")

    register_spa(spa_app, static_dir)
    return TestClient(spa_app)


def test_root_serves_index_html(spa_client: TestClient) -> None:
    response = spa_client.get("/")
    assert response.status_code == 200
    assert "id='root'" in response.text
    assert response.headers["content-type"].startswith("text/html")


def test_deep_link_falls_back_to_index_html(spa_client: TestClient) -> None:
    response = spa_client.get("/work-orders/15")
    assert response.status_code == 200
    assert "id='root'" in response.text


def test_hashed_assets_are_served(spa_client: TestClient) -> None:
    response = spa_client.get("/assets/app.js")
    assert response.status_code == 200
    assert "console.log" in response.text


def test_root_level_static_file_is_served(spa_client: TestClient) -> None:
    response = spa_client.get("/favicon.svg")
    assert response.status_code == 200
    assert response.text == "<svg></svg>"


def test_head_requests_are_supported_for_uptime_monitors(spa_client: TestClient) -> None:
    assert spa_client.head("/").status_code == 200
    assert spa_client.head("/assets/app.js").status_code == 200


def test_missing_asset_returns_404_not_index(spa_client: TestClient) -> None:
    assert spa_client.get("/assets/missing.js").status_code == 404


def test_api_routes_keep_priority(spa_client: TestClient) -> None:
    assert spa_client.get("/api/v1/ping").json() == {"pong": "ok"}


def test_unknown_api_route_returns_json_404_not_index(spa_client: TestClient) -> None:
    response = spa_client.get("/api/v1/does-not-exist")
    assert response.status_code == 404
    # RFC 7807 since C-10 (still JSON, never the SPA index).
    assert response.headers["content-type"].startswith("application/problem+json")


def test_path_traversal_does_not_leak_files(spa_client: TestClient) -> None:
    response = spa_client.get("/%2e%2e/secret.txt")
    assert "TOP-SECRET" not in response.text


def test_assets_served_behind_proxy_with_root_path(static_dir: Path) -> None:
    """Reverse proxy strips /smartmaintenance and the app runs with ROOT_PATH=/smartmaintenance."""
    spa_app = FastAPI(root_path="/smartmaintenance")
    register_spa(spa_app, static_dir)
    client = TestClient(spa_app, root_path="/smartmaintenance")
    response = client.get("/assets/app.js")
    assert response.status_code == 200
    assert "console.log" in response.text
    assert "id='root'" in client.get("/work-orders").text


def test_api_trailing_slash_redirects_instead_of_404(spa_client: TestClient) -> None:
    """Code review: the catch-all must not swallow FastAPI's slash redirect."""
    response = spa_client.get("/api/v1/ping/", follow_redirects=False)
    assert response.status_code == 307
    assert response.headers["location"].endswith("/api/v1/ping")


def test_backend_prefixes_match_whole_segments(spa_client: TestClient) -> None:
    """Code review: /docs-center is a SPA route; bare /api is a backend 404."""
    assert "id='root'" in spa_client.get("/docs-center").text
    assert "id='root'" in spa_client.get("/health-dashboard").text
    bare_api = spa_client.get("/api")
    assert bare_api.status_code == 404
    assert bare_api.headers["content-type"].startswith("application/problem+json")


def test_unknown_api_path_with_other_methods_returns_404(spa_client: TestClient) -> None:
    """Code review #2: POST/DELETE to an unknown API path must be 404, not 405."""
    assert spa_client.post("/api/v1/does-not-exist").status_code == 404
    assert spa_client.delete("/api/v1/does-not-exist").status_code == 404


def test_post_with_trailing_slash_is_redirected(spa_client: TestClient) -> None:
    """Code review #2: FastAPI's redirect_slashes must keep working for every method."""
    response = spa_client.post("/api/v1/items/", follow_redirects=False)
    assert response.status_code == 307
    assert response.headers["location"].endswith("/api/v1/items")


def test_wrong_method_on_existing_route_keeps_405(spa_client: TestClient) -> None:
    assert spa_client.get("/api/v1/items").status_code == 405


def test_api_404_raised_by_endpoint_keeps_its_detail(spa_client: TestClient) -> None:
    response = spa_client.get("/api/v1/missing-resource")
    assert response.status_code == 404
    # The endpoint detail is kept inside the RFC 7807 body (C-10).
    assert response.json()["detail"] == "Equipment not found"
    assert response.json()["status"] == 404


def test_non_get_request_to_spa_route_is_not_answered_with_html(spa_client: TestClient) -> None:
    response = spa_client.post("/work-orders")
    assert response.status_code in {404, 405}
    assert "id='root'" not in response.text


def test_root_path_is_stripped_only_on_segment_boundary(tmp_path: Path) -> None:
    """Code review #3: ROOT_PATH=/sm must not cut '/smart-report.png' into 'art-report.png'."""
    dist = tmp_path / "static"
    dist.mkdir()
    (dist / "index.html").write_text(INDEX_HTML, encoding="utf-8")
    (dist / "smart-report.png").write_bytes(b"PNGDATA")
    spa_app = FastAPI(root_path="/sm")
    register_spa(spa_app, dist)
    client = TestClient(spa_app, root_path="/sm")
    response = client.get("/smart-report.png")
    assert response.status_code == 200
    assert response.content == b"PNGDATA"


def test_missing_root_file_with_extension_is_404(spa_client: TestClient) -> None:
    """Code review #4: /favicon.ico or /robots.txt must not return index.html with 200."""
    assert spa_client.get("/favicon.ico").status_code == 404
    assert spa_client.get("/robots.txt").status_code == 404
    assert "id='root'" in spa_client.get("/work-orders/15").text  # routes without extension


def test_index_html_is_never_cached(spa_client: TestClient) -> None:
    """Code review #4: a cached index.html would point to bundles removed by a new deploy."""
    assert spa_client.get("/index.html").headers["cache-control"] == "no-cache"
    assert spa_client.get("/").headers["cache-control"] == "no-cache"


def test_register_spa_is_noop_without_build(tmp_path: Path) -> None:
    spa_app = FastAPI()
    register_spa(spa_app, tmp_path / "does-not-exist")
    assert TestClient(spa_app).get("/work-orders").status_code == 404


# --- Environment configuration --------------------------------------------


@pytest.fixture
def clean_settings_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """Code review #3: Settings tests must not depend on the developer's .env or env vars."""
    for var in ("CORS_ORIGINS", "ROOT_PATH", "STATIC_DIR"):
        monkeypatch.delenv(var, raising=False)


def test_cors_origins_are_read_from_environment(clean_settings_env: None) -> None:
    settings = Settings(
        _env_file=None, cors_origins="https://www.oscarpalomino.dev, http://localhost:3000"
    )
    assert settings.cors_origin_list == ["https://www.oscarpalomino.dev", "http://localhost:3000"]


def test_root_path_trailing_slash_is_normalized(clean_settings_env: None) -> None:
    """Code review #8: ROOT_PATH=/smartmaintenance/ must not produce '//' in URLs."""
    assert Settings(_env_file=None, root_path="/smartmaintenance/").root_path == "/smartmaintenance"
    assert Settings(_env_file=None, root_path="").root_path == ""


def test_root_path_gets_leading_slash(clean_settings_env: None) -> None:
    """Code review #4: ROOT_PATH=smartmaintenance would never match a request path."""
    assert Settings(_env_file=None, root_path="smartmaintenance").root_path == "/smartmaintenance"


def test_cors_origins_trailing_slash_is_removed(clean_settings_env: None) -> None:
    """Code review #4: the browser Origin header never ends with '/'."""
    settings = Settings(_env_file=None, cors_origins="https://www.oscarpalomino.dev/")
    assert settings.cors_origin_list == ["https://www.oscarpalomino.dev"]


def test_cors_wildcard_is_rejected_with_credentials(clean_settings_env: None) -> None:
    """Code review: '*' with allow_credentials would let any site make authenticated calls."""
    settings = Settings(_env_file=None, cors_origins="*, https://www.oscarpalomino.dev")
    assert settings.cors_origin_list == [
        "https://www.oscarpalomino.dev"
    ]


def test_health_endpoints_declare_response_model() -> None:
    schema = app.openapi()["paths"]["/health/ready"]["get"]["responses"]["200"]
    assert "$ref" in schema["content"]["application/json"]["schema"]


# --- Startup catalog seeding -----------------------------------------------


def _register_owner(client: TestClient, email: str) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "company": {"name": f"Seed {email}", "nit": f"NIT-{email}"},
            "first_name": "Seed",
            "last_name": "Owner",
            "email": email,
            "password": "Password123*",
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_default_maintenance_types_seeded_on_startup() -> None:
    """Code review: a fresh database must offer PREVENTIVE/CORRECTIVE/SCHEDULED."""
    asyncio.run(_reset_database())
    with TestClient(app) as client:
        headers = _register_owner(client, "seed1@example.com")
        codes = {t["code"] for t in client.get("/api/v1/maintenance/types", headers=headers).json()}
    assert {"PREVENTIVE", "CORRECTIVE", "SCHEDULED"} <= codes


def test_maintenance_type_seed_is_idempotent() -> None:
    asyncio.run(_reset_database())
    with TestClient(app):
        pass
    with TestClient(app) as client:  # second startup must not duplicate or fail
        headers = _register_owner(client, "seed2@example.com")
        codes = [t["code"] for t in client.get("/api/v1/maintenance/types", headers=headers).json()]
    assert codes.count("PREVENTIVE") == 1


def test_default_cors_origins_cover_local_dev_servers(clean_settings_env: None) -> None:
    assert "http://localhost:3000" in Settings(_env_file=None).cors_origin_list


def test_seed_tolerates_concurrent_insert(monkeypatch: pytest.MonkeyPatch) -> None:
    """Code review #3: two workers seeding at once must not crash startup on UNIQUE(codigo)."""
    from app.database.session import SessionLocal
    from app.repositories.maintenance import MaintenanceTypeRepository
    from app.services.maintenance import MaintenanceService

    async def scenario() -> list[str]:
        await _reset_database()
        async with SessionLocal() as session:
            await MaintenanceService(session).ensure_default_types()
            await session.commit()

        async def never_found(self: MaintenanceTypeRepository, code: str) -> None:
            return None  # simulates the race: the other worker inserted after our check

        monkeypatch.setattr(MaintenanceTypeRepository, "by_code", never_found)
        async with SessionLocal() as session:
            await MaintenanceService(session).ensure_default_types()
            await session.commit()
        monkeypatch.undo()
        async with SessionLocal() as session:
            return [t.code for t in await MaintenanceTypeRepository(session).list_all()]

    codes = asyncio.run(scenario())
    assert sorted(codes) == ["CORRECTIVE", "PREVENTIVE", "SCHEDULED"]


class _FakeOrig:
    def __init__(self, sqlstate: str) -> None:
        self.sqlstate = sqlstate


class _FakeDBAPIError(Exception):
    def __init__(self, sqlstate: str) -> None:
        super().__init__(sqlstate)
        self.orig = _FakeOrig(sqlstate)


@pytest.mark.parametrize(
    ("sqlstate", "expected"),
    [("42P01", True), ("42704", True), ("42501", False), ("55P03", False), (None, False)],
)
def test_only_missing_objects_are_silently_skipped(sqlstate: str | None, expected: bool) -> None:
    """Code review #3: permission/lock errors in legacy upgrades must not be hidden."""
    from app.main import is_missing_object_error

    assert is_missing_object_error(_FakeDBAPIError(sqlstate)) is expected  # type: ignore[arg-type]


def test_readiness_check_times_out_on_unresponsive_database() -> None:
    """Code review #4: a hung database must yield 'not ready' quickly, not block ~60 s."""
    import time

    from app.repositories.health import database_is_ready

    class HangingSession:
        async def execute(self, *_: object) -> None:
            await asyncio.sleep(30)

    start = time.monotonic()
    ready = asyncio.run(database_is_ready(HangingSession(), timeout_seconds=0.2))  # type: ignore[arg-type]
    assert ready is False
    assert time.monotonic() - start < 5


def test_the_test_suite_runs_in_the_test_environment() -> None:
    """conftest pins ENVIRONMENT=test so a shell with ENVIRONMENT=staging cannot break the suite."""
    from app.core.config import get_settings

    assert get_settings().environment == "test"
    assert not get_settings().is_production
