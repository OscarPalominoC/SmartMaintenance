"""Startup check that the PostgreSQL schema is at the latest Alembic revision (C-19)."""

from pathlib import Path

from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy.engine import Connection

from app.models import DATABASE_SCHEMA

_ALEMBIC_INI = Path(__file__).resolve().parents[2] / "alembic.ini"


class SchemaOutdatedError(RuntimeError):
    """The database is not at the latest migration."""


def head_revision() -> str | None:
    """Latest revision of the migration scripts."""
    return ScriptDirectory.from_config(Config(str(_ALEMBIC_INI))).get_current_head()


def assert_schema_is_current(conn: Connection) -> None:
    """
    Refuse to serve an outdated schema: migrations run before the app
    (``alembic upgrade head`` in the image), never inside the app process.
    """
    context = MigrationContext.configure(conn, opts={"version_table_schema": DATABASE_SCHEMA})
    current = context.get_current_revision()
    head = head_revision()
    if current != head:
        raise SchemaOutdatedError(
            f"Database schema is at revision {current or 'none'}, expected {head}: "
            "run `alembic upgrade head` from backend/."
        )
