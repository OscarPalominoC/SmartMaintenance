"""C-02: generated reports live in a configurable directory, never inside the repository."""

import asyncio
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.database.base import Base
from app.database.session import engine
from app.main import app

REPO_EXPORTS = Path(__file__).resolve().parents[1] / "exports"


async def _reset_database() -> None:
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
        await connection.run_sync(Base.metadata.create_all)


@pytest.fixture(autouse=True)
def clean_database() -> None:
    asyncio.run(_reset_database())


def _owner_headers(client: TestClient) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "company": {"name": "Exports SAS", "nit": "NIT-EXP-1"},
            "first_name": "Exp",
            "last_name": "Owner",
            "email": "exports@example.com",
            "password": "Password123*",
        },
    )
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_exports_dir_is_configurable(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("EXPORTS_DIR", str(tmp_path / "custom"))
    assert Settings(_env_file=None).exports_dir == tmp_path / "custom"


def test_test_suite_never_writes_into_repository_exports() -> None:
    """conftest points EXPORTS_DIR to a temporary directory."""
    assert get_settings().exports_dir.resolve() != REPO_EXPORTS.resolve()


@pytest.mark.parametrize(
    ("fmt", "magic"),
    [("PDF", b"%PDF"), ("XLSX", b"PK\x03\x04"), ("CSV", b"SmartMaintenance Lite")],
)
def test_reports_are_written_to_configured_dir(fmt: str, magic: bytes) -> None:
    exports_dir = get_settings().exports_dir
    with TestClient(app) as client:
        headers = _owner_headers(client)
        created = client.post("/api/v1/reports", json={"format": fmt}, headers=headers)
        assert created.status_code == 201
        report = created.json()

        stored = exports_dir / Path(report["file_path"]).name
        assert stored.is_file()
        assert stored.read_bytes().startswith(magic)

        download = client.get(f"/api/v1/reports/{report['id']}/download", headers=headers)
        assert download.status_code == 200
        assert download.content == stored.read_bytes()


def test_missing_file_is_gone_not_silently_rebuilt() -> None:
    """Code review C-02 (2nd): a rebuild would lose equipment_ids/sections/charts/author.

    Serving a different document under the same report id is worse than an explicit 410.
    """
    exports_dir = get_settings().exports_dir
    with TestClient(app) as client:
        headers = _owner_headers(client)
        report = client.post("/api/v1/reports", json={"format": "PDF"}, headers=headers).json()
        stored = exports_dir / Path(report["file_path"]).name
        stored.unlink()

        download = client.get(f"/api/v1/reports/{report['id']}/download", headers=headers)
        assert download.status_code == 410
        assert "generate" in download.json()["detail"].lower()
        assert not stored.exists()


def test_download_uses_friendly_name_without_tenant_id() -> None:
    """Code review C-02 (2nd): the on-disk token/company id must not leak to the user."""
    with TestClient(app) as client:
        headers = _owner_headers(client)
        report = client.post(
            "/api/v1/reports", json={"format": "PDF", "type": "Maintenance Report!"}, headers=headers
        ).json()
        download = client.get(f"/api/v1/reports/{report['id']}/download", headers=headers)
    disposition = download.headers["content-disposition"]
    assert f'filename="report_{report["id"]}_maintenance_report.pdf"' in disposition


def test_failed_render_leaves_no_orphan_report_row(monkeypatch: pytest.MonkeyPatch) -> None:
    """Code review C-02 (2nd): a failed render must not leave a listed report without file."""
    from app.services.reports import ReportService

    def boom(*_: object, **__: object) -> None:
        raise RuntimeError("render failed")

    monkeypatch.setattr(ReportService, "_generate_pdf_report", boom)
    with TestClient(app, raise_server_exceptions=False) as client:
        headers = _owner_headers(client)
        failed = client.post("/api/v1/reports", json={"format": "PDF"}, headers=headers)
        assert failed.status_code == 500
        assert client.get("/api/v1/reports", headers=headers).json()["data"] == []


def test_empty_exports_dir_falls_back_to_default(monkeypatch: pytest.MonkeyPatch) -> None:
    """Code review C-02 (2nd): EXPORTS_DIR= must not write reports into the backend root."""
    monkeypatch.setenv("EXPORTS_DIR", "")
    assert Settings(_env_file=None).exports_dir == REPO_EXPORTS


def test_pdf_charts_do_not_use_temporary_files(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Charts are embedded from memory: nothing can leak into the container's /tmp."""
    isolated_tmp = tmp_path / "tmp"
    isolated_tmp.mkdir()
    monkeypatch.setattr(tempfile, "tempdir", str(isolated_tmp))
    with TestClient(app) as client:
        headers = _owner_headers(client)
        created = client.post(
            "/api/v1/reports", json={"format": "PDF", "include_charts": True}, headers=headers
        )
    assert created.status_code == 201
    assert list(isolated_tmp.iterdir()) == []


def test_report_type_cannot_escape_exports_dir() -> None:
    """Code review C-02 #1: the client-controlled type must never reach the file name."""
    exports_dir = get_settings().exports_dir.resolve()
    with TestClient(app) as client:
        headers = _owner_headers(client)
        created = client.post(
            "/api/v1/reports",
            json={"format": "PDF", "type": "/../../../app/evil"},
            headers=headers,
        )
        assert created.status_code == 201
        name = Path(created.json()["file_path"]).name
        assert "evil" not in name and ".." not in name
        assert (exports_dir / name).resolve().parent == exports_dir
        assert (exports_dir / name).is_file()


def test_stale_file_from_previous_database_is_never_served() -> None:
    """Code review C-02 #2: ids restart after a DB reset but the exports volume survives."""
    exports_dir = get_settings().exports_dir
    with TestClient(app) as client:
        headers = _owner_headers(client)
        first = client.post("/api/v1/reports", json={"format": "CSV"}, headers=headers).json()
        stale = exports_dir / Path(first["file_path"]).name
        stale.write_text("COMPANY-A-CONFIDENTIAL", encoding="utf-8")

    asyncio.run(_reset_database())  # same ids will be reused by the next company
    with TestClient(app) as client:
        headers = _owner_headers(client)
        second = client.post("/api/v1/reports", json={"format": "CSV"}, headers=headers).json()
        assert second["id"] == first["id"]
        download = client.get(f"/api/v1/reports/{second['id']}/download", headers=headers)
    assert download.status_code == 200
    assert b"COMPANY-A-CONFIDENTIAL" not in download.content


def test_generation_leaves_no_partial_files() -> None:
    """Code review C-02 #3: files are written to a temp name and atomically renamed."""
    exports_dir = get_settings().exports_dir
    with TestClient(app) as client:
        headers = _owner_headers(client)
        for fmt in ("PDF", "XLSX", "CSV"):
            response = client.post("/api/v1/reports", json={"format": fmt}, headers=headers)
            assert response.status_code == 201
    assert not [p for p in exports_dir.iterdir() if p.suffix == ".tmp"]


def test_format_is_case_insensitive_and_validated() -> None:
    """Code review C-02 #4: 'pdf' works; unsupported formats are a 422, never a 500."""
    with TestClient(app) as client:
        headers = _owner_headers(client)
        lower = client.post("/api/v1/reports", json={"format": "pdf"}, headers=headers)
        assert lower.status_code == 201
        assert lower.json()["format"] == "PDF"
        download = client.get(f"/api/v1/reports/{lower.json()['id']}/download", headers=headers)
        assert download.content.startswith(b"%PDF")
        unsupported = client.post("/api/v1/reports", json={"format": "DOCX"}, headers=headers)
        assert unsupported.status_code == 422


def test_relative_exports_dir_is_anchored_to_backend(monkeypatch: pytest.MonkeyPatch) -> None:
    """Code review C-02 #8: a relative EXPORTS_DIR must not depend on the working directory."""
    monkeypatch.setenv("EXPORTS_DIR", "exports")
    assert Settings(_env_file=None).exports_dir == REPO_EXPORTS.parent / "exports"


def test_legacy_rows_with_bad_or_lowercase_format_never_500() -> None:
    """Rows stored before format validation: lowercase works, unknown formats are a 409."""
    from sqlalchemy import update

    from app.models import Report

    async def set_format(report_id: int, value: str) -> None:
        async with engine.begin() as conn:
            await conn.execute(update(Report).where(Report.id == report_id).values(format=value))

    with TestClient(app) as client:
        headers = _owner_headers(client)
        xlsx = client.post("/api/v1/reports", json={"format": "XLSX"}, headers=headers).json()
        asyncio.run(set_format(xlsx["id"], "xlsx"))
        ok = client.get(f"/api/v1/reports/{xlsx['id']}/download", headers=headers)
        assert ok.status_code == 200
        assert "spreadsheetml" in ok.headers["content-type"]

        asyncio.run(set_format(xlsx["id"], "DOCX"))
        bad = client.get(f"/api/v1/reports/{xlsx['id']}/download", headers=headers)
        assert bad.status_code == 409


# --- Third /code-review round -------------------------------------------------


def _register(client: TestClient, tag: str) -> tuple[dict[str, str], int]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "company": {"name": f"Company {tag}", "nit": f"NIT-{tag}"},
            "first_name": f"Owner{tag}",
            "last_name": "Test",
            "email": f"owner-{tag.lower()}@example.com",
            "password": "Password123*",
        },
    )
    assert res.status_code == 201
    headers = {"Authorization": f"Bearer {res.json()['access_token']}"}
    company_id = client.get("/api/v1/auth/me", headers=headers).json()["company_id"]
    return headers, company_id


