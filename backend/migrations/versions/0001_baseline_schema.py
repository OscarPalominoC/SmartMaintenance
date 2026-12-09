"""Baseline: the schema as it was when Alembic was introduced (C-19).

Works on two kinds of database:
- empty: creates every enum type, table and index;
- created before Alembic (``create_all`` plus the ad hoc ``ALTER``s that used to run
  in ``lifespan``, possibly by an older version, or by the old init SQL script):
  creates the missing enum types and values, tables, columns and indexes, and keeps
  everything that already exists (data included). A missing NOT NULL column is
  backfilled (booleans with false); otherwise the migration stops with a message.
  Not reconciled on existing tables: constraint names, unique/foreign keys and column
  types (e.g. TIMESTAMP vs TIMESTAMPTZ from the old init SQL).

Frozen on purpose: the definitions below are a copy, never the application models.

Revision ID: 0001
Revises:
Create Date: 2026-12-08
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

SCHEMA = "smartmaintenance"

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _index(meta: sa.MetaData, name: str, table: str, columns: list[str], unique: bool) -> None:
    target = meta.tables[f"{SCHEMA}.{table}"]
    sa.Index(name, *(target.c[column] for column in columns), unique=unique)


def _frozen_metadata() -> sa.MetaData:
    """The schema of revision 0001 (a fresh MetaData per run)."""
    meta = sa.MetaData(schema=SCHEMA)
    sa.Table(
        "empresas",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("nombre", sa.String(length=150), nullable=False),
        sa.Column("nit", sa.String(length=30), nullable=True),
        sa.Column("direccion", sa.Text(), nullable=True),
        sa.Column("telefono", sa.String(length=30), nullable=True),
        sa.Column("correo", sa.String(length=120), nullable=True),
        sa.Column("logo", sa.Text(), nullable=True),
        sa.Column("propietario_id", sa.Integer(), nullable=True),
        sa.Column("activo", sa.Boolean(), nullable=False),
        sa.Column(
            "fecha_creacion",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["propietario_id"],
            ["smartmaintenance.usuarios.id"],
            name="fk_empresa_propietario",
            use_alter=True,
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="smartmaintenance",
    )
    sa.Table(
        "modulos",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("codigo", sa.String(length=50), nullable=False),
        sa.Column("nombre", sa.String(length=100), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("codigo"),
        schema="smartmaintenance",
    )
    sa.Table(
        "tipos_mantenimiento",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("codigo", sa.String(length=50), nullable=False),
        sa.Column("nombre", sa.String(length=100), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("codigo"),
        schema="smartmaintenance",
    )
    sa.Table(
        "categorias_equipos",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("empresa_id", sa.Integer(), nullable=False),
        sa.Column("codigo", sa.String(length=50), nullable=False),
        sa.Column("nombre", sa.String(length=100), nullable=False),
        sa.Column("descripcion", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["smartmaintenance.empresas.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("empresa_id", "codigo"),
        schema="smartmaintenance",
    )
    _index(
        meta,
        "ix_smartmaintenance_categorias_equipos_empresa_id",
        "categorias_equipos",
        ["empresa_id"],
        unique=False,
    )
    sa.Table(
        "permisos",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("modulo_id", sa.Integer(), nullable=False),
        sa.Column("codigo", sa.String(length=100), nullable=False),
        sa.Column("lectura", sa.Boolean(), nullable=False),
        sa.Column("escritura", sa.Boolean(), nullable=False),
        sa.Column("eliminar", sa.Boolean(), nullable=False),
        sa.Column("aprobar", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(
            ["modulo_id"],
            ["smartmaintenance.modulos.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("codigo"),
        schema="smartmaintenance",
    )
    sa.Table(
        "roles",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("empresa_id", sa.Integer(), nullable=False),
        sa.Column("codigo", sa.String(length=50), nullable=False),
        sa.Column("nombre", sa.String(length=100), nullable=False),
        sa.Column("descripcion", sa.Text(), nullable=True),
        sa.Column("es_sistema", sa.Boolean(), nullable=False),
        sa.Column("activo", sa.Boolean(), nullable=False),
        sa.Column(
            "fecha_creacion",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["smartmaintenance.empresas.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("empresa_id", "codigo"),
        schema="smartmaintenance",
    )
    _index(meta, "ix_smartmaintenance_roles_empresa_id", "roles", ["empresa_id"], unique=False)
    sa.Table(
        "usuarios",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("empresa_id", sa.Integer(), nullable=False),
        sa.Column("nombres", sa.String(length=100), nullable=False),
        sa.Column("apellidos", sa.String(length=100), nullable=True),
        sa.Column("correo", sa.String(length=150), nullable=False),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column("telefono", sa.String(length=30), nullable=True),
        sa.Column("es_propietario", sa.Boolean(), nullable=False),
        sa.Column("activo", sa.Boolean(), nullable=False),
        sa.Column("ultimo_acceso", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "fecha_creacion",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["smartmaintenance.empresas.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="smartmaintenance",
    )
    _index(meta, "ix_smartmaintenance_usuarios_correo", "usuarios", ["correo"], unique=True)
    _index(
        meta, "ix_smartmaintenance_usuarios_empresa_id", "usuarios", ["empresa_id"], unique=False
    )
    sa.Table(
        "auditoria",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("usuario_id", sa.Integer(), nullable=True),
        sa.Column("tabla", sa.String(length=100), nullable=True),
        sa.Column("registro_id", sa.Integer(), nullable=True),
        sa.Column(
            "accion",
            sa.Enum(
                "INSERT",
                "UPDATE",
                "DELETE",
                "LOGIN",
                "LOGOUT",
                "DOWNLOAD",
                "PERMISSION_CHANGE",
                "DEACTIVATE",
                "REACTIVATE",
                "STATUS_CHANGE",
                name="accion_auditoria",
                schema="smartmaintenance",
            ),
            nullable=True,
        ),
        sa.Column("ip", sa.String(length=50), nullable=True),
        sa.Column("detalle", sa.Text(), nullable=True),
        sa.Column("request_id", sa.String(length=64), nullable=True),
        sa.Column(
            "fecha", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["usuario_id"],
            ["smartmaintenance.usuarios.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="smartmaintenance",
    )
    sa.Table(
        "equipos",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("empresa_id", sa.Integer(), nullable=False),
        sa.Column("categoria_id", sa.Integer(), nullable=True),
        sa.Column("codigo", sa.String(length=50), nullable=False),
        sa.Column("nombre", sa.String(length=150), nullable=False),
        sa.Column("marca", sa.String(length=100), nullable=True),
        sa.Column("modelo", sa.String(length=100), nullable=True),
        sa.Column("numero_serie", sa.String(length=100), nullable=True),
        sa.Column("ubicacion", sa.String(length=150), nullable=True),
        sa.Column("fecha_adquisicion", sa.Date(), nullable=True),
        sa.Column(
            "estado",
            sa.Enum(
                "ACTIVE",
                "MAINTENANCE",
                "OUT_OF_SERVICE",
                "DECOMMISSIONED",
                name="estado_equipo",
                schema="smartmaintenance",
            ),
            nullable=False,
        ),
        sa.Column(
            "criticidad",
            sa.Enum("LOW", "MEDIUM", "HIGH", name="criticidad_tipo", schema="smartmaintenance"),
            nullable=False,
        ),
        sa.Column(
            "fecha_creacion",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["categoria_id"],
            ["smartmaintenance.categorias_equipos.id"],
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["smartmaintenance.empresas.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("empresa_id", "codigo"),
        schema="smartmaintenance",
    )
    _index(meta, "ix_smartmaintenance_equipos_empresa_id", "equipos", ["empresa_id"], unique=False)
    sa.Table(
        "notificaciones",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("empresa_id", sa.Integer(), nullable=False),
        sa.Column("usuario_id", sa.Integer(), nullable=False),
        sa.Column("titulo", sa.String(length=150), nullable=False),
        sa.Column("mensaje", sa.Text(), nullable=False),
        sa.Column("tipo", sa.String(length=50), nullable=False),
        sa.Column("leido", sa.Boolean(), nullable=False),
        sa.Column(
            "fecha_creacion",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["smartmaintenance.empresas.id"],
        ),
        sa.ForeignKeyConstraint(
            ["usuario_id"],
            ["smartmaintenance.usuarios.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="smartmaintenance",
    )
    _index(
        meta,
        "ix_smartmaintenance_notificaciones_empresa_id",
        "notificaciones",
        ["empresa_id"],
        unique=False,
    )
    _index(
        meta,
        "ix_smartmaintenance_notificaciones_usuario_id",
        "notificaciones",
        ["usuario_id"],
        unique=False,
    )
    sa.Table(
        "reportes",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("empresa_id", sa.Integer(), nullable=False),
        sa.Column("usuario_id", sa.Integer(), nullable=True),
        sa.Column("tipo", sa.String(length=50), nullable=True),
        sa.Column("formato", sa.String(length=10), nullable=True),
        sa.Column("fecha_inicio", sa.Date(), nullable=True),
        sa.Column("fecha_fin", sa.Date(), nullable=True),
        sa.Column("archivo", sa.Text(), nullable=True),
        sa.Column(
            "fecha_generacion",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["smartmaintenance.empresas.id"],
        ),
        sa.ForeignKeyConstraint(
            ["usuario_id"],
            ["smartmaintenance.usuarios.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="smartmaintenance",
    )
    _index(
        meta, "ix_smartmaintenance_reportes_empresa_id", "reportes", ["empresa_id"], unique=False
    )
    sa.Table(
        "roles_permisos",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("rol_id", sa.Integer(), nullable=False),
        sa.Column("permiso_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["permiso_id"], ["smartmaintenance.permisos.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["rol_id"], ["smartmaintenance.roles.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("rol_id", "permiso_id"),
        schema="smartmaintenance",
    )
    sa.Table(
        "sesiones_refresh",
        meta,
        sa.Column("familia", sa.String(length=64), nullable=False),
        sa.Column("usuario_id", sa.Integer(), nullable=False),
        sa.Column("revocada", sa.Boolean(), nullable=False),
        sa.Column("expira", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["usuario_id"], ["smartmaintenance.usuarios.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("familia"),
        schema="smartmaintenance",
    )
    _index(
        meta,
        "ix_smartmaintenance_sesiones_refresh_expira",
        "sesiones_refresh",
        ["expira"],
        unique=False,
    )
    _index(
        meta,
        "ix_smartmaintenance_sesiones_refresh_usuario_id",
        "sesiones_refresh",
        ["usuario_id"],
        unique=False,
    )
    sa.Table(
        "tokens_corte",
        meta,
        sa.Column("usuario_id", sa.Integer(), nullable=False),
        sa.Column("corte_us", sa.BigInteger(), nullable=False),
        sa.ForeignKeyConstraint(
            ["usuario_id"], ["smartmaintenance.usuarios.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("usuario_id"),
        schema="smartmaintenance",
    )
    sa.Table(
        "tokens_revocados",
        meta,
        sa.Column("jti", sa.String(length=64), nullable=False),
        sa.Column("usuario_id", sa.Integer(), nullable=False),
        sa.Column("expira", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "fecha", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column("rotado", sa.Boolean(), nullable=False),
        sa.Column("familia", sa.String(length=64), nullable=True),
        sa.Column("gracia_usada", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(
            ["usuario_id"], ["smartmaintenance.usuarios.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("jti"),
        schema="smartmaintenance",
    )
    _index(
        meta,
        "ix_smartmaintenance_tokens_revocados_expira",
        "tokens_revocados",
        ["expira"],
        unique=False,
    )
    _index(
        meta,
        "ix_smartmaintenance_tokens_revocados_familia",
        "tokens_revocados",
        ["familia"],
        unique=False,
    )
    _index(
        meta,
        "ix_smartmaintenance_tokens_revocados_usuario_id",
        "tokens_revocados",
        ["usuario_id"],
        unique=False,
    )
    sa.Table(
        "usuarios_roles",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("usuario_id", sa.Integer(), nullable=False),
        sa.Column("rol_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["rol_id"], ["smartmaintenance.roles.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["usuario_id"], ["smartmaintenance.usuarios.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("usuario_id", "rol_id"),
        schema="smartmaintenance",
    )
    sa.Table(
        "fichas_tecnicas",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("equipo_id", sa.Integer(), nullable=False),
        sa.Column("fabricante", sa.String(length=150), nullable=True),
        sa.Column("potencia", sa.String(length=50), nullable=True),
        sa.Column("voltaje", sa.String(length=50), nullable=True),
        sa.Column("corriente", sa.String(length=50), nullable=True),
        sa.Column("capacidad", sa.String(length=50), nullable=True),
        sa.Column("peso", sa.String(length=50), nullable=True),
        sa.Column("manual_url", sa.Text(), nullable=True),
        sa.Column("observaciones", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["equipo_id"], ["smartmaintenance.equipos.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        schema="smartmaintenance",
    )
    sa.Table(
        "incidencias",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("empresa_id", sa.Integer(), nullable=False),
        sa.Column("equipo_id", sa.Integer(), nullable=False),
        sa.Column("usuario_id", sa.Integer(), nullable=True),
        sa.Column(
            "urgencia",
            sa.Enum("LOW", "MEDIUM", "HIGH", name="urgencia_tipo", schema="smartmaintenance"),
            nullable=False,
        ),
        sa.Column(
            "estado",
            sa.Enum(
                "OPEN", "IN_PROGRESS", "CLOSED", name="estado_incidencia", schema="smartmaintenance"
            ),
            nullable=False,
        ),
        sa.Column("descripcion", sa.Text(), nullable=True),
        sa.Column("foto", sa.Text(), nullable=True),
        sa.Column(
            "fecha_reporte",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["smartmaintenance.empresas.id"],
        ),
        sa.ForeignKeyConstraint(
            ["equipo_id"],
            ["smartmaintenance.equipos.id"],
        ),
        sa.ForeignKeyConstraint(
            ["usuario_id"],
            ["smartmaintenance.usuarios.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="smartmaintenance",
    )
    _index(
        meta,
        "ix_smartmaintenance_incidencias_empresa_id",
        "incidencias",
        ["empresa_id"],
        unique=False,
    )
    sa.Table(
        "ordenes_trabajo",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("empresa_id", sa.Integer(), nullable=False),
        sa.Column("equipo_id", sa.Integer(), nullable=False),
        sa.Column("tipo_mantenimiento_id", sa.Integer(), nullable=True),
        sa.Column("tecnico_id", sa.Integer(), nullable=True),
        sa.Column("solicitante_id", sa.Integer(), nullable=True),
        sa.Column(
            "prioridad",
            sa.Enum(
                "LOW",
                "MEDIUM",
                "HIGH",
                "CRITICAL",
                name="prioridad_tipo",
                schema="smartmaintenance",
            ),
            nullable=False,
        ),
        sa.Column(
            "estado",
            sa.Enum(
                "OPEN",
                "ASSIGNED",
                "IN_PROGRESS",
                "IN_REVIEW",
                "COMPLETED",
                "CANCELLED",
                name="estado_orden_trabajo",
                schema="smartmaintenance",
            ),
            nullable=False,
        ),
        sa.Column("descripcion", sa.Text(), nullable=True),
        sa.Column("observaciones", sa.Text(), nullable=True),
        sa.Column("fecha_programada", sa.DateTime(timezone=True), nullable=True),
        sa.Column("horas_estimadas", sa.Float(), nullable=True),
        sa.Column("fecha_inicio", sa.DateTime(timezone=True), nullable=True),
        sa.Column("fecha_cierre", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "fecha_creacion",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["empresa_id"],
            ["smartmaintenance.empresas.id"],
        ),
        sa.ForeignKeyConstraint(
            ["equipo_id"],
            ["smartmaintenance.equipos.id"],
        ),
        sa.ForeignKeyConstraint(
            ["solicitante_id"],
            ["smartmaintenance.usuarios.id"],
        ),
        sa.ForeignKeyConstraint(
            ["tecnico_id"],
            ["smartmaintenance.usuarios.id"],
        ),
        sa.ForeignKeyConstraint(
            ["tipo_mantenimiento_id"],
            ["smartmaintenance.tipos_mantenimiento.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="smartmaintenance",
    )
    _index(
        meta,
        "ix_smartmaintenance_ordenes_trabajo_empresa_id",
        "ordenes_trabajo",
        ["empresa_id"],
        unique=False,
    )
    sa.Table(
        "planes_mantenimiento",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("equipo_id", sa.Integer(), nullable=False),
        sa.Column("tipo_mantenimiento_id", sa.Integer(), nullable=False),
        sa.Column("frecuencia_dias", sa.Integer(), nullable=True),
        sa.Column("descripcion", sa.Text(), nullable=True),
        sa.Column("activo", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(
            ["equipo_id"],
            ["smartmaintenance.equipos.id"],
        ),
        sa.ForeignKeyConstraint(
            ["tipo_mantenimiento_id"],
            ["smartmaintenance.tipos_mantenimiento.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="smartmaintenance",
    )
    sa.Table(
        "calendario_mantenimientos",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("plan_id", sa.Integer(), nullable=False),
        sa.Column("fecha_programada", sa.Date(), nullable=False),
        sa.Column(
            "estado",
            sa.Enum(
                "PENDING",
                "OVERDUE",
                "COMPLETED",
                name="estado_calendario",
                schema="smartmaintenance",
            ),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["plan_id"], ["smartmaintenance.planes_mantenimiento.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="smartmaintenance",
    )
    sa.Table(
        "evidencias",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("orden_id", sa.Integer(), nullable=False),
        sa.Column("usuario_id", sa.Integer(), nullable=False),
        sa.Column("archivo", sa.Text(), nullable=False),
        sa.Column("descripcion", sa.Text(), nullable=True),
        sa.Column(
            "fecha_subida",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["orden_id"], ["smartmaintenance.ordenes_trabajo.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["usuario_id"],
            ["smartmaintenance.usuarios.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="smartmaintenance",
    )
    sa.Table(
        "firmas_digitales",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("orden_id", sa.Integer(), nullable=False),
        sa.Column("usuario_id", sa.Integer(), nullable=False),
        sa.Column(
            "tipo",
            sa.Enum(
                "TECHNICIAN", "SUPERVISOR", "CLIENT", name="tipo_firma", schema="smartmaintenance"
            ),
            nullable=False,
        ),
        sa.Column("firma", sa.Text(), nullable=False),
        sa.Column(
            "fecha_firma",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["orden_id"], ["smartmaintenance.ordenes_trabajo.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["usuario_id"],
            ["smartmaintenance.usuarios.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="smartmaintenance",
    )
    sa.Table(
        "orden_actividades",
        meta,
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("orden_id", sa.Integer(), nullable=False),
        sa.Column("descripcion", sa.Text(), nullable=False),
        sa.Column("completada", sa.Boolean(), nullable=False),
        sa.Column("fecha", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["orden_id"], ["smartmaintenance.ordenes_trabajo.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="smartmaintenance",
    )
    return meta


def _enum_types(meta: sa.MetaData) -> list[sa.Enum]:
    found: dict[str, sa.Enum] = {}
    for table in meta.sorted_tables:
        for column in table.columns:
            if isinstance(column.type, sa.Enum) and column.type.name:
                found.setdefault(column.type.name, column.type)
    return list(found.values())


def _add_missing_column(table: sa.Table, column: sa.Column[object]) -> None:
    """Add a column to a legacy table, filling existing rows when it is NOT NULL."""
    copy = column._copy()
    if column.nullable or column.server_default is not None:
        op.add_column(table.name, copy, schema=SCHEMA)
        return
    copy.nullable = True
    op.add_column(table.name, copy, schema=SCHEMA)
    if isinstance(column.type, sa.Boolean):
        op.execute(f"UPDATE {SCHEMA}.{table.name} SET {column.name} = false WHERE {column.name} IS NULL")
    else:
        rows = op.get_bind().execute(sa.text(f"SELECT count(*) FROM {SCHEMA}.{table.name}")).scalar()
        if rows:
            raise RuntimeError(
                f"Legacy table {table.name}.{column.name} is required but missing and the table has rows: "
                "fill it by hand, then run the migration again."
            )
    op.alter_column(table.name, column.name, nullable=False, schema=SCHEMA)


def upgrade() -> None:
    bind = op.get_bind()
    meta = _frozen_metadata()
    existing = set(sa.inspect(bind).get_table_names(schema=SCHEMA))

    # Enum types: create the missing ones, then add the values a legacy type lacks, each
    # right after its predecessor. Values the old lifespan appended (IN_REVIEW, the C-08
    # audit actions) keep their position at the end: never order or compare by these enums.
    for enum in _enum_types(meta):
        enum.create(bind, checkfirst=True)
        for position, value in enumerate(enum.enums):
            after = f" AFTER '{enum.enums[position - 1]}'" if position else ""
            op.execute(f"ALTER TYPE {SCHEMA}.{enum.name} ADD VALUE IF NOT EXISTS '{value}'{after}")

    # Missing tables (with their indexes and the deferred empresas -> usuarios FK).
    missing = [table for table in meta.sorted_tables if table.name not in existing]
    meta.create_all(bind, tables=missing, checkfirst=True)

    # Existing (legacy) tables: add missing columns and indexes.
    inspector = sa.inspect(bind)
    for table in meta.sorted_tables:
        if table.name not in existing:
            continue
        present = {column["name"] for column in inspector.get_columns(table.name, schema=SCHEMA)}
        for column in table.columns:
            if column.name not in present:
                _add_missing_column(table, column)
        indexes = {index["name"] for index in inspector.get_indexes(table.name, schema=SCHEMA)}
        for index in table.indexes:
            if index.name not in indexes:
                index.create(bind)


def downgrade() -> None:
    # By name with CASCADE: a database upgraded in place may use other constraint names.
    meta = _frozen_metadata()
    for table in reversed(meta.sorted_tables):
        op.execute(f"DROP TABLE IF EXISTS {SCHEMA}.{table.name} CASCADE")
    for enum in _enum_types(meta):
        op.execute(f"DROP TYPE IF EXISTS {SCHEMA}.{enum.name}")
