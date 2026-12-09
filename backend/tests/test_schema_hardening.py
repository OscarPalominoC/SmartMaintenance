"""C-19 (part 2): schema rules deferred from C-03, C-07, C-08 and C-09."""

import asyncio

import pytest
from fastapi.testclient import TestClient
from pydantic import BaseModel, ValidationError
from sqlalchemy import inspect as sa_inspect

from app import models, schemas
from app.database.base import Base
from app.database.session import engine
from app.main import app
from app.services.auth import COMPANY_TAKEN_DETAIL

PASSWORD = "Password123*"


async def _reset_database() -> None:
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)


@pytest.fixture(autouse=True)
def clean_database() -> None:
    asyncio.run(_reset_database())


def _register(client: TestClient, tag: str, name: str | None = None, nit: str | None = "auto") -> dict[str, str]:
    company: dict[str, str | None] = {"name": name or f"Company {tag}"}
    if nit is not None:
        company["nit"] = f"NIT-{tag}" if nit == "auto" else nit
    res = client.post(
        "/api/v1/auth/register",
        json={"company": company, "first_name": "Olga", "email": f"owner-{tag}@hardening.co", "password": PASSWORD},
    )
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _register_status(client: TestClient, tag: str, company: dict[str, str]) -> tuple[int, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={"company": company, "first_name": "Olga", "email": f"owner-{tag}@hardening.co", "password": PASSWORD},
    )
    return res.status_code, res.json().get("detail", "")


def _user(client: TestClient, owner: dict[str, str], email: str, role_code: str) -> tuple[int, dict[str, str]]:
    roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
    created = client.post(
        "/api/v1/users",
        headers=owner,
        json={"first_name": "Ana", "email": email, "password": PASSWORD, "role_id": roles[role_code]},
    )
    assert created.status_code == 201, created.text
    token = client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD}).json()["access_token"]
    return created.json()["id"], {"Authorization": f"Bearer {token}"}


def _equipment(client: TestClient, owner: dict[str, str], code: str = "EQ-1") -> int:
    res = client.post("/api/v1/equipment", headers=owner, json={"code": code, "name": "Pump"})
    assert res.status_code == 201, res.text
    return int(res.json()["id"])


# --- C-03: company name and NIT are unique -------------------------------------


def test_a_company_name_is_unique_ignoring_case() -> None:
    with TestClient(app) as client:
        _register(client, "a", name="Acme Industrial")
        status, detail = _register_status(client, "b", {"name": "ACME industrial", "nit": "OTHER-NIT"})
        assert (status, detail) == (409, COMPANY_TAKEN_DETAIL)


def test_a_company_nit_is_unique() -> None:
    with TestClient(app) as client:
        _register(client, "a", nit="900123456-7")
        status, detail = _register_status(client, "b", {"name": "Other SAS", "nit": "900123456-7"})
        assert (status, detail) == (409, COMPANY_TAKEN_DETAIL)


def test_companies_without_nit_can_coexist() -> None:
    with TestClient(app) as client:
        _register(client, "a", nit=None)
        _register(client, "b", nit=None)
        _register(client, "c", nit="  ")  # blank NIT is stored as no NIT


def test_renaming_a_company_to_an_existing_name_is_a_conflict() -> None:
    with TestClient(app) as client:
        _register(client, "a", name="First SAS")
        second = _register(client, "b", name="Second SAS")
        res = client.patch("/api/v1/companies/me", headers=second, json={"name": "first sas"})
        assert res.status_code == 409, res.text


# --- C-07: maintenance types belong to a company (or are global) -------------------


def test_each_company_sees_the_global_types_and_only_its_own() -> None:
    with TestClient(app) as client:
        a, b = _register(client, "a"), _register(client, "b")
        created = client.post("/api/v1/maintenance/types", headers=a, json={"code": "LUBE", "name": "Lubrication"})
        assert created.status_code == 201, created.text
        assert created.json()["company_id"] is not None
        codes_a = {t["code"] for t in client.get("/api/v1/maintenance/types", headers=a).json()}
        codes_b = {t["code"] for t in client.get("/api/v1/maintenance/types", headers=b).json()}
        assert {"PREVENTIVE", "CORRECTIVE", "SCHEDULED", "LUBE"} <= codes_a
        assert "LUBE" not in codes_b
        assert {"PREVENTIVE", "CORRECTIVE", "SCHEDULED"} <= codes_b