def test_audit_endpoint_is_isolated_per_company() -> None:
    """Pre-existing cross-tenant leak: GET /audit listed every company's audit trail."""
    with TestClient(app) as client:
        headers_a, _ = _register(client, "A")
        client.post("/api/v1/equipment", json={"name": "Equipo A", "code": "EQ-A"}, headers=headers_a)
        headers_b, _ = _register(client, "B")
        client.post("/api/v1/equipment", json={"name": "Equipo B", "code": "EQ-B"}, headers=headers_b)

        logs_b = client.get("/api/v1/audit", headers=headers_b).json()["data"]
        users_b = {u["id"] for u in client.get("/api/v1/users", headers=headers_b).json()}
    assert logs_b, "company B must see its own equipment INSERT"
    assert all(log["user_id"] in users_b for log in logs_b)


def test_report_audit_section_is_isolated_per_company() -> None:
    """Code review C-02 (3rd): the PDF audit section listed other tenants' actions."""
    from app.database.session import SessionLocal
    from app.models import User
    from app.schemas import ReportCreate
    from app.services.reports import ReportService

    with TestClient(app) as client:
        headers_a, _ = _register(client, "A")
        client.post("/api/v1/equipment", json={"name": "Equipo A", "code": "EQ-A"}, headers=headers_a)
        _, company_b = _register(client, "B")

    async def audit_users_seen_by_b() -> set[str]:
        async with SessionLocal() as session:
            from sqlalchemy import select

            owner_b = await session.scalar(select(User).where(User.company_id == company_b))
            dataset = await ReportService(session)._build_report_dataset(
                ReportCreate(format="PDF"), owner_b
            )
            # Company A's user is masked as "Sistema", but its actions must not appear at all.
            return {a["table_name"] for a in dataset["audits"]}

    seen = asyncio.run(audit_users_seen_by_b())
    assert "equipos" not in seen  # only company A created equipment


