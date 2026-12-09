"""Automatic preventive recurrence (C-28).

- ordenes_trabajo gains calendario_id: the calendar occurrence an order executes.
  Approving the order completes it and schedules the next one.
- calendario_mantenimientos gets a unique (plan_id, fecha_programada) pair so the
  recurrence never schedules the same day twice. Repeated rows from before are merged
  first, keeping the oldest. No work order points at them yet because the column is new.

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

SCHEMA = "smartmaintenance"

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        sa.text(
            f"DELETE FROM {SCHEMA}.calendario_mantenimientos AS c "
            f"USING {SCHEMA}.calendario_mantenimientos AS older "
            "WHERE c.plan_id = older.plan_id AND c.fecha_programada = older.fecha_programada "
            "AND c.id > older.id"
        )
    )
    op.create_unique_constraint(
        "uq_calendario_plan_fecha", "calendario_mantenimientos", ["plan_id", "fecha_programada"], schema=SCHEMA
    )
    op.add_column("ordenes_trabajo", sa.Column("calendario_id", sa.Integer(), nullable=True), schema=SCHEMA)
    op.create_foreign_key(
        "fk_ordenes_trabajo_calendario_id",
        "ordenes_trabajo",
        "calendario_mantenimientos",
        ["calendario_id"],
        ["id"],
        source_schema=SCHEMA,
        referent_schema=SCHEMA,
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_smartmaintenance_ordenes_trabajo_calendario_id",
        "ordenes_trabajo",
        ["calendario_id"],
        unique=False,
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_index("ix_smartmaintenance_ordenes_trabajo_calendario_id", table_name="ordenes_trabajo", schema=SCHEMA)
    op.drop_constraint("fk_ordenes_trabajo_calendario_id", "ordenes_trabajo", schema=SCHEMA, type_="foreignkey")
    op.drop_column("ordenes_trabajo", "calendario_id", schema=SCHEMA)
    op.drop_constraint("uq_calendario_plan_fecha", "calendario_mantenimientos", schema=SCHEMA, type_="unique")
