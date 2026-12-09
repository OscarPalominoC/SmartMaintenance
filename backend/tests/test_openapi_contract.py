"""C-11: the API contract is versioned. Changing it without updating the baseline (and
frontend/src/types/domain.ts in the same commit) fails the suite and CI."""

import json
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.main import app
from scripts.export_openapi import BASELINE, contract_drift, current_contract

PROBLEM_JSON = "application/problem+json"


def test_the_api_matches_the_committed_contract() -> None:
    assert BASELINE.is_file(), "missing openapi-baseline.json: run python scripts/export_openapi.py --write"
    baseline = json.loads(BASELINE.read_text(encoding="utf-8"))
    drift = contract_drift(baseline, current_contract())
    assert not drift, (
        "The API contract changed. If it is intended, run `python scripts/export_openapi.py --write` "
        "and update frontend/src/types/domain.ts and services.ts in the same commit:\n" + "\n".join(drift)
    )


def test_the_drift_report_names_each_change() -> None:
    old = {
        "paths": {
            "/a": {"get": {"responses": {"200": {}}}},
            "/gone": {"delete": {"responses": {"204": {}}}},
        },
        "components": {"schemas": {"Item": {"properties": {"id": {"type": "integer"}}}, "Old": {}}},
    }
    new = {
        "paths": {
            "/a": {"get": {"responses": {"200": {}, "404": {}}}},
            "/new": {"post": {"responses": {"201": {}}}},
        },
        "components": {
            "schemas": {"Item": {"properties": {"id": {"type": "integer"}, "name": {"type": "string"}}}, "Fresh": {}}
        },
    }
    drift = contract_drift(old, new)
    assert "- removed DELETE /gone" in drift
    assert "+ added POST /new" in drift
    assert "~ changed GET /a" in drift
    assert "- removed schema Old" in drift
    assert "+ added schema Fresh" in drift
    assert "~ changed schema Item" in drift
    assert contract_drift(old, old) == []


def test_errors_are_documented_as_problem_details() -> None:
    spec = app.openapi()
    schemas = spec["components"]["schemas"]
    assert {"type", "title", "status", "detail", "instance", "request_id"} <= set(schemas["ProblemDetail"]["properties"])
    assert "HTTPValidationError" not in schemas
    responses = spec["paths"]["/api/v1/incidents/{incident_id}"]["get"]["responses"]
    for code in ("401", "403", "404", "422"):
        content = responses[code]["content"]
        assert list(content) == [PROBLEM_JSON], code
        assert content[PROBLEM_JSON]["schema"]["$ref"].endswith("/ProblemDetail")
    assert list(responses["200"]["content"]) == ["application/json"]


def _crashing_app() -> FastAPI:
    from app.core.problems import register_problem_handlers

    local = FastAPI()
    register_problem_handlers(local)

    @local.get("/boom")
    async def boom() -> None:
        raise RuntimeError("visible traceback")

    return local


def test_unhandled_errors_reach_the_tests_in_the_test_environment() -> None:
    with TestClient(_crashing_app()) as client, pytest.raises(RuntimeError, match="visible traceback"):
        client.get("/boom")
    # Tests that check the 500 itself opt out, and still get the problem detail.
    with TestClient(_crashing_app(), raise_server_exceptions=False) as client:
        res = client.get("/boom")
        assert res.status_code == 500
        assert res.headers["content-type"].startswith(PROBLEM_JSON)


def test_outside_tests_an_unhandled_error_is_only_a_500(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.core.problems.reraise_unhandled_errors", lambda: False)
    with TestClient(_crashing_app()) as client:
        res = client.get("/boom")
        assert res.status_code == 500
        assert "visible traceback" not in res.text


def test_the_export_is_deterministic(tmp_path: Path) -> None:
    from scripts.export_openapi import render

    assert render(current_contract()) == render(current_contract())
    assert render({"b": 1, "a": "ñ"}) == '{\n  "a": "ñ",\n  "b": 1\n}\n'
