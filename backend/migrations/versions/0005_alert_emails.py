"""Daily alert emails (C-14).

- usuarios gains alertas_correo (on by default) and idioma ("es" by default).
- envios_alertas_correo logs one digest per user and day; the unique (usuario_id, fecha)
  pair keeps the job idempotent.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-08
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

SCHEMA = "smartmaintenance"

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "usuarios",
        sa.Column("alertas_correo", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        schema=SCHEMA,
    )
    op.add_column(
        "usuarios",
        sa.Column("idioma", sa.String(length=2), server_default="es", nullable=False),
        schema=SCHEMA,
    )
    op.create_table(
        "envios_alertas_correo",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("empresa_id", sa.Integer(), nullable=False),
        sa.Column("usuario_id", sa.Integer(), nullable=False),
        sa.Column("fecha", sa.Date(), nullable=False),
        sa.Column("cantidad", sa.Integer(), nullable=False),
        sa.Column("enviado_en", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["empresa_id"], [f"{SCHEMA}.empresas.id"]),
        sa.ForeignKeyConstraint(["usuario_id"], [f"{SCHEMA}.usuarios.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("usuario_id", "fecha", name="uq_envios_alertas_correo_usuario_fecha"),
        schema=SCHEMA,
    )
    op.create_index(
        "ix_smartmaintenance_envios_alertas_correo_empresa_id",
        "envios_alertas_correo",
        ["empresa_id"],
        unique=False,
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_smartmaintenance_envios_alertas_correo_empresa_id", table_name="envios_alertas_correo", schema=SCHEMA
    )
    op.drop_table("envios_alertas_correo", schema=SCHEMA)
    op.drop_column("usuarios", "idioma", schema=SCHEMA)
    op.drop_column("usuarios", "alertas_correo", schema=SCHEMA)
