"""Operators execute work orders: WORK_ORDERS_WRITE and SIGNATURES_WRITE on the OPERATOR role.

Until now the app re-applied the default matrix of every system role on each start, which
also undid the owner's edits. It now seeds only roles without permissions, so default changes
reach existing companies through a migration: this one adds the two grants to every system
OPERATOR role that lacks them. The downgrade removes both from system OPERATOR roles,
which is the 0010 default, even where the owner had granted one of them by hand.

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-09
"""

from collections.abc import Sequence

from alembic import op

SCHEMA = "smartmaintenance"

revision: str = "0011"
down_revision: str | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

GRANTS = ("WORK_ORDERS_WRITE", "SIGNATURES_WRITE")


def upgrade() -> None:
    for code in GRANTS:
        op.execute(
            f"""
            INSERT INTO {SCHEMA}.roles_permisos (rol_id, permiso_id)
            SELECT r.id, p.id
            FROM {SCHEMA}.roles r
            JOIN {SCHEMA}.permisos p ON p.codigo = '{code}'
            WHERE r.codigo = 'OPERATOR' AND r.es_sistema
              AND NOT EXISTS (
                  SELECT 1 FROM {SCHEMA}.roles_permisos rp WHERE rp.rol_id = r.id AND rp.permiso_id = p.id
              )
            """
        )


def downgrade() -> None:
    for code in GRANTS:
        op.execute(
            f"""
            DELETE FROM {SCHEMA}.roles_permisos rp
            USING {SCHEMA}.roles r, {SCHEMA}.permisos p
            WHERE rp.rol_id = r.id AND rp.permiso_id = p.id
              AND r.codigo = 'OPERATOR' AND r.es_sistema AND p.codigo = '{code}'
            """
        )
