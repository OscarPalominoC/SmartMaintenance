"""Tenant and date indexes for the paged lists and the SQL KPIs (C-25).

- ordenes_trabajo: (empresa_id, fecha_creacion) for the paged list, (empresa_id, estado)
  for the status counts and (empresa_id, fecha_cierre) for MTTR and the monthly trend.
- incidencias: (empresa_id, fecha_reporte) for the paged list and the failures window.
- planes_mantenimiento: equipo_id, the calendar's path to its tenant.
- calendario_mantenimientos: (fecha_programada, estado) for overdue, upcoming and compliance.
- auditoria: (usuario_id, fecha), the tenant's trail through its users, newest first.

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-09
"""

from collections.abc import Sequence

from alembic import op

SCHEMA = "smartmaintenance"

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

INDEXES: list[tuple[str, str, list[str]]] = [
    ("ix_ordenes_trabajo_empresa_fecha", "ordenes_trabajo", ["empresa_id", "fecha_creacion"]),
    ("ix_ordenes_trabajo_empresa_estado", "ordenes_trabajo", ["empresa_id", "estado"]),
    ("ix_ordenes_trabajo_empresa_cierre", "ordenes_trabajo", ["empresa_id", "fecha_cierre"]),
    ("ix_incidencias_empresa_fecha", "incidencias", ["empresa_id", "fecha_reporte"]),
    ("ix_smartmaintenance_planes_mantenimiento_equipo_id", "planes_mantenimiento", ["equipo_id"]),
    ("ix_calendario_fecha_estado", "calendario_mantenimientos", ["fecha_programada", "estado"]),
    ("ix_auditoria_usuario_fecha", "auditoria", ["usuario_id", "fecha"]),
]


def upgrade() -> None:
    for name, table, columns in INDEXES:
        op.create_index(name, table, columns, unique=False, schema=SCHEMA)


def downgrade() -> None:
    for name, table, _columns in reversed(INDEXES):
        op.drop_index(name, table_name=table, schema=SCHEMA)
