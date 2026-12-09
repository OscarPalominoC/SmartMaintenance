"""C-09: request DTOs reject unknown fields (extra="forbid")."""

import uuid
from typing import Any

from fastapi.testclient import TestClient

from app.main import app


def _request_schemas() -> set[str]:
    """Every component schema reachable from a JSON request body, nested ones included."""
    spec = app.openapi()
    components: dict[str, Any] = spec["components"]["schemas"]
    pending: list[str] = []
    for path in spec["paths"].values():
        for operation in path.values():
            body = operation.get("requestBody", {}).get("content", {}).get("application/json")
            if body and "$ref" in body["schema"]:
                pending.append(body["schema"]["$ref"].rsplit("/", 1)[-1])
    seen: set[str] = set()
    while pending:
        name = pending.pop()
        if name in seen:
            continue
        seen.add(name)
        stack: list[Any] = [components[name]]
        while stack:
            node = stack.pop()
            if isinstance(node, dict):
                ref = node.get("$ref")
                if isinstance(ref, str):
                    pending.append(ref.rsplit("/", 1)[-1])
                stack.extend(node.values())
            elif isinstance(node, list):
                stack.extend(node)
    return seen


def test_every_json_request_body_forbids_unknown_fields() -> None:
    components = app.openapi()["components"]["schemas"]
    schemas = _request_schemas()
    assert len(schemas) > 20
    lenient = sorted(
        name for name in schemas
        if components[name].get("type") == "object" and components[name].get("additionalProperties") is not False
    )
    assert lenient == []


def _owner(client: TestClient) -> dict[str, str]:
    suffix = uuid.uuid4().hex[:8]
    res = client.post(
        "/api/v1/auth/register",
        json={
            "company": {"name": f"Strict {suffix}", "nit": f"NIT-S-{suffix}"},
            "first_name": "Sara",
            "last_name": "Strict",
            "email": f"strict-{suffix}@example.com",
            "password": "Password123*",
        },
    )
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_an_unknown_field_is_a_422_and_changes_nothing() -> None:
    with TestClient(app) as client:
        owner = _owner(client)
        res = client.post(
            "/api/v1/equipment", headers=owner, json={"name": "Bomba", "code": "EQ-STRICT", "company_id": 999}
        )
        assert res.status_code == 422, res.text
        codes = [e["code"] for e in client.get("/api/v1/equipment", headers=owner).json()["data"]]
        assert "EQ-STRICT" not in codes


def test_an_unknown_nested_field_on_register_is_a_422() -> None:
    with TestClient(app) as client:
        res = client.post(
            "/api/v1/auth/register",
            json={
                "company": {"name": "Nested SAS", "nit": "NIT-X-NESTED", "plan": "enterprise"},
                "first_name": "A",
                "last_name": "B",
                "email": f"nested-{uuid.uuid4().hex[:6]}@example.com",
                "password": "Password123*",
            },
        )
        assert res.status_code == 422, res.text
        assert any(e["type"] == "extra_forbidden" for e in res.json()["detail"]), res.text


def test_a_valid_payload_still_works() -> None:
    with TestClient(app) as client:
        owner = _owner(client)
        res = client.post("/api/v1/equipment", headers=owner, json={"name": "Bomba", "code": "EQ-OK"})
        assert res.status_code == 201, res.text


def test_repeated_or_unknown_permission_ids_are_a_422() -> None:
    with TestClient(app) as client:
        owner = _owner(client)
        role_id = client.post("/api/v1/roles", headers=owner, json={"name": "Dup", "code": "DUP"}).json()["id"]
        pid = client.get("/api/v1/permissions", headers=owner).json()[0]["id"]
        url = f"/api/v1/roles/{role_id}/permissions"
        assert client.post(url, headers=owner, json={"permission_ids": [pid, pid]}).status_code == 422
        assert client.post(url, headers=owner, json={"permission_ids": [pid, 999999]}).status_code == 422
        assert client.post(url, headers=owner, json={"permission_ids": [pid]}).status_code == 200


def test_repeated_role_ids_are_a_422() -> None:
    with TestClient(app) as client:
        owner = _owner(client)
        roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
        rid = roles["OPERATOR"]
        res = client.post(
            "/api/v1/users",
            headers=owner,
            json={"first_name": "R", "last_name": "D", "email": f"rd-{uuid.uuid4().hex[:6]}@example.com",
                  "password": "Password123*", "role_ids": [rid, rid]},
        )
        assert res.status_code == 422, res.text
