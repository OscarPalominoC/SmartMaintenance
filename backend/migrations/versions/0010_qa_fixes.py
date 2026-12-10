"""Fixes from the role-based QA (C-30, C-32, C-40, C-44).

- firmas_digitales: firmante_nombre and firmante_documento (who signs as CLIENT on the
  technician's device), and tipo_firma gains EXCEPTION for exceptional closures, which
  until now were stored as SUPERVISOR.
- evidencias: origen (LIVE or FALLBACK camera) and antiguedad_exif_min.
- calendario_mantenimientos: motivo_omision, and estado_calendario gains SKIPPED.

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

SCHEMA = "smartmaintenance"

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # A value added by ALTER TYPE cannot be used in the same transaction: commit it first.
    with op.get_context().autocommit_block():
        op.execute(f"ALTER TYPE {SCHEMA}.tipo_firma ADD VALUE IF NOT EXISTS 'EXCEPTION'")
        op.execute(f"ALTER TYPE {SCHEMA}.estado_calendario ADD VALUE IF NOT EXISTS 'SKIPPED'")

    op.add_column("firmas_digitales", sa.Column("firmante_nombre", sa.String(length=150), nullable=True), schema=SCHEMA)
    op.add_column("firmas_digitales", sa.Column("firmante_documento", sa.String(length=30), nullable=True), schema=SCHEMA)
    op.add_column("evidencias", sa.Column("origen", sa.String(length=20), nullable=True), schema=SCHEMA)
    op.add_column("evidencias", sa.Column("antiguedad_exif_min", sa.Integer(), nullable=True), schema=SCHEMA)
    op.add_column(
        "calendario_mantenimientos", sa.Column("motivo_omision", sa.String(length=500), nullable=True), schema=SCHEMA
    )
    # Exceptional closures signed by the owner or an ADMIN were stored as SUPERVISOR.
    op.execute(
        f"UPDATE {SCHEMA}.firmas_digitales f SET tipo = 'EXCEPTION' "
        f"FROM {SCHEMA}.ordenes_trabajo o "
        "WHERE f.orden_id = o.id AND o.cierre_excepcional AND f.tipo = 'SUPERVISOR'"
    )


def downgrade() -> None:
    # PostgreSQL cannot drop enum values: EXCEPTION and SKIPPED stay in the types, and the
    # rows that use them go back to the closest previous value.
    op.execute(f"UPDATE {SCHEMA}.firmas_digitales SET tipo = 'SUPERVISOR' WHERE tipo = 'EXCEPTION'")
    op.execute(f"UPDATE {SCHEMA}.calendario_mantenimientos SET estado = 'PENDING' WHERE estado = 'SKIPPED'")
    op.drop_column("calendario_mantenimientos", "motivo_omision", schema=SCHEMA)
    op.drop_column("evidencias", "antiguedad_exif_min", schema=SCHEMA)
    op.drop_column("evidencias", "origen", schema=SCHEMA)
    op.drop_column("firmas_digitales", "firmante_documento", schema=SCHEMA)
    op.drop_column("firmas_digitales", "firmante_nombre", schema=SCHEMA)
