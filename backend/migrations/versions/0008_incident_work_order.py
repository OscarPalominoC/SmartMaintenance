"""Atomic incident to work order conversion (C-29).

incidencias gains orden_trabajo_id: the work order the incident became. It is set in the
same transaction that creates the order and closes the incident.

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

SCHEMA = "smartmaintenance"

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("incidencias", sa.Column("orden_trabajo_id", sa.Integer(), nullable=True), schema=SCHEMA)
    op.create_foreign_key(
        "fk_incidencias_orden_trabajo_id",
        "incidencias",
        "ordenes_trabajo",
        ["orden_trabajo_id"],
        ["id"],
        source_schema=SCHEMA,
        referent_schema=SCHEMA,
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_smartmaintenance_incidencias_orden_trabajo_id",
        "incidencias",
        ["orden_trabajo_id"],
        unique=False,
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_index("ix_smartmaintenance_incidencias_orden_trabajo_id", table_name="incidencias", schema=SCHEMA)
    op.drop_constraint("fk_incidencias_orden_trabajo_id", "incidencias", schema=SCHEMA, type_="foreignkey")
    op.drop_column("incidencias", "orden_trabajo_id", schema=SCHEMA)
