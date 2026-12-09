"""Evidence stages and photo metadata (C-15).

Adds etapa (BEFORE/AFTER), mime, tamano_bytes, sha256, ancho and alto to evidencias.
Existing rows take their stage from the description prefix the old UI wrote:
"[ANTES]" -> BEFORE, "[DESPUÉS]"/"[DESPUES]" -> AFTER. Rows marked "[DURANTE]" or
without a prefix become BEFORE and are listed in the migration log for review.
Rows that cannot be served any more (an external URL or path, which C-15 never
fetches, or a data URI that is not a base64 JPEG, PNG or WebP) are listed in the log too.

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-08
"""

import logging
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

SCHEMA = "smartmaintenance"

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

logger = logging.getLogger("alembic.runtime.migration")

_STAGE = sa.Enum("BEFORE", "AFTER", name="etapa_evidencia", schema=SCHEMA)


def upgrade() -> None:
    bind = op.get_bind()
    _STAGE.create(bind, checkfirst=True)
    op.add_column("evidencias", sa.Column("etapa", _STAGE, nullable=True), schema=SCHEMA)
    for name, column_type in (
        ("mime", sa.String(length=50)),
        ("tamano_bytes", sa.Integer()),
        ("sha256", sa.String(length=64)),
        ("ancho", sa.Integer()),
        ("alto", sa.Integer()),
    ):
        op.add_column("evidencias", sa.Column(name, column_type, nullable=True), schema=SCHEMA)

    op.execute(
        f"""
        UPDATE {SCHEMA}.evidencias SET etapa = CASE
            WHEN upper(btrim(coalesce(descripcion, ''))) LIKE '[DESPUÉS]%'
              OR upper(btrim(coalesce(descripcion, ''))) LIKE '[DESPUES]%' THEN 'AFTER'::{SCHEMA}.etapa_evidencia
            ELSE 'BEFORE'::{SCHEMA}.etapa_evidencia
        END
        """
    )
    unclear = bind.execute(
        sa.text(
            f"SELECT id FROM {SCHEMA}.evidencias "
            "WHERE upper(btrim(coalesce(descripcion, ''))) NOT LIKE '[ANTES]%' "
            "AND upper(btrim(coalesce(descripcion, ''))) NOT LIKE '[DESPUÉS]%' "
            "AND upper(btrim(coalesce(descripcion, ''))) NOT LIKE '[DESPUES]%' ORDER BY id"
        )
    ).scalars().all()
    if unclear:
        logger.warning(
            "C-15: %d evidences had no start/end prefix (or were [DURANTE]) and were set to BEFORE; "
            "review them: ids %s",
            len(unclear),
            ", ".join(str(evidence_id) for evidence_id in unclear),
        )
    # Only JPEG/PNG/WebP base64 data URIs are still served (app/services/evidence_files.py).
    unservable = bind.execute(
        sa.text(
            f"SELECT id FROM {SCHEMA}.evidencias "
            "WHERE archivo !~* '^data:image/(jpeg|jpg|png|webp)(;[^,]*)?;base64,' ORDER BY id"
        )
    ).scalars().all()
    if unservable:
        logger.warning(
            "C-15: %d evidences can no longer be served (external URL, file path, or a data URI "
            "that is not a base64 JPEG, PNG or WebP image); upload their photos again: ids %s",
            len(unservable),
            ", ".join(str(evidence_id) for evidence_id in unservable),
        )
    op.alter_column("evidencias", "etapa", nullable=False, schema=SCHEMA)


def downgrade() -> None:
    for name in ("alto", "ancho", "sha256", "tamano_bytes", "mime", "etapa"):
        op.drop_column("evidencias", name, schema=SCHEMA)
    _STAGE.drop(op.get_bind(), checkfirst=True)
