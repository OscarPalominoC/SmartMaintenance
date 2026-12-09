"""C-06: report downloads through the common client (tenant isolation and contract)."""

import uuid

from fastapi.testclient import TestClient

from app.main import app


def _owner(client: TestClient) -> dict[str, str]:
    suffix = uuid.uuid4().hex[:8]
    response = client.post(
        "/api/v1/auth/register",
        json={
            "company": {"name": f"Reports {suffix}", "nit": f"NIT-D-{suffix}"},
            "first_name": "Rosa",
            "last_name": "Reports",
            "email": f"reports-{suffix}@example.com",
            "password": "Password123*",
        },
    )
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_download_of_another_companys_report_is_404() -> None:
    with TestClient(app) as client:
        company_a, company_b = _owner(client), _owner(client)
        report = client.post("/api/v1/reports", headers=company_a, json={"format": "CSV"})
        assert report.status_code == 201, report.text
        rid = report.json()["id"]
        assert client.get(f"/api/v1/reports/{rid}/download", headers=company_a).status_code == 200
        assert client.get(f"/api/v1/reports/{rid}/download", headers=company_b).status_code == 404


def test_download_requires_authentication() -> None:
    with TestClient(app) as client:
        assert client.get("/api/v1/reports/1/download").status_code == 401


def test_download_rejects_a_non_numeric_id() -> None:
    with TestClient(app) as client:
        assert client.get("/api/v1/reports/abc/download", headers=_owner(client)).status_code == 422


def test_download_sends_a_server_generated_attachment_name() -> None:
    with TestClient(app) as client:
        owner = _owner(client)
        rid = client.post("/api/v1/reports", headers=owner, json={"format": "PDF"}).json()["id"]
        response = client.get(f"/api/v1/reports/{rid}/download", headers=owner)
        disposition = response.headers["content-disposition"]
        assert disposition.startswith("attachment;")
        assert f"report_{rid}_" in disposition and disposition.rstrip('"').endswith(".pdf")


def test_cors_exposes_the_download_name() -> None:
    """C-06 review: a cross-origin SPA must be able to read Content-Disposition."""
    with TestClient(app) as client:
        response = client.get("/health/live", headers={"Origin": "http://localhost:5173"})
        exposed = response.headers.get("access-control-expose-headers", "")
        assert "content-disposition" in exposed.lower()


def test_download_is_403_for_a_role_without_reports_read() -> None:
    with TestClient(app) as client:
        owner = _owner(client)
        roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
        email = f"op-{uuid.uuid4().hex[:8]}@example.com"
        client.post("/api/v1/users", headers=owner, json={
            "first_name": "Omar", "last_name": "Operator", "email": email,
            "password": "Password123*", "role_id": roles["OPERATOR"]})
        token = client.post("/api/v1/auth/login", json={"email": email, "password": "Password123*"}).json()
        rid = client.post("/api/v1/reports", headers=owner, json={"format": "CSV"}).json()["id"]
        operator = {"Authorization": f"Bearer {token['access_token']}"}
        assert client.get(f"/api/v1/reports/{rid}/download", headers=operator).status_code == 403
