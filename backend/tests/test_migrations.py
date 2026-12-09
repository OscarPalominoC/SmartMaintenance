"""C-19: Alembic migrations instead of ad hoc ALTER TABLE in lifespan.

The PostgreSQL tests run only when TEST_POSTGRES_URL points to a disposable
database (its "smartmaintenance" schema is dropped and recreated), e.g.:
    TEST_POSTGRES_URL=postgresql+asyncpg://user:pass@127.0.0.1:55991/smtest
"""

import asyncio
import os
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import text
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import create_async_engine

from app.models import DATABASE_SCHEMA, Base

BACKEND_ROOT = Path(__file__).resolve().parents[1]
PG_URL = os.environ.get("TEST_POSTGRES_URL", "")
needs_postgres = pytest.mark.skipif(not PG_URL, reason="TEST_POSTGRES_URL not set")


def _alembic_config() -> Config:
    config = Config(str(BACKEND_ROOT / "alembic.ini"))
    config.attributes["database_url"] = PG_URL
    config.attributes["configure_logger"] = False
    return config


def _with_connection(work: Callable[[Connection], Any]) -> Any:
    async def run() -> Any:
        engine = create_async_engine(PG_URL)
        try:
            async with engine.begin() as conn:
                return await conn.run_sync(work)
        finally:
            await engine.dispose()

    return asyncio.run(run())


def _reset_schema(conn: Connection) -> None:
    conn.execute(text(f'DROP SCHEMA IF EXISTS "{DATABASE_SCHEMA}" CASCADE'))
    conn.execute(text(f'CREATE SCHEMA "{DATABASE_SCHEMA}"'))


def _schema_diff(conn: Connection) -> list[Any]:
    def include_name(name: str | None, type_: str, parent_names: object) -> bool:
        return name == DATABASE_SCHEMA if type_ == "schema" else True

    context = MigrationContext.configure(
        conn,
        opts={
            "include_schemas": True,
            "include_name": include_name,
            "version_table_schema": DATABASE_SCHEMA,
            "compare_type": True,
        },
    )
    return list(compare_metadata(context, Base.metadata))


def _tables(conn: Connection) -> set[str]:
    rows = conn.execute(
        text("SELECT table_name FROM information_schema.tables WHERE table_schema = :s"), {"s": DATABASE_SCHEMA}
    )
    return {row[0] for row in rows}


def _enum_types(conn: Connection) -> set[str]:
    rows = conn.execute(
        text(
            "SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace "
            "WHERE n.nspname = :s AND t.typtype = 'e'"
        ),
        {"s": DATABASE_SCHEMA},
    )
    return {row[0] for row in rows}


# --- Always (no database needed) ----------------------------------------------


def test_the_migration_history_has_a_single_head() -> None:
    script = ScriptDirectory.from_config(Config(str(BACKEND_ROOT / "alembic.ini")))
    assert len(script.get_heads()) == 1


def test_lifespan_no_longer_alters_the_schema() -> None:
    """DoD of C-19: no ALTER TABLE / ALTER TYPE left in main.py."""
    source = (BACKEND_ROOT / "app" / "main.py").read_text(encoding="utf-8")
    assert "ALTER TABLE" not in source
    assert "ALTER TYPE" not in source


def test_migrations_never_import_the_application_models() -> None:
    """A migration is frozen: importing app.models would change it retroactively."""
    import ast

    for path in (BACKEND_ROOT / "migrations" / "versions").glob("*.py"):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            modules = (
                [alias.name for alias in node.names] if isinstance(node, ast.Import)
                else [node.module or ""] if isinstance(node, ast.ImportFrom) else []
            )
            assert not any(m == "app" or m.startswith("app.") for m in modules), path.name


def test_the_image_runs_the_migrations_before_the_app() -> None:
    dockerfile = (BACKEND_ROOT.parent / "Dockerfile").read_text(encoding="utf-8")
    assert "alembic upgrade head" in dockerfile


# --- PostgreSQL ------------------------------------------------------------------


