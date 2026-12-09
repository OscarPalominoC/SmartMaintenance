"""Final review: incidents took a free-text "photo" (any URL or data URI) that was stored
unchecked and shown nowhere. Since C-15 the server never accepts external image URLs, so
the field is gone from the create and update payloads (422 when sent)."""

import pytest
from fastapi.testclient import TestClient
from test_work_order_review import (  # tenant with every role (C-27)
    Tenant,
    clean_database,  # noqa: F401  (autouse: fresh schema per test)
)

from app.main import app

API = "/api/v1"


@pytest.mark.parametrize("photo", ["https://tracker.example.com/pixel.png", "data:image/png;base64,iVBORw0KGgo="])
def test_an_incident_never_takes_a_photo_url(photo: str) -> None:
    with TestClient(app) as client:
        t = Tenant(client)
        eq = client.post(f"{API}/equipment", headers=t.owner, json={"code": "INC-PH", "name": "Press"}).json()["id"]
        body = {"equipment_id": eq, "urgency": "HIGH", "description": "Leak"}
        assert client.post(f"{API}/incidents", headers=t.h["OPERATOR"], json={**body, "photo": photo}).status_code == 422
        created = client.post(f"{API}/incidents", headers=t.h["OPERATOR"], json=body)
        assert created.status_code == 201, created.text
        incident_id = created.json()["id"]
        res = client.patch(f"{API}/incidents/{incident_id}", headers=t.owner, json={"photo": photo})
        assert res.status_code == 422
        assert client.get(f"{API}/incidents/{incident_id}", headers=t.owner).json().get("photo") is None