def test_report_row_is_invisible_until_its_file_exists(monkeypatch: pytest.MonkeyPatch) -> None:
    """Code review C-02 (3rd): listing during rendering must not show a file-less report."""
    import sqlite3

    from app.services.reports import ReportService

    original = ReportService._generate_csv_report
    seen_rows: list[int] = []

    db_path = engine.url.database  # independent of the directory pytest runs from

    def spy(self: ReportService, file_path: str, *args: object) -> None:
        conn = sqlite3.connect(db_path, timeout=0.2)  # independent connection
        try:
            seen_rows.append(conn.execute("SELECT count(*) FROM reportes").fetchone()[0])
            # Code review C-02 (4th): no write lock may be held while rendering.
            conn.execute("BEGIN IMMEDIATE")
            conn.rollback()
        finally:
            conn.close()
        original(self, file_path, *args)  # type: ignore[arg-type]

    monkeypatch.setattr(ReportService, "_generate_csv_report", spy)
    with TestClient(app) as client:
        headers = _owner_headers(client)
        assert client.post("/api/v1/reports", json={"format": "CSV"}, headers=headers).status_code == 201
        assert len(client.get("/api/v1/reports", headers=headers).json()["data"]) == 1
    assert seen_rows == [0]


def test_cancelled_generation_leaves_no_report_row(monkeypatch: pytest.MonkeyPatch) -> None:
    """Code review C-02 (3rd): CancelledError (client disconnect) must not leave a row."""
    import time

    from sqlalchemy import func, select

    from app.database.session import SessionLocal
    from app.models import Report, User
    from app.schemas import ReportCreate
    from app.services.reports import ReportService

    def slow_render(self: ReportService, file_path: str, *_: object) -> None:
        time.sleep(0.5)
        Path(file_path).write_text("late render", encoding="utf-8")

    monkeypatch.setattr(ReportService, "_generate_csv_report", slow_render)
    exports_dir = get_settings().exports_dir
    before = set(exports_dir.iterdir())
    with TestClient(app) as client:
        _owner_headers(client)

    async def scenario() -> int:
        async with SessionLocal() as session:
            owner = await session.scalar(select(User))
            task = asyncio.create_task(
                ReportService(session).generate_report(ReportCreate(format="CSV"), owner)
            )
            await asyncio.sleep(0.1)
            task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await task
        await asyncio.sleep(1.0)  # let the orphaned worker thread finish
        async with SessionLocal() as session:
            return await session.scalar(select(func.count()).select_from(Report)) or 0

    assert asyncio.run(scenario()) == 0
    # Code review C-02 (4th): the thread's late file must be cleaned up too.
    assert set(exports_dir.iterdir()) == before