def test_two_companies_can_use_the_same_type_code() -> None:
    with TestClient(app) as client:
        a, b = _register(client, "a"), _register(client, "b")
        for headers in (a, b):
            res = client.post("/api/v1/maintenance/types", headers=headers, json={"code": "LUBE", "name": "Lube"})
            assert res.status_code == 201, res.text
        again = client.post("/api/v1/maintenance/types", headers=a, json={"code": "LUBE", "name": "Lube"})
        assert again.status_code == 409


def test_a_company_type_cannot_shadow_a_global_code() -> None:
    with TestClient(app) as client:
        a = _register(client, "a")
        res = client.post("/api/v1/maintenance/types", headers=a, json={"code": "PREVENTIVE", "name": "Mine"})
        assert res.status_code == 409


def test_creating_a_type_requires_maintenance_write() -> None:
    with TestClient(app) as client:
        owner = _register(client, "a")
        assert client.post("/api/v1/maintenance/types", json={"code": "X", "name": "X"}).status_code == 401
        _, operator = _user(client, owner, "op@hardening.co", "OPERATOR")
        res = client.post("/api/v1/maintenance/types", headers=operator, json={"code": "X", "name": "X"})
        assert res.status_code == 403
        assert client.post("/api/v1/maintenance/types", headers=owner, json={"code": ""}).status_code == 422


def test_another_company_type_cannot_be_used() -> None:
    with TestClient(app) as client:
        a, b = _register(client, "a"), _register(client, "b")
        foreign = client.post("/api/v1/maintenance/types", headers=b, json={"code": "B-ONLY", "name": "B"}).json()
        equipment_id = _equipment(client, a)
        order = client.post(
            "/api/v1/work-orders", headers=a, json={"equipment_id": equipment_id, "maintenance_type_id": foreign["id"]}
        )
        assert order.status_code == 404, order.text
        plan = client.post(
            "/api/v1/maintenance/plans",
            headers=a,
            json={"equipment_id": equipment_id, "maintenance_type_id": foreign["id"], "frequency_days": 30},
        )
        assert plan.status_code == 404, plan.text
        own_or_global = client.get("/api/v1/maintenance/types", headers=a).json()[0]["id"]
        ok = client.post(
            "/api/v1/work-orders", headers=a, json={"equipment_id": equipment_id, "maintenance_type_id": own_or_global}
        )
        assert ok.status_code == 201, ok.text


# --- C-08: a user with history is deactivated, never deleted ---------------------


def test_a_user_without_history_can_be_deleted() -> None:
    with TestClient(app) as client:
        owner = _register(client, "a")
        roles = {r["code"]: r["id"] for r in client.get("/api/v1/roles", headers=owner).json()}
        created = client.post(
            "/api/v1/users",
            headers=owner,
            json={"first_name": "New", "email": "new@hardening.co", "password": PASSWORD, "role_id": roles["OPERATOR"]},
        ).json()
        assert client.delete(f"/api/v1/users/{created['id']}", headers=owner).status_code == 204


def test_a_user_with_history_is_kept_and_must_be_deactivated() -> None:
    with TestClient(app) as client:
        owner = _register(client, "a")
        technician_id, _ = _user(client, owner, "tech@hardening.co", "FIELD_TECHNICIAN")
        equipment_id = _equipment(client, owner)
        order = client.post(
            "/api/v1/work-orders", headers=owner, json={"equipment_id": equipment_id, "technician_id": technician_id}
        )
        assert order.status_code == 201, order.text
        res = client.delete(f"/api/v1/users/{technician_id}", headers=owner)
        assert res.status_code == 409, res.text
        assert "deactivate" in res.json()["detail"].lower()
        assert client.get(f"/api/v1/users/{technician_id}", headers=owner).status_code == 200
        assert client.patch(f"/api/v1/users/{technician_id}/deactivate", headers=owner).status_code == 200


# --- C-09: explicit null on a NOT NULL column is a 422, never a 500 ---------------