@needs_postgres
def test_upgrade_head_on_an_empty_database_matches_the_models() -> None:
    _with_connection(_reset_schema)
    command.upgrade(_alembic_config(), "head")
    assert _with_connection(_schema_diff) == []


@needs_postgres
def test_downgrade_to_base_leaves_no_tables_or_types() -> None:
    _with_connection(_reset_schema)
    command.upgrade(_alembic_config(), "head")
    command.downgrade(_alembic_config(), "base")
    assert _with_connection(_tables) <= {"alembic_version"}
    assert _with_connection(_enum_types) == set()
    command.upgrade(_alembic_config(), "head")  # and back again
    assert _with_connection(_schema_diff) == []


@needs_postgres
def test_a_database_created_before_alembic_is_upgraded_in_place() -> None:
    """The VPS database was built by create_all + lifespan ALTERs, possibly by an older version."""
    _with_connection(_reset_schema)
    command.upgrade(_alembic_config(), "0001")

    def make_it_legacy(conn: Connection) -> None:
        schema = f'"{DATABASE_SCHEMA}"'
        conn.execute(text(f"DROP TABLE {schema}.alembic_version"))
        # An older deployment: no C-04 token tables and none of the later columns.
        for table in ("tokens_revocados", "tokens_corte", "sesiones_refresh"):
            conn.execute(text(f"DROP TABLE {schema}.{table}"))
        conn.execute(text(f"ALTER TABLE {schema}.auditoria DROP COLUMN detalle, DROP COLUMN request_id"))
        conn.execute(text(f"ALTER TABLE {schema}.ordenes_trabajo DROP COLUMN horas_estimadas"))
        conn.execute(text(f"ALTER TABLE {schema}.reportes DROP COLUMN formato"))
        # A table missing while its enum type exists (old init SQL created every type).
        conn.execute(text(f"DROP TABLE {schema}.incidencias"))
        # Indexes that the old init SQL never created.
        conn.execute(text(f"DROP INDEX {schema}.ix_smartmaintenance_usuarios_correo"))
        conn.execute(text(f"DROP INDEX {schema}.ix_smartmaintenance_equipos_empresa_id"))
        # An enum type that lacks the newer values: rebuild accion_auditoria without them.
        conn.execute(text(f"ALTER TABLE {schema}.auditoria ALTER COLUMN accion TYPE VARCHAR(30)"))
        conn.execute(text(f"DROP TYPE {schema}.accion_auditoria"))
        conn.execute(
            text(f"CREATE TYPE {schema}.accion_auditoria AS ENUM ('INSERT','UPDATE','DELETE','LOGIN','LOGOUT')")
        )
        conn.execute(
            text(
                f"ALTER TABLE {schema}.auditoria ALTER COLUMN accion TYPE {schema}.accion_auditoria "
                f"USING accion::{schema}.accion_auditoria"
            )
        )
        conn.execute(text(f"INSERT INTO {schema}.empresas (nombre, activo) VALUES ('Legacy SAS', true)"))
        # A populated table that lacks a NOT NULL boolean column.
        conn.execute(
            text(
                f"INSERT INTO {schema}.roles (empresa_id, codigo, nombre, es_sistema, activo, fecha_creacion) "
                f"SELECT id, 'ADMIN', 'Admin', true, true, now() FROM {schema}.empresas"
            )
        )
        conn.execute(text(f"ALTER TABLE {schema}.roles DROP COLUMN es_sistema"))
        # A legacy enum missing a value in the middle (IN_REVIEW came later).
        conn.execute(text(f"ALTER TABLE {schema}.ordenes_trabajo ALTER COLUMN estado TYPE VARCHAR(30)"))
        conn.execute(text(f"DROP TYPE {schema}.estado_orden_trabajo"))
        conn.execute(
            text(
                f"CREATE TYPE {schema}.estado_orden_trabajo AS ENUM "
                "('OPEN','ASSIGNED','IN_PROGRESS','COMPLETED','CANCELLED')"
            )
        )
        conn.execute(
            text(
                f"ALTER TABLE {schema}.ordenes_trabajo ALTER COLUMN estado TYPE {schema}.estado_orden_trabajo "
                f"USING estado::{schema}.estado_orden_trabajo"
            )
        )

    _with_connection(make_it_legacy)
    command.upgrade(_alembic_config(), "head")
    assert _with_connection(_schema_diff) == []
    names = _with_connection(
        lambda conn: [r[0] for r in conn.execute(text(f'SELECT nombre FROM "{DATABASE_SCHEMA}".empresas'))]
    )
    assert names == ["Legacy SAS"]  # data kept
    flags = _with_connection(
        lambda conn: [r[0] for r in conn.execute(text(f'SELECT es_sistema FROM "{DATABASE_SCHEMA}".roles'))]
    )
    assert flags == [False]  # NOT NULL boolean added with a false backfill
    order = _with_connection(
        lambda conn: conn.execute(
            text(f'SELECT enum_range(NULL::"{DATABASE_SCHEMA}".estado_orden_trabajo)::text')
        ).scalar()
    )
    assert order == "{OPEN,ASSIGNED,IN_PROGRESS,IN_REVIEW,COMPLETED,CANCELLED}"
    command.downgrade(_alembic_config(), "base")  # also works on an upgraded legacy database


