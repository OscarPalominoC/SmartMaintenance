"""Unique company name/NIT and maintenance types owned by a company (C-19).

- empresas: one tenant per NIT (several NULL NITs coexist) and per name, ignoring
  case. Names are trimmed and blank NITs become NULL first. Existing duplicates stop the upgrade with
  the list of offending values: they must be resolved by hand.
- tipos_mantenimiento: new nullable empresa_id (NULL = global type seeded for every
  tenant). The global UNIQUE(codigo) becomes UNIQUE(empresa_id, codigo) plus a
  partial unique index on codigo for the global types.

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-08
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

SCHEMA = "smartmaintenance"

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _duplicates(expression: str) -> list[str]:
    rows = op.get_bind().execute(
        sa.text(
            f"SELECT {expression} AS value FROM {SCHEMA}.empresas WHERE {expression} IS NOT NULL "
            "GROUP BY 1 HAVING count(*) > 1 ORDER BY 1"
        )
    )
    return [str(row.value) for row in rows]


def _drop_global_code_uniqueness() -> None:
    """Drop UNIQUE(codigo) whatever its name (create_all or the old init SQL)."""
    inspector = sa.inspect(op.get_bind())
    for constraint in inspector.get_unique_constraints("tipos_mantenimiento", schema=SCHEMA):
        if constraint["column_names"] == ["codigo"] and constraint["name"]:
            op.drop_constraint(constraint["name"], "tipos_mantenimiento", schema=SCHEMA, type_="unique")
    for index in inspector.get_indexes("tipos_mantenimiento", schema=SCHEMA):
        if index.get("unique") and index["column_names"] == ["codigo"] and index["name"]:
            op.drop_index(index["name"], table_name="tipos_mantenimiento", schema=SCHEMA)


def upgrade() -> None:
    # --- empresas ---
    op.execute(f"UPDATE {SCHEMA}.empresas SET nombre = btrim(nombre) WHERE nombre <> btrim(nombre)")
    op.execute(f"UPDATE {SCHEMA}.empresas SET nit = NULLIF(btrim(nit), '') WHERE nit IS NOT NULL")
    names, nits = _duplicates("lower(nombre)"), _duplicates("nit")
    if names or nits:
        raise RuntimeError(
            "Duplicate companies must be merged or renamed before this migration: "
            f"names={names} nits={nits}"
        )
    op.create_unique_constraint("uq_empresas_nit", "empresas", ["nit"], schema=SCHEMA)
    op.create_index("uq_empresas_nombre", "empresas", [sa.literal_column("lower(nombre)")], unique=True, schema=SCHEMA)

    # --- tipos_mantenimiento ---
    op.add_column("tipos_mantenimiento", sa.Column("empresa_id", sa.Integer(), nullable=True), schema=SCHEMA)
    op.create_foreign_key(
        "fk_tipos_mantenimiento_empresa", "tipos_mantenimiento", "empresas", ["empresa_id"], ["id"],
        source_schema=SCHEMA, referent_schema=SCHEMA,
    )
    op.create_index(
        "ix_smartmaintenance_tipos_mantenimiento_empresa_id", "tipos_mantenimiento", ["empresa_id"], schema=SCHEMA
    )
    _drop_global_code_uniqueness()
    op.create_unique_constraint(
        "uq_tipos_mantenimiento_empresa_codigo", "tipos_mantenimiento", ["empresa_id", "codigo"], schema=SCHEMA
    )
    op.create_index(
        "uq_tipos_mantenimiento_global_codigo", "tipos_mantenimiento", ["codigo"], unique=True, schema=SCHEMA,
        postgresql_where=sa.text("empresa_id IS NULL"),
    )


def downgrade() -> None:
    owned = op.get_bind().execute(
        sa.text(f"SELECT count(*) FROM {SCHEMA}.tipos_mantenimiento WHERE empresa_id IS NOT NULL")
    ).scalar()
    if owned:
        raise RuntimeError(
            f"{owned} maintenance types belong to a company: reassign or delete them before downgrading."
        )
    op.drop_index("uq_tipos_mantenimiento_global_codigo", table_name="tipos_mantenimiento", schema=SCHEMA)
    op.drop_constraint("uq_tipos_mantenimiento_empresa_codigo", "tipos_mantenimiento", schema=SCHEMA, type_="unique")
    op.drop_index("ix_smartmaintenance_tipos_mantenimiento_empresa_id", table_name="tipos_mantenimiento", schema=SCHEMA)
    op.drop_constraint("fk_tipos_mantenimiento_empresa", "tipos_mantenimiento", schema=SCHEMA, type_="foreignkey")
    op.drop_column("tipos_mantenimiento", "empresa_id", schema=SCHEMA)
    op.create_unique_constraint("tipos_mantenimiento_codigo_key", "tipos_mantenimiento", ["codigo"], schema=SCHEMA)
    op.drop_index("uq_empresas_nombre", table_name="empresas", schema=SCHEMA)
    op.drop_constraint("uq_empresas_nit", "empresas", schema=SCHEMA, type_="unique")