_UPDATE_MODELS: list[tuple[type[BaseModel], type[Base]]] = [
    (schemas.CompanyUpdate, models.Company),
    (schemas.UserUpdate, models.User),
    (schemas.RoleUpdate, models.Role),
    (schemas.CategoryUpdate, models.Category),
    (schemas.EquipmentUpdate, models.Equipment),
    (schemas.TechnicalSpecUpdate, models.TechnicalSpec),
    (schemas.MaintenancePlanUpdate, models.MaintenancePlan),
    (schemas.MaintenanceCalendarUpdate, models.MaintenanceCalendar),
    (schemas.WorkOrderUpdate, models.WorkOrder),
    (schemas.ActivityUpdate, models.WorkOrderActivity),
    (schemas.IncidentUpdate, models.Incident),
    (schemas.NotificationUpdate, models.Notification),
]


def _cases() -> list[tuple[type[BaseModel], str, bool]]:
    cases = []
    for schema, model in _UPDATE_MODELS:
        columns = sa_inspect(model).column_attrs
        for field in schema.model_fields:
            if field in columns:
                nullable = all(column.nullable for column in columns[field].columns)
                cases.append((schema, field, nullable))
    return cases


@pytest.mark.parametrize(("schema", "field", "nullable"), _cases(), ids=lambda v: getattr(v, "__name__", str(v)))
def test_null_is_accepted_only_for_nullable_columns(schema: type[BaseModel], field: str, nullable: bool) -> None:
    if nullable:
        schema.model_validate({field: None})
    else:
        with pytest.raises(ValidationError, match="null"):
            schema.model_validate({field: None})


def test_an_omitted_field_is_still_fine() -> None:
    assert schemas.UserUpdate.model_validate({}).model_dump(exclude_unset=True) == {}


def test_a_null_first_name_is_a_422_over_http() -> None:
    with TestClient(app) as client:
        owner = _register(client, "a")
        user_id, _ = _user(client, owner, "x@hardening.co", "OPERATOR")
        res = client.patch(f"/api/v1/users/{user_id}", headers=owner, json={"first_name": None})
        assert res.status_code == 422, res.text
        assert client.patch(f"/api/v1/users/{user_id}", headers=owner, json={"last_name": None}).status_code == 200


def test_a_foreign_key_failure_on_delete_is_a_409_not_a_500(monkeypatch: pytest.MonkeyPatch) -> None:
    """A reference has_history does not know about (or a race): PostgreSQL rejects the DELETE."""
    from sqlalchemy.exc import IntegrityError

    from app.repositories.users import UserRepository

    async def no_history(self: UserRepository, user_id: int) -> bool:
        return False

    async def fk_violation(self: UserRepository, entity: object) -> None:
        raise IntegrityError("DELETE FROM usuarios", {}, Exception("violates foreign key constraint"))

    with TestClient(app) as client:
        owner = _register(client, "a")
        user_id, _ = _user(client, owner, "fk@hardening.co", "OPERATOR")
        monkeypatch.setattr(UserRepository, "has_history", no_history)
        monkeypatch.setattr(UserRepository, "delete", fk_violation)
        res = client.delete(f"/api/v1/users/{user_id}", headers=owner)
        assert res.status_code == 409, res.text


def test_padded_company_names_are_still_duplicates() -> None:
    with TestClient(app) as client:
        _register(client, "a", name="Acme")
        status, _ = _register_status(client, "b", {"name": "  ACME ", "nit": "N-2"})
        assert status == 409


def test_a_type_code_cannot_shadow_a_global_code_in_another_case() -> None:
    with TestClient(app) as client:
        a = _register(client, "a")
        res = client.post("/api/v1/maintenance/types", headers=a, json={"code": "preventive", "name": "Mine"})
        assert res.status_code == 409


def test_type_codes_are_stored_normalized() -> None:
    with TestClient(app) as client:
        a = _register(client, "a")
        first = client.post("/api/v1/maintenance/types", headers=a, json={"code": " lube ", "name": "Lube"})
        assert first.status_code == 201 and first.json()["code"] == "LUBE"
        assert client.post("/api/v1/maintenance/types", headers=a, json={"code": "Lube", "name": "L"}).status_code == 409
