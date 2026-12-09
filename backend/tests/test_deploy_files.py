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


def test_the_proxies_force_https_with_hsts_and_strip_the_prefix() -> None:
    caddy = _read(DEPLOY / "Caddyfile")
    nginx = _read(DEPLOY / "nginx" / "smartmaintenance.conf")
    for config in (caddy, nginx):
        assert "Strict-Transport-Security" in config
        assert "max-age=31536000" in config
        assert "127.0.0.1:8005" in config
        assert "/smartmaintenance" in config
    assert "handle_path /smartmaintenance/*" in caddy
    assert "proxy_pass http://127.0.0.1:8005/;" in nginx
    assert "return 301 https://" in nginx
    for header in ("X-Forwarded-For", "X-Forwarded-Proto"):
        assert header in nginx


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
