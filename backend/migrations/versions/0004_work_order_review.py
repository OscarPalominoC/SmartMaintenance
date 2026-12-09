"""Closure review of work orders (C-27).

- revisiones_ot keeps every approval and rejection with its reason.
- firmas_digitales gains selfie_archivo, ip and user_agent, and at most one
  SUPERVISOR (approval) signature per work order.
- ordenes_trabajo gains cerrada_por and cierre_excepcional.
- accion_auditoria gains EXCEPTIONAL_CLOSE.

Before C-27 any user could add SUPERVISOR signatures through POST /signatures. If a
work order has more than one, the upgrade stops and lists them: decide which one stays.

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-08
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

SCHEMA = "smartmaintenance"

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_DECISION = sa.Enum("APPROVED", "REJECTED", name="decision_revision", schema=SCHEMA)


def upgrade() -> None:
    bind = op.get_bind()
    duplicated = bind.execute(
        sa.text(
            f"SELECT orden_id, count(*) FROM {SCHEMA}.firmas_digitales WHERE tipo = 'SUPERVISOR' "
            "GROUP BY orden_id HAVING count(*) > 1 ORDER BY orden_id"
        )
    ).all()
    if duplicated:
        listed = ", ".join(f"OT {order_id} ({total})" for order_id, total in duplicated)
        raise RuntimeError(
            "C-27: these work orders have several SUPERVISOR signatures and only one approval "
            f"signature is allowed per order; keep one and remove the rest, then migrate again: {listed}"
        )

    op.execute(f"ALTER TYPE {SCHEMA}.accion_auditoria ADD VALUE IF NOT EXISTS 'EXCEPTIONAL_CLOSE'")
    _DECISION.create(bind, checkfirst=True)
    op.create_table(
        "revisiones_ot",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("orden_id", sa.Integer(), nullable=False),
        sa.Column("revisor_id", sa.Integer(), nullable=False),
        sa.Column(
            "decision",
            postgresql.ENUM("APPROVED", "REJECTED", name="decision_revision", schema=SCHEMA, create_type=False),
            nullable=False,
        ),
        sa.Column("motivo", sa.Text(), nullable=True),
        sa.Column("fecha", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["orden_id"], [f"{SCHEMA}.ordenes_trabajo.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["revisor_id"], [f"{SCHEMA}.usuarios.id"]),
        sa.PrimaryKeyConstraint("id"),
        schema=SCHEMA,
    )
    op.create_index(
        "ix_smartmaintenance_revisiones_ot_orden_id", "revisiones_ot", ["orden_id"], unique=False, schema=SCHEMA
    )
    op.add_column("firmas_digitales", sa.Column("selfie_archivo", sa.Text(), nullable=True), schema=SCHEMA)
    op.add_column("firmas_digitales", sa.Column("ip", sa.String(length=64), nullable=True), schema=SCHEMA)
    op.add_column("firmas_digitales", sa.Column("user_agent", sa.String(length=300), nullable=True), schema=SCHEMA)
    op.create_index(
        "uq_firmas_digitales_supervisor_por_orden",
        "firmas_digitales",
        ["orden_id"],
        unique=True,
        schema=SCHEMA,
        postgresql_where=sa.text("tipo = 'SUPERVISOR'"),
    )
    op.add_column("ordenes_trabajo", sa.Column("cerrada_por", sa.Integer(), nullable=True), schema=SCHEMA)
    op.add_column(
        "ordenes_trabajo",
        sa.Column("cierre_excepcional", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        schema=SCHEMA,
    )
    op.create_foreign_key(
        "fk_ordenes_trabajo_cerrada_por",
        "ordenes_trabajo",
        "usuarios",
        ["cerrada_por"],
        ["id"],
        source_schema=SCHEMA,
        referent_schema=SCHEMA,
    )


def downgrade() -> None:
    # The EXCEPTIONAL_CLOSE audit value stays: PostgreSQL cannot drop an enum value.
    op.drop_constraint("fk_ordenes_trabajo_cerrada_por", "ordenes_trabajo", schema=SCHEMA, type_="foreignkey")
    op.drop_column("ordenes_trabajo", "cierre_excepcional", schema=SCHEMA)
    op.drop_column("ordenes_trabajo", "cerrada_por", schema=SCHEMA)
    op.drop_index("uq_firmas_digitales_supervisor_por_orden", table_name="firmas_digitales", schema=SCHEMA)
    for name in ("user_agent", "ip", "selfie_archivo"):
        op.drop_column("firmas_digitales", name, schema=SCHEMA)
    op.drop_index("ix_smartmaintenance_revisiones_ot_orden_id", table_name="revisiones_ot", schema=SCHEMA)
    op.drop_table("revisiones_ot", schema=SCHEMA)
    _DECISION.drop(op.get_bind(), checkfirst=True)