@needs_postgres
def test_a_required_column_that_cannot_be_backfilled_stops_with_a_clear_message() -> None:
    _with_connection(_reset_schema)
    command.upgrade(_alembic_config(), "0001")

    def legacy_without_module_name(conn: Connection) -> None:
        schema = f'"{DATABASE_SCHEMA}"'
        conn.execute(text(f"DROP TABLE {schema}.alembic_version"))
        conn.execute(text(f"INSERT INTO {schema}.modulos (codigo, nombre) VALUES ('X', 'X')"))
        conn.execute(text(f"ALTER TABLE {schema}.modulos DROP COLUMN nombre"))

    _with_connection(legacy_without_module_name)
    with pytest.raises(RuntimeError, match="modulos.nombre"):
        command.upgrade(_alembic_config(), "head")


@needs_postgres
def test_the_app_refuses_to_start_on_an_outdated_schema() -> None:
    from app.database.migrations import SchemaOutdatedError, assert_schema_is_current

    _with_connection(_reset_schema)
    with pytest.raises(SchemaOutdatedError, match="alembic upgrade head"):
        _with_connection(assert_schema_is_current)
    command.upgrade(_alembic_config(), "head")
    _with_connection(assert_schema_is_current)  # no error at head


@needs_postgres
def test_two_processes_migrating_at_once_both_succeed() -> None:
    """docker compose --scale app=2 on an empty database: two real processes."""
    import subprocess
    import sys

    _with_connection(_reset_schema)
    env = {**os.environ, "DATABASE_URL": PG_URL, "ENVIRONMENT": "development", "PYTHONPATH": str(BACKEND_ROOT)}
    procs = [
        subprocess.Popen(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            cwd=BACKEND_ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        )
        for _ in range(2)
    ]
    outputs = [proc.communicate(timeout=120)[0].decode(errors="replace") for proc in procs]
    assert [proc.returncode for proc in procs] == [0, 0], outputs
    assert _with_connection(_schema_diff) == []


def test_offline_sql_mode_is_refused() -> None:
    config = Config(str(BACKEND_ROOT / "alembic.ini"))
    config.attributes["database_url"] = "postgresql+asyncpg://u:p@127.0.0.1:1/x"
    config.attributes["configure_logger"] = False
    with pytest.raises(RuntimeError, match="Offline"):
        command.upgrade(config, "head", sql=True)


@needs_postgres
def test_duplicate_companies_stop_the_upgrade_with_the_offending_values() -> None:
    _with_connection(_reset_schema)
    command.upgrade(_alembic_config(), "0001")

    def two_acmes(conn: Connection) -> None:
        schema = f'"{DATABASE_SCHEMA}"'
        conn.execute(text(f"INSERT INTO {schema}.empresas (nombre, nit, activo) VALUES ('Acme', ' ', true)"))
        conn.execute(text(f"INSERT INTO {schema}.empresas (nombre, nit, activo) VALUES (' ACME ', '', true)"))

    _with_connection(two_acmes)
    with pytest.raises(RuntimeError, match="acme"):
        command.upgrade(_alembic_config(), "head")


