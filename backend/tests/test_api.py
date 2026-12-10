"""Comprehensive integration tests for all SmartMaintenance modules and endpoints."""

import asyncio
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from app.database.base import Base
from app.database.session import engine
from app.main import app
from tests.test_qa_signatures import SIGNED


async def reset_database() -> None:
    """Clear and recreate local test schema before each test."""
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)


@pytest.fixture(autouse=True)
def clean_database() -> None:
    """Provide isolated schema for each test."""
    asyncio.run(reset_database())


def register_user(
    client: TestClient, email: str = "owner@example.com", company_name: str = "Acme Maintenance"
) -> dict[str, str]:
    """Register tenant owner and return authentication tokens."""
    res = client.post(
        "/api/v1/auth/register",
        json={
            "company": {"name": company_name, "nit": f"NIT-{email}"},
            "first_name": "Admin",
            "last_name": "User",
            "email": email,
            "password": "SecurePassword123!",
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def get_headers(tokens: dict[str, str]) -> dict[str, str]:
    """Return bearer authorization header dict."""
    return {"Authorization": f"Bearer {tokens['access_token']}"}


# --- 1. Auth Module Tests ---


def test_auth_flow_and_me() -> None:
    """Test login, token refresh, logout and profile fetching."""
    with TestClient(app) as client:
        tokens = register_user(client, "auth@example.com", "Auth Company")
        headers = get_headers(tokens)

        # Profile /me
        me_res = client.get("/api/v1/auth/me", headers=headers)
        assert me_res.status_code == 200
        assert me_res.json()["email"] == "auth@example.com"
        assert me_res.json()["is_owner"] is True

        # Login
        login_res = client.post(
            "/api/v1/auth/login",
            json={"email": "auth@example.com", "password": "SecurePassword123!"},
        )
        assert login_res.status_code == 200
        assert "access_token" in login_res.json()

        # Refresh token
        ref_res = client.post(
            "/api/v1/auth/refresh",
            json={"refresh_token": tokens["refresh_token"]},
        )
        assert ref_res.status_code == 200
        assert "access_token" in ref_res.json()

        # Logout
        logout_res = client.post("/api/v1/auth/logout", headers=headers)
        assert logout_res.status_code == 200


def test_duplicate_email_conflict() -> None:
    """Duplicate email registration must return HTTP 409 Conflict."""
    with TestClient(app) as client:
        register_user(client, "dup@example.com", "Company A")
        res = client.post(
            "/api/v1/auth/register",
            json={
                "company": {"name": "Company B"},
                "first_name": "Other",
                "email": "dup@example.com",
                "password": "SecurePassword123!",
            },
        )
        assert res.status_code == 409


# --- 2. Company Module Tests ---


def test_company_get_and_update() -> None:
    """Test retrieving and updating tenant company info."""
    with TestClient(app) as client:
        tokens = register_user(client, "comp@example.com", "Original Name")
        headers = get_headers(tokens)

        res = client.get("/api/v1/companies/me", headers=headers)
        assert res.status_code == 200
        assert res.json()["name"] == "Original Name"

        patch_res = client.patch(
            "/api/v1/companies/me",
            headers=headers,
            json={"name": "Updated Name", "phone": "+1234567890", "logo": "data:image/png;base64,..."},
        )
        assert patch_res.status_code == 200
        assert patch_res.json()["name"] == "Updated Name"
        assert patch_res.json()["phone"] == "+1234567890"


# --- 3. Users Module Tests ---


def test_users_crud_and_password_change() -> None:
    """Test user creation, listing, updating, deactivation, and password change."""
    with TestClient(app) as client:
        tokens = register_user(client, "admin@example.com", "User Corp")
        headers = get_headers(tokens)

        # Create user
        new_user_res = client.post(
            "/api/v1/users",
            headers=headers,
            json={
                "first_name": "John",
                "last_name": "Doe",
                "email": "john@example.com",
                "password": "Password123!",
                "phone": "555-0199",
            },
        )
        assert new_user_res.status_code == 201
        user_id = new_user_res.json()["id"]

        # List users
        users_res = client.get("/api/v1/users", headers=headers)
        assert users_res.status_code == 200
        assert len(users_res.json()) >= 2

        # Update user
        update_res = client.patch(
            f"/api/v1/users/{user_id}",
            headers=headers,
            json={"first_name": "Johnny"},
        )
        assert update_res.status_code == 200
        assert update_res.json()["first_name"] == "Johnny"

        # Change own password
        pass_res = client.post(
            "/api/v1/users/me/password",
            headers=headers,
            json={"current_password": "SecurePassword123!", "new_password": "NewSecurePassword123!"},
        )
        assert pass_res.status_code == 200
        # Earlier tokens are cut off (C-04): continue with the fresh pair for this device.
        headers = {"Authorization": f"Bearer {pass_res.json()['access_token']}"}

        # Delete / deactivate user
        del_res = client.delete(f"/api/v1/users/{user_id}", headers=headers)
        assert del_res.status_code == 204


# --- 4. Roles & Permissions Tests ---


def test_roles_and_permissions() -> None:
    """Test listing modules, permissions, role creation, and permission assignment."""
    with TestClient(app) as client:
        tokens = register_user(client, "roles@example.com", "Role Corp")
        headers = get_headers(tokens)

        # List permissions
        perm_res = client.get("/api/v1/permissions", headers=headers)
        assert perm_res.status_code == 200

        # List default system roles
        roles_res = client.get("/api/v1/roles", headers=headers)
        assert roles_res.status_code == 200
        role_list = roles_res.json()
        assert len(role_list) >= 6

        # Try to delete system role (should fail)
        sys_role_id = next(r["id"] for r in role_list if r["system"])
        del_sys_res = client.delete(f"/api/v1/roles/{sys_role_id}", headers=headers)
        assert del_sys_res.status_code == 400

        # Create custom role
        custom_role = client.post(
            "/api/v1/roles",
            headers=headers,
            json={"code": "CUSTOM_INSPECTOR", "name": "Custom Inspector", "description": "Custom role"},
        )
        assert custom_role.status_code == 201
        c_role_id = custom_role.json()["id"]

        # Assign permissions
        assign_res = client.post(
            f"/api/v1/roles/{c_role_id}/permissions",
            headers=headers,
            json={"permission_ids": []},
        )
        assert assign_res.status_code == 200

        # Delete custom role
        del_custom = client.delete(f"/api/v1/roles/{c_role_id}", headers=headers)
        assert del_custom.status_code == 204


# --- 5. Category & Equipment Tests ---


def test_equipment_and_technical_specs() -> None:
    """Test Category CRUD, Equipment CRUD, status transitions and Technical Datasheet."""
    with TestClient(app) as client:
        tokens = register_user(client, "eq@example.com", "Equipment Corp")
        headers = get_headers(tokens)

        # Create category
        cat_res = client.post(
            "/api/v1/categories",
            headers=headers,
            json={"code": "ELEC", "name": "Electrical Systems"},
        )
        assert cat_res.status_code == 201
        cat_id = cat_res.json()["id"]

        # Create equipment
        eq_res = client.post(
            "/api/v1/equipment",
            headers=headers,
            json={
                "code": "GEN-01",
                "name": "Diesel Generator",
                "category_id": cat_id,
                "brand": "Caterpillar",
                "model": "CAT-2024",
                "status": "ACTIVE",
                "criticality": "HIGH",
            },
        )
        assert eq_res.status_code == 201
        eq_id = eq_res.json()["id"]

        # Update equipment status & criticality
        patch_eq = client.patch(
            f"/api/v1/equipment/{eq_id}",
            headers=headers,
            json={"status": "MAINTENANCE", "criticality": "HIGH"},
        )
        assert patch_eq.status_code == 200
        assert patch_eq.json()["status"] == "MAINTENANCE"

        # Technical datasheet (Ficha técnica) create/update & get
        spec_put = client.put(
            f"/api/v1/equipment/{eq_id}/spec",
            headers=headers,
            json={
                "manufacturer": "Caterpillar Inc",
                "power": "500kW",
                "voltage": "480V",
                "current": "600A",
            },
        )
        assert spec_put.status_code == 200
        assert spec_put.json()["power"] == "500kW"

        spec_get = client.get(f"/api/v1/equipment/{eq_id}/spec", headers=headers)
        assert spec_get.status_code == 200
        assert spec_get.json()["manufacturer"] == "Caterpillar Inc"


# --- 6. Maintenance Module Tests ---


def test_maintenance_types_plans_and_calendar() -> None:
    """Test Maintenance Types, Plans and Calendar scheduling."""
    with TestClient(app) as client:
        tokens = register_user(client, "maint@example.com", "Maintenance Corp")
        headers = get_headers(tokens)

        # Create equipment
        eq_res = client.post(
            "/api/v1/equipment",
            headers=headers,
            json={"code": "COMP-01", "name": "Air Compressor"},
        )
        eq_id = eq_res.json()["id"]

        # Create maintenance type
        mtype_res = client.post(
            "/api/v1/maintenance/types",
            headers=headers,
            json={"code": "PREVENTIVE", "name": "Preventive Maintenance"},
        )
        assert mtype_res.status_code in {201, 409}

        types = client.get("/api/v1/maintenance/types", headers=headers).json()
        mtype_id = types[0]["id"]

        # Create plan
        plan_res = client.post(
            "/api/v1/maintenance/plans",
            headers=headers,
            json={
                "equipment_id": eq_id,
                "maintenance_type_id": mtype_id,
                "frequency_days": 30,
                "description": "Monthly oil check",
            },
        )
        assert plan_res.status_code == 201
        plan_id = plan_res.json()["id"]

        # Schedule calendar
        cal_res = client.post(
            "/api/v1/maintenance/calendar",
            headers=headers,
            json={"plan_id": plan_id, "scheduled_date": str(datetime.now(UTC).date())},
        )
        assert cal_res.status_code == 201
        cal_id = cal_res.json()["id"]

        # Update calendar status
        patch_cal = client.patch(
            f"/api/v1/maintenance/calendar/{cal_id}",
            headers=headers,
            json={"status": "SKIPPED", "reason": "Equipo fuera de servicio por obra"},
        )
        # COMPLETED only comes from approving the work order (C-44); skipping needs a reason.
        assert patch_cal.status_code == 200
        assert patch_cal.json()["status"] == "SKIPPED"


# --- 7. Work Orders, Activities, Evidences & Signatures Tests ---


def test_work_orders_full_lifecycle() -> None:
    """Test Work Order creation, activities, evidences, and digital signatures."""
    with TestClient(app) as client:
        tokens = register_user(client, "wo@example.com", "Work Order Corp")
        headers = get_headers(tokens)

        # Create equipment
        eq_id = client.post(
            "/api/v1/equipment",
            headers=headers,
            json={"code": "PUMP-01", "name": "Hydraulic Pump"},
        ).json()["id"]

        # Create Work Order
        wo_res = client.post(
            "/api/v1/work-orders",
            headers=headers,
            json={
                "equipment_id": eq_id,
                "priority": "HIGH",
                "description": "Replace valve seal",
            },
        )
        assert wo_res.status_code == 201
        wo_id = wo_res.json()["id"]

        # Transition status
        in_prog = client.patch(
            f"/api/v1/work-orders/{wo_id}",
            headers=headers,
            json={"status": "IN_PROGRESS"},
        )
        assert in_prog.status_code == 200
        assert in_prog.json()["status"] == "IN_PROGRESS"

        # Checklist Activity
        act_res = client.post(
            f"/api/v1/work-orders/{wo_id}/activities",
            headers=headers,
            json={"description": "Inspect valve pressure"},
        )
        assert act_res.status_code == 201
        act_id = act_res.json()["id"]

        act_upd = client.patch(
            f"/api/v1/work-orders/{wo_id}/activities/{act_id}",
            headers=headers,
            json={"completed": True},
        )
        assert act_upd.status_code == 200
        assert act_upd.json()["completed"] is True

        # Evidence references in JSON are gone (C-15): photos are multipart uploads by the
        # assigned technician (see test_evidence_stages.py).
        ev_res = client.post(
            f"/api/v1/work-orders/{wo_id}/evidences",
            headers=headers,
            json={"file_path": "/uploads/photo1.jpg", "description": "New valve photo"},
        )
        assert ev_res.status_code == 422
        assert client.get(f"/api/v1/work-orders/{wo_id}/evidences", headers=headers).json() == []

        # Digital Signature
        sig_res = client.post(
            f"/api/v1/work-orders/{wo_id}/signatures",
            headers=headers,
            json={"type": "CLIENT", "signature": SIGNED, "signer_name": "Ana Ruiz", "signer_document": "CC 1020"},
        )
        # Signatures are taken on the assigned technician's device only (C-30).
        assert sig_res.status_code == 403

        # PATCH never completes a work order (C-27): only the review approval does.
        comp_res = client.patch(
            f"/api/v1/work-orders/{wo_id}",
            headers=headers,
            json={"status": "COMPLETED", "notes": "Job finished cleanly"},
        )
        assert comp_res.status_code == 409


# --- 8. Incidents Module Tests ---


def test_incidents_flow() -> None:
    """Test incident reporting and status resolution."""
    with TestClient(app) as client:
        tokens = register_user(client, "inc@example.com", "Incident Corp")
        headers = get_headers(tokens)

        eq_id = client.post(
            "/api/v1/equipment",
            headers=headers,
            json={"code": "MOTOR-01", "name": "Conveyor Motor"},
        ).json()["id"]

        inc_res = client.post(
            "/api/v1/incidents",
            headers=headers,
            json={
                "equipment_id": eq_id,
                "urgency": "HIGH",
                "description": "Overheating detected",
            },
        )
        assert inc_res.status_code == 201
        inc_id = inc_res.json()["id"]

        patch_inc = client.patch(
            f"/api/v1/incidents/{inc_id}",
            headers=headers,
            json={"status": "CLOSED"},
        )
        assert patch_inc.status_code == 200
        assert patch_inc.json()["status"] == "CLOSED"


# --- 9. Reports & Dashboard Tests ---


def test_reports_and_dashboard_stats() -> None:
    """Test report generation metadata and executive dashboard KPIs."""
    with TestClient(app) as client:
        tokens = register_user(client, "rep@example.com", "Report Corp")
        headers = get_headers(tokens)

        # Dashboard KPIs
        dash_res = client.get("/api/v1/reports/dashboard", headers=headers)
        assert dash_res.status_code == 200
        stats = dash_res.json()
        assert "total_equipment" in stats
        assert "open_work_orders" in stats

        # Generate report
        rep_res = client.post(
            "/api/v1/reports",
            headers=headers,
            json={"type": "EQUIPMENT_SUMMARY"},
        )
        assert rep_res.status_code == 201
        assert rep_res.json()["type"] == "EQUIPMENT_SUMMARY"


# --- 10. Audit Module Tests ---


def test_audit_logs_read_only() -> None:
    """Test read-only retrieval of system audit logs."""
    with TestClient(app) as client:
        tokens = register_user(client, "audit@example.com", "Audit Corp")
        headers = get_headers(tokens)

        audit_res = client.get("/api/v1/audit", headers=headers)
        assert audit_res.status_code == 200
        assert isinstance(audit_res.json()["data"], list)


def test_decommissioned_equipment_rules() -> None:
    """HU-003 / HU-005: DECOMMISSIONED assets cannot receive new work orders or maintenance plans."""
    with TestClient(app) as client:
        tokens = register_user(client, "decom@example.com", "Decom Corp")
        headers = get_headers(tokens)

        # Create equipment and retire it
        eq_res = client.post(
            "/api/v1/equipment",
            headers=headers,
            json={"code": "OLD-01", "name": "Old Generator", "status": "DECOMMISSIONED"},
        )
        assert eq_res.status_code == 201
        eq_id = eq_res.json()["id"]

        # Attempt to create work order (must be rejected 400)
        wo_res = client.post(
            "/api/v1/work-orders",
            headers=headers,
            json={"equipment_id": eq_id, "description": "Maintenance test"},
        )
        assert wo_res.status_code == 400
        assert "Decommissioned equipment" in wo_res.json()["detail"]

        # Attempt to create maintenance plan (must be rejected 400)
        mtype_res = client.post(
            "/api/v1/maintenance/types",
            headers=headers,
            json={"code": "PREV_DEC", "name": "Preventive"},
        )
        type_id = mtype_res.json()["id"]

        plan_res = client.post(
            "/api/v1/maintenance/plans",
            headers=headers,
            json={"equipment_id": eq_id, "maintenance_type_id": type_id, "frequency_days": 30},
        )
        assert plan_res.status_code == 400
        assert "Decommissioned equipment" in plan_res.json()["detail"]


def test_equipment_history_endpoint() -> None:
    """HU-004: Query complete intervention history for an asset."""
    with TestClient(app) as client:
        tokens = register_user(client, "hist@example.com", "History Corp")
        headers = get_headers(tokens)

        eq_id = client.post(
            "/api/v1/equipment",
            headers=headers,
            json={"code": "HIST-01", "name": "History Asset"},
        ).json()["id"]

        hist_res = client.get(f"/api/v1/equipment/{eq_id}/history", headers=headers)
        assert hist_res.status_code == 200
        data = hist_res.json()
        assert data["equipment"]["code"] == "HIST-01"
        assert "work_orders" in data
        assert "incidents" in data


def test_system_alerts_endpoint() -> None:
    """HU-008 & HU-009: In-app notification alerts for upcoming and overdue maintenance."""
    with TestClient(app) as client:
        tokens = register_user(client, "alert@example.com", "Alert Corp")
        headers = get_headers(tokens)

        alerts_res = client.get("/api/v1/alerts", headers=headers)
        assert alerts_res.status_code == 200
        assert isinstance(alerts_res.json(), list)


def test_automatic_audit_event_logging() -> None:
    """HU-001 / HU-018: Operations automatically populate the audit log table."""
    with TestClient(app) as client:
        tokens = register_user(client, "autolog@example.com", "AutoLog Corp")
        headers = get_headers(tokens)

        # Action: Login
        client.post(
            "/api/v1/auth/login",
            json={"email": "autolog@example.com", "password": "SecurePassword123!"},
        )

        # Action: Create equipment
        client.post(
            "/api/v1/equipment",
            headers=headers,
            json={"code": "AUDIT-01", "name": "Audited Asset"},
        )

        audit_res = client.get("/api/v1/audit", headers=headers)
        assert audit_res.status_code == 200
        logs = audit_res.json()["data"]
        assert len(logs) >= 2
        actions = {l["action"] for l in logs}
        assert "LOGIN" in actions or "INSERT" in actions


# --- 11. TDD: Report Download by Format ---


def test_report_generate_with_format_pdf() -> None:
    """TDD: POST /reports with format=PDF generates a report record with pdf file_path."""
    with TestClient(app) as client:
        tokens = register_user(client, "reppdf@example.com", "PDF Corp")
        headers = get_headers(tokens)

        rep_res = client.post(
            "/api/v1/reports",
            headers=headers,
            json={"type": "WORK_ORDERS_SUMMARY", "format": "PDF"},
        )
        assert rep_res.status_code == 201
        data = rep_res.json()
        assert data["type"] == "WORK_ORDERS_SUMMARY"
        assert data["format"] == "PDF"
        assert data["file_path"] is not None


def test_report_generate_with_format_xlsx() -> None:
    """TDD: POST /reports with format=XLSX generates a report with xlsx extension."""
    with TestClient(app) as client:
        tokens = register_user(client, "repxlsx@example.com", "XLSX Corp")
        headers = get_headers(tokens)

        rep_res = client.post(
            "/api/v1/reports",
            headers=headers,
            json={"type": "EQUIPMENT_CRITICALITY", "format": "XLSX"},
        )
        assert rep_res.status_code == 201
        data = rep_res.json()
        assert data["format"] == "XLSX"
        assert data["file_path"] is not None


def test_report_generate_with_format_csv() -> None:
    """TDD: POST /reports with format=CSV generates a report with csv extension."""
    with TestClient(app) as client:
        tokens = register_user(client, "repcsv@example.com", "CSV Corp")
        headers = get_headers(tokens)

        rep_res = client.post(
            "/api/v1/reports",
            headers=headers,
            json={"type": "PREVENTIVE_COMPLIANCE", "format": "CSV"},
        )
        assert rep_res.status_code == 201
        data = rep_res.json()
        assert data["format"] == "CSV"
        assert data["file_path"] is not None


def test_report_download_endpoint() -> None:
    """TDD: GET /reports/{id}/download returns file content with correct content-type."""
    with TestClient(app) as client:
        tokens = register_user(client, "repdown@example.com", "Download Corp")
        headers = get_headers(tokens)

        # Create a report first
        rep_res = client.post(
            "/api/v1/reports",
            headers=headers,
            json={"type": "WORK_ORDERS_SUMMARY", "format": "PDF"},
        )
        assert rep_res.status_code == 201
        report_id = rep_res.json()["id"]

        # Download it
        dl_res = client.get(f"/api/v1/reports/{report_id}/download", headers=headers)
        assert dl_res.status_code == 200
        assert "content-type" in dl_res.headers
        assert "application/pdf" in dl_res.headers["content-type"]


def test_report_download_xlsx_content_type() -> None:
    """TDD: GET /reports/{id}/download returns Excel content-type for XLSX reports."""
    with TestClient(app) as client:
        tokens = register_user(client, "repxlsxdl@example.com", "XLSX Download Corp")
        headers = get_headers(tokens)

        rep_res = client.post(
            "/api/v1/reports",
            headers=headers,
            json={"type": "EQUIPMENT_CRITICALITY", "format": "XLSX"},
        )
        report_id = rep_res.json()["id"]

        dl_res = client.get(f"/api/v1/reports/{report_id}/download", headers=headers)
        assert dl_res.status_code == 200
        content_type = dl_res.headers.get("content-type", "")
        assert "spreadsheetml" in content_type or "excel" in content_type


def test_report_download_csv_content_type() -> None:
    """TDD: GET /reports/{id}/download returns text/csv for CSV reports."""
    with TestClient(app) as client:
        tokens = register_user(client, "repcsvcl@example.com", "CSV Download Corp")
        headers = get_headers(tokens)

        rep_res = client.post(
            "/api/v1/reports",
            headers=headers,
            json={"type": "PREVENTIVE_COMPLIANCE", "format": "CSV"},
        )
        report_id = rep_res.json()["id"]

        dl_res = client.get(f"/api/v1/reports/{report_id}/download", headers=headers)
        assert dl_res.status_code == 200
        assert "text/csv" in dl_res.headers.get("content-type", "")


# --- 12. TDD: User Deactivate Endpoint ---


def test_user_deactivate_endpoint() -> None:
    """TDD: PATCH /users/{id}/deactivate sets user.active=False and returns updated user."""
    with TestClient(app) as client:
        tokens = register_user(client, "deacowner@example.com", "Deactivate Corp")
        headers = get_headers(tokens)

        # Create a regular user
        new_user = client.post(
            "/api/v1/users",
            headers=headers,
            json={
                "first_name": "Tecnico",
                "last_name": "Test",
                "email": "tecnico.test@deactivate.com",
                "password": "Password123!",
            },
        )
        assert new_user.status_code == 201
        user_id = new_user.json()["id"]

        # Deactivate
        deac_res = client.patch(f"/api/v1/users/{user_id}/deactivate", headers=headers)
        assert deac_res.status_code == 200
        assert deac_res.json()["active"] is False


def test_deactivated_user_cannot_login() -> None:
    """TDD: A deactivated user (active=False) gets 401 on login attempt."""
    with TestClient(app) as client:
        tokens = register_user(client, "loginblock@example.com", "Block Corp")
        headers = get_headers(tokens)

        # Create user
        new_user = client.post(
            "/api/v1/users",
            headers=headers,
            json={
                "first_name": "Blocked",
                "last_name": "User",
                "email": "blocked@block.com",
                "password": "Password123!",
            },
        )
        user_id = new_user.json()["id"]

        # Deactivate user
        client.patch(f"/api/v1/users/{user_id}/deactivate", headers=headers)

        # Attempt login → must be rejected
        login_res = client.post(
            "/api/v1/auth/login",
            json={"email": "blocked@block.com", "password": "Password123!"},
        )
        assert login_res.status_code == 401


def test_owner_cannot_be_deactivated() -> None:
    """TDD: The company owner cannot be deactivated via PATCH /users/{id}/deactivate."""
    with TestClient(app) as client:
        tokens = register_user(client, "ownerblock@example.com", "Owner Block Corp")
        headers = get_headers(tokens)

        # Get owner ID from /me
        me = client.get("/api/v1/auth/me", headers=headers)
        owner_id = me.json()["id"]

        # Attempt deactivate owner → must fail with 400
        deac_res = client.patch(f"/api/v1/users/{owner_id}/deactivate", headers=headers)
        assert deac_res.status_code == 400


# --- 13. TDD: User Roles Assignment and Full Company Profile Tests ---


def test_user_creation_with_role_assignment() -> None:
    """TDD: Create user with role_id/role_ids and retrieve assigned roles."""
    with TestClient(app) as client:
        tokens = register_user(client, "userroles@example.com", "Role Test Corp")
        headers = get_headers(tokens)

        # List roles to pick one
        roles_res = client.get("/api/v1/roles", headers=headers)
        assert roles_res.status_code == 200
        roles = roles_res.json()
        assert len(roles) > 0
        tech_role_id = roles[0]["id"]

        # Create user with role_id
        new_user = client.post(
            "/api/v1/users",
            headers=headers,
            json={
                "first_name": "Tecnico",
                "last_name": "Asignado",
                "email": "tecnico.role@test.com",
                "password": "Password123!",
                "role_id": tech_role_id,
            },
        )
        assert new_user.status_code == 201
        user_data = new_user.json()
        assert user_data["email"] == "tecnico.role@test.com"
        assert tech_role_id in user_data.get("role_ids", [])


def test_company_full_profile_update() -> None:
    """TDD: Update company profile with NIT, address, phone, email, logo."""
    with TestClient(app) as client:
        tokens = register_user(client, "compupdate@example.com", "Original Name")
        headers = get_headers(tokens)

        update_res = client.patch(
            "/api/v1/companies/me",
            headers=headers,
            json={
                "name": "Updated Corp",
                "nit": "900.123.456-7",
                "address": "Calle 100 #15-20, Bogotá",
                "phone": "+57 300 123 4567",
                "email": "contact@updatedcorp.com",
                "logo": "https://example.com/logo.png",
            },
        )
        assert update_res.status_code == 200
        updated = update_res.json()
        assert updated["name"] == "Updated Corp"
        assert updated["nit"] == "900.123.456-7"
        assert updated["address"] == "Calle 100 #15-20, Bogotá"
        assert updated["phone"] == "+57 300 123 4567"
        assert updated["email"] == "contact@updatedcorp.com"
        assert updated["logo"] == "https://example.com/logo.png"


def test_work_order_detailed_fields_flow() -> None:
    """TDD: Work orders support maintenance_type_id, notes, start_date and completion_date."""
    with TestClient(app) as client:
        tokens = register_user(client, "wodetails@example.com", "WO Corp")
        headers = get_headers(tokens)

        # Create equipment
        eq = client.post(
            "/api/v1/equipment",
            headers=headers,
            json={
                "code": "EQ-DET-01",
                "name": "Torno CNC Detallado",
                "serial_number": "SN-987654",
                "acquisition_date": "2024-01-15",
            },
        )
        eq_id = eq.json()["id"]

        # Create maintenance type
        mt = client.post(
            "/api/v1/maintenance/types",
            headers=headers,
            json={"code": "MT_OVERHAUL", "name": "Overhaul General"},
        )
        mt_id = mt.json()["id"]

        # Create work order with full fields
        wo_res = client.post(
            "/api/v1/work-orders",
            headers=headers,
            json={
                "equipment_id": eq_id,
                "maintenance_type_id": mt_id,
                "priority": "HIGH",
                "description": "Overhaul mayor de componentes",
                "notes": "Requiere desmontaje de rodamientos y calibración",
            },
        )
        assert wo_res.status_code == 201
        wo_data = wo_res.json()
        assert wo_data["maintenance_type_id"] == mt_id
        assert wo_data["notes"] == "Requiere desmontaje de rodamientos y calibración"

