"""TDD integration tests for Real RBAC authorization and role management permissions."""

import asyncio

import pytest
from fastapi.testclient import TestClient

from app.database.base import Base
from app.database.session import engine
from app.main import app


async def reset_database() -> None:
    """Clear and recreate local test schema before each test."""
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)


@pytest.fixture(autouse=True)
def clean_database() -> None:
    """Provide isolated schema for each test."""
    asyncio.run(reset_database())


def register_owner(client: TestClient, email: str = "owner@empresa.com", company: str = "Industria A") -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "company": {"name": company, "nit": f"NIT-{email}"},
            "first_name": "Carlos",
            "last_name": "Gomez",
            "email": email,
            "password": "Password123*",
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def create_user_with_role(client: TestClient, owner_tokens: dict[str, str], email: str, role_code: str) -> tuple[dict, str]:
    """Helper to create a user assigned to a specific system role."""
    headers = {"Authorization": f"Bearer {owner_tokens['access_token']}"}
    roles_res = client.get("/api/v1/roles", headers=headers)
    assert roles_res.status_code == 200
    roles = roles_res.json()
    target_role = next((r for r in roles if r["code"] == role_code), None)
    assert target_role is not None, f"Role {role_code} not found"

    pwd = "Password123*"
    create_res = client.post(
        "/api/v1/users",
        headers=headers,
        json={
            "first_name": role_code.title(),
            "last_name": "User",
            "email": email,
            "password": pwd,
            "role_id": target_role["id"],
        },
    )
    assert create_res.status_code == 201, create_res.text
    user_data = create_res.json()

    # Login to get user's token
    login_res = client.post("/api/v1/auth/login", json={"email": email, "password": pwd})
    assert login_res.status_code == 200, login_res.text
    return user_data, login_res.json()["access_token"]


def test_owner_can_manage_roles_and_permissions() -> None:
    """OWNER must be able to create roles, list roles, update roles, and assign permissions."""
    with TestClient(app) as client:
        owner_tokens = register_owner(client)
        headers = {"Authorization": f"Bearer {owner_tokens['access_token']}"}

        # 1. List modules & permissions catalog
        mod_res = client.get("/api/v1/permissions/modules", headers=headers)
        assert mod_res.status_code == 200
        assert len(mod_res.json()) >= 6

        perm_res = client.get("/api/v1/permissions", headers=headers)
        assert perm_res.status_code == 200
        permissions = perm_res.json()
        assert len(permissions) >= 6

        # 2. Create custom role
        create_role_res = client.post(
            "/api/v1/roles",
            headers=headers,
            json={
                "code": "QUALITY_INSPECTOR",
                "name": "Inspector de Calidad",
                "description": "Control de calidad en planta",
            },
        )
        assert create_role_res.status_code == 201
        role_id = create_role_res.json()["id"]

        # 3. Assign permissions to role
        perm_ids = [p["id"] for p in permissions[:3]]
        assign_res = client.post(
            f"/api/v1/roles/{role_id}/permissions",
            headers=headers,
            json={"permission_ids": perm_ids},
        )
        assert assign_res.status_code == 200
        assigned = assign_res.json()
        assert len(assigned) == 3

        # 4. Update custom role
        patch_res = client.patch(
            f"/api/v1/roles/{role_id}",
            headers=headers,
            json={"name": "Inspector de Calidad Senior"},
        )
        assert patch_res.status_code == 200
        assert patch_res.json()["name"] == "Inspector de Calidad Senior"

        # 5. Delete custom role
        del_res = client.delete(f"/api/v1/roles/{role_id}", headers=headers)
        assert del_res.status_code == 204


def test_admin_cannot_create_or_modify_roles() -> None:
    """ADMIN is NOT an owner (ADMIN != OWNER) and must receive 403 when modifying roles."""
    with TestClient(app) as client:
        owner_tokens = register_owner(client)
        _, admin_token = create_user_with_role(client, owner_tokens, "admin@empresa.com", "ADMIN")
        admin_headers = {"Authorization": f"Bearer {admin_token}"}

        # 1. Attempt to create role -> 403
        create_res = client.post(
            "/api/v1/roles",
            headers=admin_headers,
            json={"code": "HACK_ROLE", "name": "Hack", "description": "Desc"},
        )
        assert create_res.status_code == 403

        # 2. Get existing role ID to test modification
        owner_headers = {"Authorization": f"Bearer {owner_tokens['access_token']}"}
        roles = client.get("/api/v1/roles", headers=owner_headers).json()
        target_role = roles[0]

        # 3. Attempt to update role -> 403
        patch_res = client.patch(
            f"/api/v1/roles/{target_role['id']}",
            headers=admin_headers,
            json={"name": "Modified Name"},
        )
        assert patch_res.status_code == 403

        # 4. Attempt to assign permissions -> 403
        perm_res = client.post(
            f"/api/v1/roles/{target_role['id']}/permissions",
            headers=admin_headers,
            json={"permission_ids": [1]},
        )
        assert perm_res.status_code == 403

        # 5. Attempt to delete role -> 403
        del_res = client.delete(f"/api/v1/roles/{target_role['id']}", headers=admin_headers)
        assert del_res.status_code == 403


def test_technician_permission_boundaries() -> None:
    """FIELD_TECHNICIAN cannot manage roles or manage personnel."""
    with TestClient(app) as client:
        owner_tokens = register_owner(client)
        _, tech_token = create_user_with_role(client, owner_tokens, "tech@empresa.com", "FIELD_TECHNICIAN")
        tech_headers = {"Authorization": f"Bearer {tech_token}"}

        # 1. Attempt to create role -> 403
        res = client.post(
            "/api/v1/roles",
            headers=tech_headers,
            json={"code": "TECH_ROLE", "name": "Tech", "description": "Desc"},
        )
        assert res.status_code == 403

        # 2. Attempt to create a user -> 403
        user_res = client.post(
            "/api/v1/users",
            headers=tech_headers,
            json={
                "first_name": "New",
                "email": "newuser@empresa.com",
                "password": "Password123*",
            },
        )
        assert user_res.status_code == 403


def test_auth_me_returns_permissions_map() -> None:
    """GET /auth/me returns user data with computed permissions."""
    with TestClient(app) as client:
        owner_tokens = register_owner(client)
        owner_headers = {"Authorization": f"Bearer {owner_tokens['access_token']}"}

        res = client.get("/api/v1/auth/me", headers=owner_headers)
        assert res.status_code == 200
        data = res.json()
        assert "is_owner" in data
        assert data["is_owner"] is True
        assert "permissions" in data
