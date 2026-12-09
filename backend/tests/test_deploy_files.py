"""C-21: the CI pipeline, the reverse proxy and the backup scripts stay in the repository
and keep their security-relevant settings."""

import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
CI = ROOT / ".github" / "workflows" / "ci.yml"
DEPLOY = ROOT / "deploy"


def _read(path: Path) -> str:
    assert path.is_file(), f"missing {path.relative_to(ROOT)}"
    return path.read_text(encoding="utf-8")


def test_ci_runs_every_quality_gate() -> None:
    ci = _read(CI)
    for gate in (
        "ruff check app tests",
        "mypy",
        "bandit -r app -ll",
        "pip-audit -r requirements.txt",
        "scripts/export_openapi.py --check",
        "pytest",
        "TEST_POSTGRES_URL",
        "postgres:17",
        "npx tsc --noEmit",
        "npx vitest run",
        "npm audit --omit=dev --audit-level=high",
        "npm run build",
        "docker build",
    ):
        assert gate in ci, gate
    # Least privilege for the workflow token.
    assert "permissions:\n  contents: read" in ci


def test_the_proxies_force_https_with_hsts_and_split_frontend_and_api() -> None:
    caddy = _read(DEPLOY / "Caddyfile")
    nginx = _read(DEPLOY / "nginx" / "smartmaintenance.conf")
    for config in (caddy, nginx):
        assert "Strict-Transport-Security" in config
        assert "max-age=31536000" in config
        assert "/smartmaintenance" in config
        # The browser reaches the frontend container; the API goes straight to the backend,
        # so the backend sees the client address set by this proxy.
        assert "127.0.0.1:5178" in config
        assert "127.0.0.1:8005" in config
    assert "handle_path /smartmaintenance/api/*" in caddy
    assert "location /smartmaintenance/api/" in nginx
    assert "proxy_pass http://127.0.0.1:8005/api/;" in nginx
    assert "proxy_pass http://127.0.0.1:5178;" in nginx
    assert "return 301 https://" in nginx
    for header in ("X-Forwarded-For", "X-Forwarded-Proto"):
        assert header in nginx


def test_compose_runs_separate_backend_and_frontend_containers() -> None:
    compose = _read(ROOT / "docker-compose.yml")
    dockerfile = _read(ROOT / "Dockerfile")
    for stage in ("AS frontend-build", "AS frontend", "AS backend"):
        assert stage in dockerfile, stage
    assert "target: backend" in compose and "target: frontend" in compose
    # Loopback only: the VPS proxy is the public entry point.
    assert '"127.0.0.1:${APP_PORT:-8005}:8000"' in compose
    assert '"127.0.0.1:${FRONTEND_PORT:-5178}:5173"' in compose
    # The API image no longer carries the SPA build.
    backend_stage = dockerfile[dockerfile.index("AS backend"):]
    assert "/build/dist" not in backend_stage.split("AS frontend")[0]


def test_the_frontend_container_serves_the_spa_and_proxies_the_api() -> None:
    conf = _read(DEPLOY / "frontend" / "nginx.conf.template")
    assert "listen 5173" in conf
    assert "__BASE__index.html" in conf  # client-side routes fall back to the SPA
    assert "http://backend:8000" in conf  # one URL for local use without the VPS proxy
    assert "client_max_body_size 110m" in conf  # evidence uploads


def test_backups_cover_the_database_and_the_photos_with_rotation() -> None:
    backup = _read(DEPLOY / "backup.sh")
    restore = _read(DEPLOY / "restore.sh")
    assert "set -euo pipefail" in backup and "set -euo pipefail" in restore
    assert "pg_dump" in backup and "--format=custom" in backup
    assert "evidence_data" in backup and "exports_data" in backup
    assert "RETENTION_DAYS" in backup
    assert "pg_restore" in restore and "--clean" in restore and "--if-exists" in restore
    # A restore never runs by accident: it asks for confirmation.
    assert "RESTORE" in restore


@pytest.mark.skipif(shutil.which("bash") is None, reason="bash not available")
@pytest.mark.parametrize("script", ["backup.sh", "restore.sh"])
def test_backup_scripts_are_valid_bash(script: str) -> None:
    # The script goes through stdin: on Windows the bash on PATH may not read drive paths.
    result = subprocess.run(
        ["bash", "-n"], input=(DEPLOY / script).read_bytes(), capture_output=True, check=False
    )
    assert result.returncode == 0, result.stderr.decode(errors="replace")


@pytest.mark.parametrize("script", ["backup.sh", "restore.sh"])
def test_backup_scripts_use_unix_line_endings(script: str) -> None:
    # A CRLF checkout breaks bash on the VPS (.gitattributes pins LF).
    assert b"\r\n" not in (DEPLOY / script).read_bytes()


def test_the_deployment_manual_exists() -> None:
    manual = _read(DEPLOY / "README.md")
    for topic in ("HTTPS", "Backups", "Restore", "CI", "monitor"):
        assert topic.lower() in manual.lower(), topic
