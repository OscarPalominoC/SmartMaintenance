"""Alembic environment (C-19): async PostgreSQL, everything in the app schema."""

import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy import text
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import get_settings
from app.models import DATABASE_SCHEMA, Base

config = context.config
if config.config_file_name is not None and config.attributes.get("configure_logger", True):
    fileConfig(config.config_file_name, disable_existing_loggers=False)

target_metadata = Base.metadata


def _database_url() -> str:
    """An explicit connection URL (tests) wins over DATABASE_URL from Settings."""
    url = config.attributes.get("database_url") or get_settings().database_url
    if url.startswith("sqlite"):
        raise RuntimeError("Alembic migrations target PostgreSQL; SQLite uses create_all (dev/tests).")
    return str(url)


def _include_name(name: str | None, type_: str, parent_names: object) -> bool:
    """Autogenerate compares only the application schema."""
    if type_ == "schema":
        return name == DATABASE_SCHEMA
    return True


# Advisory lock key: two containers starting at once must not migrate concurrently.
_MIGRATION_LOCK = 0x534D_4D47


def _run_migrations(connection: Connection) -> None:
    """Session-level lock, then one transaction per revision (a later revision can use
    an enum value added by an earlier one, and autocommit_block works)."""
    connection.execute(text("SELECT pg_advisory_lock(:key)"), {"key": _MIGRATION_LOCK})
    connection.commit()
    try:
        connection.execute(text(f'CREATE SCHEMA IF NOT EXISTS "{DATABASE_SCHEMA}"'))
        connection.commit()
        _configure_and_run(connection)
    finally:
        connection.execute(text("SELECT pg_advisory_unlock(:key)"), {"key": _MIGRATION_LOCK})
        connection.commit()


def _configure_and_run(connection: Connection) -> None:
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        version_table_schema=DATABASE_SCHEMA,
        include_schemas=True,
        include_name=_include_name,
        compare_type=True,
        transaction_per_migration=True,
    )
    with context.begin_transaction():
        context.run_migrations()


async def _run_async() -> None:
    engine = create_async_engine(_database_url())
    try:
        async with engine.connect() as connection:
            await connection.run_sync(_run_migrations)
    finally:
        await engine.dispose()


if context.is_offline_mode():
    # The baseline inspects the live database (legacy upgrade path): no --sql scripts.
    raise RuntimeError("Offline (--sql) mode is not supported: run against the database.")

connection = config.attributes.get("connection")
if connection is not None:
    _run_migrations(connection)
else:
    asyncio.run(_run_async())