@needs_postgres
def test_existing_global_types_survive_the_tenant_scoping() -> None:
    _with_connection(_reset_schema)
    command.upgrade(_alembic_config(), "0001")
    _with_connection(
        lambda conn: conn.execute(
            text(f"INSERT INTO \"{DATABASE_SCHEMA}\".tipos_mantenimiento (codigo, nombre) VALUES ('PREVENTIVE', 'P')")
        )
    )
    command.upgrade(_alembic_config(), "head")
    owners = _with_connection(
        lambda conn: [r[0] for r in conn.execute(text(f'SELECT empresa_id FROM "{DATABASE_SCHEMA}".tipos_mantenimiento'))]
    )
    assert owners == [None]
    command.downgrade(_alembic_config(), "0001")  # no company types: allowed


@needs_postgres
def test_existing_evidences_get_their_stage_from_the_old_prefix() -> None:
    _with_connection(_reset_schema)
    command.upgrade(_alembic_config(), "0002")

    def legacy_evidences(conn: Connection) -> None:
        s = f'"{DATABASE_SCHEMA}"'
        conn.execute(text(f"INSERT INTO {s}.empresas (nombre, activo) VALUES ('E', true)"))
        conn.execute(text(
            f"INSERT INTO {s}.usuarios (empresa_id, nombres, correo, password_hash, es_propietario, activo, fecha_creacion) "
            f"SELECT id, 'U', 'u@e.co', 'x', true, true, now() FROM {s}.empresas"
        ))
        conn.execute(text(
            f"INSERT INTO {s}.equipos (empresa_id, codigo, nombre, estado, criticidad, fecha_creacion) "
            f"SELECT id, 'EQ', 'Pump', 'ACTIVE', 'MEDIUM', now() FROM {s}.empresas"
        ))
        conn.execute(text(
            f"INSERT INTO {s}.ordenes_trabajo (empresa_id, equipo_id, prioridad, estado, fecha_creacion) "
            f"SELECT e.id, q.id, 'MEDIUM', 'IN_PROGRESS', now() FROM {s}.empresas e JOIN {s}.equipos q ON true"
        ))
        for description in ("[ANTES] valve", "[DESPUÉS] valve", "[DURANTE] work", None):
            conn.execute(
                text(f"INSERT INTO {s}.evidencias (orden_id, usuario_id, archivo, descripcion) "
                     f"SELECT o.id, u.id, 'data:image/png;base64,AA==', :d FROM {s}.ordenes_trabajo o JOIN {s}.usuarios u ON true"),
                {"d": description},
            )

    _with_connection(legacy_evidences)
    command.upgrade(_alembic_config(), "head")
    stages = _with_connection(
        lambda conn: [r[0] for r in conn.execute(text(f'SELECT etapa FROM "{DATABASE_SCHEMA}".evidencias ORDER BY id'))]
    )
    assert stages == ["BEFORE", "AFTER", "BEFORE", "BEFORE"]
    assert _with_connection(_schema_diff) == []


def _company_user_and_order(conn: Connection) -> None:
    s = f'"{DATABASE_SCHEMA}"'
    conn.execute(text(f"INSERT INTO {s}.empresas (nombre, activo) VALUES ('E', true)"))
    conn.execute(text(
        f"INSERT INTO {s}.usuarios (empresa_id, nombres, correo, password_hash, es_propietario, activo, fecha_creacion) "
        f"SELECT id, 'U', 'u@e.co', 'x', true, true, now() FROM {s}.empresas"
    ))
    conn.execute(text(
        f"INSERT INTO {s}.equipos (empresa_id, codigo, nombre, estado, criticidad, fecha_creacion) "
        f"SELECT id, 'EQ', 'Pump', 'ACTIVE', 'MEDIUM', now() FROM {s}.empresas"
    ))
    conn.execute(text(
        f"INSERT INTO {s}.ordenes_trabajo (empresa_id, equipo_id, prioridad, estado, fecha_creacion) "
        f"SELECT e.id, q.id, 'MEDIUM', 'COMPLETED', now() FROM {s}.empresas e JOIN {s}.equipos q ON true"
    ))