def test_failed_commit_removes_rendered_file(monkeypatch: pytest.MonkeyPatch) -> None:
    """Code review C-02 (4th): if the row cannot be saved, the rendered file is deleted."""
    from app.repositories.reports import ReportRepository

    async def failing_save(self: ReportRepository) -> None:
        raise RuntimeError("commit failed")

    exports_dir = get_settings().exports_dir
    with TestClient(app, raise_server_exceptions=False) as client:
        headers = _owner_headers(client)
        before = set(exports_dir.iterdir())
        monkeypatch.setattr(ReportRepository, "save", failing_save)
        assert client.post("/api/v1/reports", json={"format": "CSV"}, headers=headers).status_code == 500
    assert set(exports_dir.iterdir()) == before


def test_audit_limit_is_bounded() -> None:
    """Code review C-02 (4th): an unbounded limit allowed huge single queries (page[size] since C-24)."""
    with TestClient(app) as client:
        headers = _owner_headers(client)
        assert client.get("/api/v1/audit", params={"page[size]": 100000}, headers=headers).status_code == 422
        assert client.get("/api/v1/audit", params={"page[size]": 0}, headers=headers).status_code == 422
        assert client.get("/api/v1/audit", params={"page[size]": 50}, headers=headers).status_code == 200


def test_valid_format_with_legacy_long_type_still_downloads() -> None:
    """Code review C-02 (3rd): only the format is validated on download, not the whole payload."""
    from sqlalchemy import update

    from app.models import Report

    with TestClient(app) as client:
        headers = _owner_headers(client)
        report = client.post("/api/v1/reports", json={"format": "PDF"}, headers=headers).json()

        async def set_long_type() -> None:
            async with engine.begin() as conn:
                await conn.execute(
                    update(Report).where(Report.id == report["id"]).values(type="X" * 80)
                )

        asyncio.run(set_long_type())
        download = client.get(f"/api/v1/reports/{report['id']}/download", headers=headers)
    assert download.status_code == 200
    assert download.content.startswith(b"%PDF")


def test_audit_requires_authentication() -> None:
    with TestClient(app) as client:
        assert client.get("/api/v1/audit").status_code == 401


def test_audit_entries_without_user_belong_to_no_tenant() -> None:
    """Code review C-02 (5th): system/anonymous entries (user_id=None) have no company.

    Before the tenant filter every company saw them (that was the leak); now no tenant does.
    """
    from app.database.session import SessionLocal
    from app.models import AuditLog

    async def add_system_entry() -> None:
        async with SessionLocal() as session:
            session.add(AuditLog(user_id=None, table_name="system_job", record_id=1))
            await session.commit()

    with TestClient(app) as client:
        headers = _owner_headers(client)
        asyncio.run(add_system_entry())
        logs = client.get("/api/v1/audit", headers=headers).json()["data"]
    assert all(log["table_name"] != "system_job" for log in logs)


def test_cancelled_commit_never_deletes_the_file(monkeypatch: pytest.MonkeyPatch) -> None:
    """Code review C-02 (5th): a CancelledError during COMMIT may follow a successful commit;
    the file must be kept so the persisted row never points to a missing file."""
    from app.repositories.reports import ReportRepository

    async def cancelled_save(self: ReportRepository) -> None:
        await self.session.commit()  # the commit reached the database...
        raise asyncio.CancelledError  # ...and then the client disconnected

    exports_dir = get_settings().exports_dir
    with TestClient(app, raise_server_exceptions=False) as client:
        headers = _owner_headers(client)
        before = set(exports_dir.iterdir())
        monkeypatch.setattr(ReportRepository, "save", cancelled_save)
        client.post("/api/v1/reports", json={"format": "CSV"}, headers=headers)
        monkeypatch.undo()
        reports = client.get("/api/v1/reports", headers=headers).json()["data"]
    new_files = set(exports_dir.iterdir()) - before
    assert len(reports) == 1
    assert len(new_files) == 1


def test_dot_exports_dir_is_the_backend_root(monkeypatch: pytest.MonkeyPatch) -> None:
    """Code review C-02 (5th): only an empty value means 'default'; '.' is a real path."""
    monkeypatch.setenv("EXPORTS_DIR", ".")
    assert Settings(_env_file=None).exports_dir == REPO_EXPORTS.parent