@needs_postgres
def test_several_supervisor_signatures_stop_the_review_upgrade() -> None:
    _with_connection(_reset_schema)
    command.upgrade(_alembic_config(), "0003")

    def two_supervisor_signatures(conn: Connection) -> None:
        _company_user_and_order(conn)
        for _ in range(2):
            conn.execute(text(
                f'INSERT INTO "{DATABASE_SCHEMA}".firmas_digitales (orden_id, usuario_id, tipo, firma) '
                f"SELECT o.id, u.id, 'SUPERVISOR', 'data:image/png;base64,AA==' "
                f'FROM "{DATABASE_SCHEMA}".ordenes_trabajo o JOIN "{DATABASE_SCHEMA}".usuarios u ON true'
            ))

    _with_connection(two_supervisor_signatures)
    with pytest.raises(RuntimeError, match="SUPERVISOR signatures"):
        command.upgrade(_alembic_config(), "head")


@needs_postgres
def test_review_upgrade_keeps_completed_orders_and_logs_exceptional_closures() -> None:
    _with_connection(_reset_schema)
    command.upgrade(_alembic_config(), "0003")
    _with_connection(_company_user_and_order)
    command.upgrade(_alembic_config(), "head")
    rows = _with_connection(
        lambda conn: conn.execute(
            text(f'SELECT estado, cierre_excepcional, cerrada_por FROM "{DATABASE_SCHEMA}".ordenes_trabajo')
        ).all()
    )
    assert [tuple(r) for r in rows] == [("COMPLETED", False, None)]
    labels = _with_connection(
        lambda conn: [r[0] for r in conn.execute(text(
            "SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid "
            "WHERE t.typname = 'accion_auditoria'"
        ))]
    )
    assert "EXCEPTIONAL_CLOSE" in labels
    assert _with_connection(_schema_diff) == []


@needs_postgres
def test_0007_merges_repeated_calendar_days_before_making_them_unique() -> None:
    _with_connection(_reset_schema)
    command.upgrade(_alembic_config(), "0006")

    def repeated_days(conn: Connection) -> None:
        s = f'"{DATABASE_SCHEMA}"'
        conn.execute(text(f"INSERT INTO {s}.empresas (id, nombre, activo) VALUES (1, 'Plan SAS', true)"))
        conn.execute(
            text(
                f"INSERT INTO {s}.equipos (id, empresa_id, codigo, nombre, estado, criticidad) "
                "VALUES (1, 1, 'EQ-1', 'Pump', 'ACTIVE', 'LOW')"
            )
        )
        conn.execute(text(f"INSERT INTO {s}.tipos_mantenimiento (id, codigo) VALUES (1, 'PREV-X')"))
        conn.execute(
            text(
                f"INSERT INTO {s}.planes_mantenimiento (id, equipo_id, tipo_mantenimiento_id, frecuencia_dias, activo) "
                "VALUES (1, 1, 1, 30, true)"
            )
        )
        for day in ("2026-01-10", "2026-01-10", "2026-01-10", "2026-02-09"):
            conn.execute(
                text(
                    f"INSERT INTO {s}.calendario_mantenimientos (plan_id, fecha_programada, estado) "
                    f"VALUES (1, '{day}', 'PENDING')"
                )
            )

    _with_connection(repeated_days)
    command.upgrade(_alembic_config(), "head")
    assert _with_connection(_schema_diff) == []
    rows = _with_connection(
        lambda conn: [
            (r[0], str(r[1]))
            for r in conn.execute(
                text(
                    f'SELECT id, fecha_programada FROM "{DATABASE_SCHEMA}".calendario_mantenimientos ORDER BY id'
                )
            )
        ]
    )
    assert rows == [(1, "2026-01-10"), (4, "2026-02-09")]  # the oldest of each day is kept
    command.downgrade(_alembic_config(), "0006")
