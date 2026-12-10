"""SQLAlchemy persistence models for SmartMaintenance aligned with PostgreSQL schema."""

from datetime import date, datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    String,
    Text,
    UniqueConstraint,
    false,
    func,
    text,
    true,
)
from sqlalchemy import (
    Enum as SqlEnum,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.enums import (
    AuditAction,
    CalendarStatus,
    Criticality,
    EquipmentStatus,
    EvidenceStage,
    IncidentStatus,
    Priority,
    ReviewDecision,
    SignatureType,
    Urgency,
    WorkOrderStatus,
)

DATABASE_SCHEMA = "smartmaintenance"
metadata = MetaData(schema=DATABASE_SCHEMA)


class Base(DeclarativeBase):
    """Base class for all database tables."""

    metadata = metadata


class TimestampedModel:
    """Reusable creation timestamp."""

    created_at: Mapped[datetime] = mapped_column(
        "fecha_creacion", DateTime(timezone=True), server_default=func.now()
    )


class Company(Base, TimestampedModel):
    """Tenant organization representation."""

    __tablename__ = "empresas"
    # C-19: one tenant per NIT and per name (case-insensitive). Several NULL NITs coexist.
    __table_args__ = (
        UniqueConstraint("nit", name="uq_empresas_nit"),
        Index("uq_empresas_nombre", func.lower(text("nombre")), unique=True),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column("nombre", String(150))
    nit: Mapped[str | None] = mapped_column(String(30))
    address: Mapped[str | None] = mapped_column("direccion", Text())
    phone: Mapped[str | None] = mapped_column("telefono", String(30))
    email: Mapped[str | None] = mapped_column("correo", String(120))
    logo: Mapped[str | None] = mapped_column(Text())
    owner_id: Mapped[int | None] = mapped_column(
        "propietario_id",
        ForeignKey("usuarios.id", use_alter=True, name="fk_empresa_propietario"),
    )
    active: Mapped[bool] = mapped_column("activo", Boolean, default=True)


class User(Base, TimestampedModel):
    """Authenticated tenant user."""

    __tablename__ = "usuarios"
    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column("empresa_id", ForeignKey("empresas.id"), index=True)
    first_name: Mapped[str] = mapped_column("nombres", String(100))
    last_name: Mapped[str | None] = mapped_column("apellidos", String(100))
    email: Mapped[str] = mapped_column("correo", String(150), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column("password_hash", Text())
    phone: Mapped[str | None] = mapped_column("telefono", String(30))
    is_owner: Mapped[bool] = mapped_column("es_propietario", Boolean, default=False)
    active: Mapped[bool] = mapped_column("activo", Boolean, default=True)
    last_login: Mapped[datetime | None] = mapped_column("ultimo_acceso", DateTime(timezone=True))
    # C-14: daily alert email on/off and the language of emails ("es" or "en").
    email_alerts: Mapped[bool] = mapped_column(
        "alertas_correo", Boolean, default=True, server_default=true()
    )
    language: Mapped[str] = mapped_column("idioma", String(2), default="es", server_default="es")


class PasswordResetToken(Base):
    """Single-use password recovery link (C-13): only the SHA-256 of the token is kept."""

    __tablename__ = "tokens_restablecimiento"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        "usuario_id", ForeignKey("usuarios.id", ondelete="CASCADE"), index=True
    )
    token_hash: Mapped[str] = mapped_column("token_hash", String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column("expira_en", DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column("usado_en", DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        "creado_en", DateTime(timezone=True), server_default=func.now()
    )


class AlertEmailLog(Base):
    """One daily alert email per user and day: the row is the idempotency key (C-14)."""

    __tablename__ = "envios_alertas_correo"
    __table_args__ = (UniqueConstraint("usuario_id", "fecha", name="uq_envios_alertas_correo_usuario_fecha"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column("empresa_id", ForeignKey("empresas.id"), index=True)
    user_id: Mapped[int] = mapped_column("usuario_id", ForeignKey("usuarios.id", ondelete="CASCADE"))
    sent_on: Mapped[date] = mapped_column("fecha", Date)
    items: Mapped[int] = mapped_column("cantidad", Integer)
    sent_at: Mapped[datetime] = mapped_column(
        "enviado_en", DateTime(timezone=True), server_default=func.now()
    )


class Role(Base, TimestampedModel):
    """System or tenant-custom role."""

    __tablename__ = "roles"
    __table_args__ = (UniqueConstraint("empresa_id", "codigo"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column("empresa_id", ForeignKey("empresas.id"), index=True)
    code: Mapped[str] = mapped_column("codigo", String(50))
    name: Mapped[str] = mapped_column("nombre", String(100))
    description: Mapped[str | None] = mapped_column("descripcion", Text())
    system: Mapped[bool] = mapped_column("es_sistema", Boolean, default=False)
    active: Mapped[bool] = mapped_column("activo", Boolean, default=True)


class Module(Base):
    """System functional module for granular RBAC."""

    __tablename__ = "modulos"
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column("codigo", String(50), unique=True)
    name: Mapped[str] = mapped_column("nombre", String(100))


class Permission(Base):
    """Permission entry mapped to a module."""

    __tablename__ = "permisos"
    id: Mapped[int] = mapped_column(primary_key=True)
    module_id: Mapped[int] = mapped_column("modulo_id", ForeignKey("modulos.id"))
    code: Mapped[str] = mapped_column("codigo", String(100), unique=True)
    read: Mapped[bool] = mapped_column("lectura", Boolean, default=False)
    write: Mapped[bool] = mapped_column("escritura", Boolean, default=False)
    delete: Mapped[bool] = mapped_column("eliminar", Boolean, default=False)
    approve: Mapped[bool] = mapped_column("aprobar", Boolean, default=False)


class RolePermission(Base):
    """Association between roles and permissions."""

    __tablename__ = "roles_permisos"
    __table_args__ = (UniqueConstraint("rol_id", "permiso_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    role_id: Mapped[int] = mapped_column("rol_id", ForeignKey("roles.id", ondelete="CASCADE"))
    permission_id: Mapped[int] = mapped_column(
        "permiso_id", ForeignKey("permisos.id", ondelete="CASCADE")
    )


class UserRole(Base):
    """Assignment of a role to a user."""

    __tablename__ = "usuarios_roles"
    __table_args__ = (UniqueConstraint("usuario_id", "rol_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        "usuario_id", ForeignKey("usuarios.id", ondelete="CASCADE")
    )
    role_id: Mapped[int] = mapped_column("rol_id", ForeignKey("roles.id", ondelete="CASCADE"))


class Category(Base):
    """Equipment category owned by a company."""

    __tablename__ = "categorias_equipos"
    __table_args__ = (UniqueConstraint("empresa_id", "codigo"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column("empresa_id", ForeignKey("empresas.id"), index=True)
    code: Mapped[str] = mapped_column("codigo", String(50))
    name: Mapped[str] = mapped_column("nombre", String(100))
    description: Mapped[str | None] = mapped_column("descripcion", Text())


class Equipment(Base, TimestampedModel):
    """Physical equipment asset."""

    __tablename__ = "equipos"
    __table_args__ = (UniqueConstraint("empresa_id", "codigo"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column("empresa_id", ForeignKey("empresas.id"), index=True)
    category_id: Mapped[int | None] = mapped_column(
        "categoria_id", ForeignKey("categorias_equipos.id")
    )
    code: Mapped[str] = mapped_column("codigo", String(50))
    name: Mapped[str] = mapped_column("nombre", String(150))
    brand: Mapped[str | None] = mapped_column("marca", String(100))
    model: Mapped[str | None] = mapped_column("modelo", String(100))
    serial_number: Mapped[str | None] = mapped_column("numero_serie", String(100))
    location: Mapped[str | None] = mapped_column("ubicacion", String(150))
    acquisition_date: Mapped[date | None] = mapped_column("fecha_adquisicion", Date())
    status: Mapped[EquipmentStatus] = mapped_column(
        "estado",
        SqlEnum(EquipmentStatus, name="estado_equipo", schema=DATABASE_SCHEMA),
        default=EquipmentStatus.ACTIVE,
    )
    criticality: Mapped[Criticality] = mapped_column(
        "criticidad",
        SqlEnum(Criticality, name="criticidad_tipo", schema=DATABASE_SCHEMA),
        default=Criticality.MEDIUM,
    )


class TechnicalSpec(Base):
    """Technical datasheets for equipment."""

    __tablename__ = "fichas_tecnicas"
    id: Mapped[int] = mapped_column(primary_key=True)
    equipment_id: Mapped[int] = mapped_column(
        "equipo_id", ForeignKey("equipos.id", ondelete="CASCADE")
    )
    manufacturer: Mapped[str | None] = mapped_column("fabricante", String(150))
    power: Mapped[str | None] = mapped_column("potencia", String(50))
    voltage: Mapped[str | None] = mapped_column("voltaje", String(50))
    current: Mapped[str | None] = mapped_column("corriente", String(50))
    capacity: Mapped[str | None] = mapped_column("capacidad", String(50))
    weight: Mapped[str | None] = mapped_column("peso", String(50))
    manual_url: Mapped[str | None] = mapped_column("manual_url", Text())
    notes: Mapped[str | None] = mapped_column("observaciones", Text())


class MaintenanceType(Base):
    """Maintenance classification catalog."""

    __tablename__ = "tipos_mantenimiento"
    # C-19: NULL company = global type seeded for every tenant; otherwise the tenant's own.
    __table_args__ = (
        UniqueConstraint("empresa_id", "codigo", name="uq_tipos_mantenimiento_empresa_codigo"),
        Index(
            "uq_tipos_mantenimiento_global_codigo",
            "codigo",
            unique=True,
            postgresql_where=text("empresa_id IS NULL"),
            sqlite_where=text("empresa_id IS NULL"),
        ),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int | None] = mapped_column("empresa_id", ForeignKey("empresas.id"), index=True)
    code: Mapped[str] = mapped_column("codigo", String(50))
    name: Mapped[str | None] = mapped_column("nombre", String(100))


class MaintenancePlan(Base):
    """Recurring maintenance strategy for an asset."""

    __tablename__ = "planes_mantenimiento"
    id: Mapped[int] = mapped_column(primary_key=True)
    # Indexed (C-25): the calendar reaches its tenant through plan -> equipment.
    equipment_id: Mapped[int] = mapped_column("equipo_id", ForeignKey("equipos.id"), index=True)
    maintenance_type_id: Mapped[int] = mapped_column(
        "tipo_mantenimiento_id", ForeignKey("tipos_mantenimiento.id")
    )
    frequency_days: Mapped[int | None] = mapped_column("frecuencia_dias", Integer())
    description: Mapped[str | None] = mapped_column("descripcion", Text())
    active: Mapped[bool] = mapped_column("activo", Boolean, default=True)


class MaintenanceCalendar(Base):
    """Scheduled occurrence of a maintenance plan."""

    __tablename__ = "calendario_mantenimientos"
    # One occurrence per plan and day: the automatic recurrence is idempotent (C-28).
    __table_args__ = (
        UniqueConstraint("plan_id", "fecha_programada", name="uq_calendario_plan_fecha"),
        # Overdue/upcoming counts and the compliance window filter by date and status (C-25).
        Index("ix_calendario_fecha_estado", "fecha_programada", "estado"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    plan_id: Mapped[int] = mapped_column(
        "plan_id", ForeignKey("planes_mantenimiento.id", ondelete="CASCADE")
    )
    scheduled_date: Mapped[date] = mapped_column("fecha_programada", Date())
    status: Mapped[CalendarStatus] = mapped_column(
        "estado",
        SqlEnum(CalendarStatus, name="estado_calendario", schema=DATABASE_SCHEMA),
        default=CalendarStatus.PENDING,
    )
    # Why an occurrence was skipped (SKIPPED only).
    skip_reason: Mapped[str | None] = mapped_column("motivo_omision", String(500))


class WorkOrder(Base, TimestampedModel):
    """Maintenance execution task."""

    __tablename__ = "ordenes_trabajo"
    # Tenant + date/status indexes for the paged list, the KPI counts and MTTR (C-25).
    __table_args__ = (
        Index("ix_ordenes_trabajo_empresa_fecha", "empresa_id", "fecha_creacion"),
        Index("ix_ordenes_trabajo_empresa_estado", "empresa_id", "estado"),
        Index("ix_ordenes_trabajo_empresa_cierre", "empresa_id", "fecha_cierre"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column("empresa_id", ForeignKey("empresas.id"), index=True)
    equipment_id: Mapped[int] = mapped_column("equipo_id", ForeignKey("equipos.id"))
    maintenance_type_id: Mapped[int | None] = mapped_column(
        "tipo_mantenimiento_id", ForeignKey("tipos_mantenimiento.id")
    )
    technician_id: Mapped[int | None] = mapped_column("tecnico_id", ForeignKey("usuarios.id"))
    requester_id: Mapped[int | None] = mapped_column("solicitante_id", ForeignKey("usuarios.id"))
    priority: Mapped[Priority] = mapped_column(
        "prioridad",
        SqlEnum(Priority, name="prioridad_tipo", schema=DATABASE_SCHEMA),
        default=Priority.MEDIUM,
    )
    status: Mapped[WorkOrderStatus] = mapped_column(
        "estado",
        SqlEnum(WorkOrderStatus, name="estado_orden_trabajo", schema=DATABASE_SCHEMA),
        default=WorkOrderStatus.OPEN,
    )
    description: Mapped[str | None] = mapped_column("descripcion", Text())
    notes: Mapped[str | None] = mapped_column("observaciones", Text())
    scheduled_date: Mapped[datetime | None] = mapped_column(
        "fecha_programada", DateTime(timezone=True)
    )
    estimated_hours: Mapped[float | None] = mapped_column(
        "horas_estimadas", Float(), nullable=True
    )
    start_date: Mapped[datetime | None] = mapped_column("fecha_inicio", DateTime(timezone=True))
    completion_date: Mapped[datetime | None] = mapped_column(
        "fecha_cierre", DateTime(timezone=True)
    )
    # C-27: who approved the closure, and whether it was the camera-less exception.
    closed_by: Mapped[int | None] = mapped_column("cerrada_por", ForeignKey("usuarios.id"))
    exceptional_close: Mapped[bool] = mapped_column(
        "cierre_excepcional", Boolean, default=False, server_default=false()
    )
    # C-28: the preventive calendar occurrence this order executes, if any.
    calendar_id: Mapped[int | None] = mapped_column(
        "calendario_id", ForeignKey("calendario_mantenimientos.id", ondelete="SET NULL"), index=True
    )


class WorkOrderReview(Base):
    """Closure decision on a work order: approvals and rejections are both kept (C-27)."""

    __tablename__ = "revisiones_ot"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(
        "orden_id", ForeignKey("ordenes_trabajo.id", ondelete="CASCADE"), index=True
    )
    reviewer_id: Mapped[int] = mapped_column("revisor_id", ForeignKey("usuarios.id"))
    decision: Mapped[ReviewDecision] = mapped_column(
        "decision", SqlEnum(ReviewDecision, name="decision_revision", schema=DATABASE_SCHEMA)
    )
    reason: Mapped[str | None] = mapped_column("motivo", Text())
    created_at: Mapped[datetime] = mapped_column(
        "fecha", DateTime(timezone=True), server_default=func.now()
    )


class WorkOrderActivity(Base):
    """Step or checklist item within a work order."""

    __tablename__ = "orden_actividades"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(
        "orden_id", ForeignKey("ordenes_trabajo.id", ondelete="CASCADE")
    )
    description: Mapped[str] = mapped_column("descripcion", Text())
    completed: Mapped[bool] = mapped_column("completada", Boolean, default=False)
    date: Mapped[datetime | None] = mapped_column("fecha", DateTime(timezone=True))


class Evidence(Base):
    """Photographic or document evidence attached to work orders."""

    __tablename__ = "evidencias"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(
        "orden_id", ForeignKey("ordenes_trabajo.id", ondelete="CASCADE")
    )
    user_id: Mapped[int] = mapped_column("usuario_id", ForeignKey("usuarios.id"))
    # New evidences (C-15): "<company_id>/<uuid>.webp" under EVIDENCE_DIR. Older rows may
    # still hold a data URI; they are served by the same endpoint, never exposed as is.
    file_path: Mapped[str] = mapped_column("archivo", Text())
    description: Mapped[str | None] = mapped_column("descripcion", Text())
    stage: Mapped[EvidenceStage] = mapped_column(
        "etapa", SqlEnum(EvidenceStage, name="etapa_evidencia", schema=DATABASE_SCHEMA)
    )
    mime: Mapped[str | None] = mapped_column(String(50))
    size_bytes: Mapped[int | None] = mapped_column("tamano_bytes", Integer)
    sha256: Mapped[str | None] = mapped_column(String(64))
    width: Mapped[int | None] = mapped_column("ancho", Integer)
    height: Mapped[int | None] = mapped_column("alto", Integer)
    # LIVE: taken in the app camera; FALLBACK: the device picker, which may offer the gallery.
    source: Mapped[str | None] = mapped_column("origen", String(20))
    # Minutes between the photo's EXIF DateTimeOriginal and the upload (the EXIF itself
    # is not kept): flags old photos for the reviewer.
    exif_age_minutes: Mapped[int | None] = mapped_column("antiguedad_exif_min", Integer)
    uploaded_at: Mapped[datetime] = mapped_column(
        "fecha_subida", DateTime(timezone=True), server_default=func.now()
    )


class DigitalSignature(Base):
    """Signatures captured upon completion or review of work orders."""

    __tablename__ = "firmas_digitales"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(
        "orden_id", ForeignKey("ordenes_trabajo.id", ondelete="CASCADE")
    )
    user_id: Mapped[int] = mapped_column("usuario_id", ForeignKey("usuarios.id"))
    type: Mapped[SignatureType] = mapped_column(
        "tipo", SqlEnum(SignatureType, name="tipo_firma", schema=DATABASE_SCHEMA)
    )
    signature: Mapped[str] = mapped_column("firma", Text())
    # CLIENT signatures: who signed on the technician's device (C-30).
    signer_name: Mapped[str | None] = mapped_column("firmante_nombre", String(150))
    signer_document: Mapped[str | None] = mapped_column("firmante_documento", String(30))
    signed_at: Mapped[datetime] = mapped_column(
        "fecha_firma", DateTime(timezone=True), server_default=func.now()
    )
    # C-27: the approver's selfie (EVIDENCE_DIR/<company>/selfies/<uuid>.webp), kept
    # indefinitely, and where the approval came from.
    selfie_path: Mapped[str | None] = mapped_column("selfie_archivo", Text())
    ip: Mapped[str | None] = mapped_column(String(64))
    user_agent: Mapped[str | None] = mapped_column(String(300))

    @property
    def has_selfie(self) -> bool:
        return self.selfie_path is not None

    __table_args__ = (
        # One approval signature per work order.
        Index(
            "uq_firmas_digitales_supervisor_por_orden",
            "orden_id",
            unique=True,
            postgresql_where=text("tipo = 'SUPERVISOR'"),
            sqlite_where=text("tipo = 'SUPERVISOR'"),
        ),
    )


class Incident(Base):
    """Anomalies or operational incidents reported for equipment."""

    __tablename__ = "incidencias"
    # The paged list (newest first) and the failures of the KPI window (C-25).
    __table_args__ = (Index("ix_incidencias_empresa_fecha", "empresa_id", "fecha_reporte"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column("empresa_id", ForeignKey("empresas.id"), index=True)
    equipment_id: Mapped[int] = mapped_column("equipo_id", ForeignKey("equipos.id"))
    reporter_id: Mapped[int | None] = mapped_column("usuario_id", ForeignKey("usuarios.id"))
    urgency: Mapped[Urgency] = mapped_column(
        "urgencia",
        SqlEnum(Urgency, name="urgencia_tipo", schema=DATABASE_SCHEMA),
        default=Urgency.MEDIUM,
    )
    status: Mapped[IncidentStatus] = mapped_column(
        "estado",
        SqlEnum(IncidentStatus, name="estado_incidencia", schema=DATABASE_SCHEMA),
        default=IncidentStatus.OPEN,
    )
    description: Mapped[str | None] = mapped_column("descripcion", Text())
    # Legacy free-text photo URL: no longer accepted or returned by the API (final review).
    photo: Mapped[str | None] = mapped_column("foto", Text())
    reported_at: Mapped[datetime] = mapped_column(
        "fecha_reporte", DateTime(timezone=True), server_default=func.now()
    )
    # C-29: the work order it became; set once, in the same transaction that closes it.
    work_order_id: Mapped[int | None] = mapped_column(
        "orden_trabajo_id", ForeignKey("ordenes_trabajo.id", ondelete="SET NULL"), index=True
    )


class Report(Base):
    """Generated maintenance activity reports."""

    __tablename__ = "reportes"
    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column("empresa_id", ForeignKey("empresas.id"), index=True)
    user_id: Mapped[int | None] = mapped_column("usuario_id", ForeignKey("usuarios.id"))
    type: Mapped[str | None] = mapped_column("tipo", String(50))
    format: Mapped[str | None] = mapped_column("formato", String(10), default="PDF")
    start_date: Mapped[date | None] = mapped_column("fecha_inicio", Date())
    end_date: Mapped[date | None] = mapped_column("fecha_fin", Date())
    file_path: Mapped[str | None] = mapped_column("archivo", Text())
    generated_at: Mapped[datetime] = mapped_column(
        "fecha_generacion", DateTime(timezone=True), server_default=func.now()
    )



class RevokedToken(Base):
    """Refresh tokens already used (rotation) or revoked on logout (C-04)."""

    __tablename__ = "tokens_revocados"
    jti: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        "usuario_id", ForeignKey("usuarios.id", ondelete="CASCADE"), index=True
    )
    expires_at: Mapped[datetime] = mapped_column("expira", DateTime(timezone=True), index=True)
    revoked_at: Mapped[datetime] = mapped_column(
        "fecha", DateTime(timezone=True), server_default=func.now()
    )
    # True when spent by a rotation (eligible for the lost-response grace), False on logout.
    rotated: Mapped[bool] = mapped_column("rotado", Boolean, default=True)
    # Session family (one per login); a logout revokes every token of the family.
    family: Mapped[str | None] = mapped_column("familia", String(64), index=True)
    # The lost-response grace can be used once per spent token.
    grace_used: Mapped[bool] = mapped_column("gracia_usada", Boolean, default=False)


class RefreshSession(Base):
    """
    A login's session family (C-04). Only revocations are stored: a logout marks the
    family revoked until every token it could have issued has expired.
    """

    __tablename__ = "sesiones_refresh"
    family: Mapped[str] = mapped_column("familia", String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        "usuario_id", ForeignKey("usuarios.id", ondelete="CASCADE"), index=True
    )
    revoked: Mapped[bool] = mapped_column("revocada", Boolean, default=True)
    expires_at: Mapped[datetime] = mapped_column("expira", DateTime(timezone=True), index=True)


class RefreshCutoff(Base):
    """Per-user cut-off: refresh tokens issued at or before it are invalid (C-04)."""

    __tablename__ = "tokens_corte"
    user_id: Mapped[int] = mapped_column(
        "usuario_id", ForeignKey("usuarios.id", ondelete="CASCADE"), primary_key=True
    )
    not_before_us: Mapped[int] = mapped_column("corte_us", BigInteger())


class AuditLog(Base):
    """Audited user actions in the application."""

    __tablename__ = "auditoria"
    # The tenant's trail is reached through its users, newest first (C-25).
    __table_args__ = (Index("ix_auditoria_usuario_fecha", "usuario_id", "fecha"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column("usuario_id", ForeignKey("usuarios.id"))
    table_name: Mapped[str | None] = mapped_column("tabla", String(100))
    record_id: Mapped[int | None] = mapped_column("registro_id", Integer())
    action: Mapped[AuditAction | None] = mapped_column(
        "accion", SqlEnum(AuditAction, name="accion_auditoria", schema=DATABASE_SCHEMA)
    )
    ip: Mapped[str | None] = mapped_column(String(50))
    # Context of the action, e.g. "OPEN -> ASSIGNED" or the permission diff (C-08).
    details: Mapped[str | None] = mapped_column("detalle", Text())
    # X-Request-ID of the request that produced the entry (C-10).
    request_id: Mapped[str | None] = mapped_column("request_id", String(64))
    created_at: Mapped[datetime] = mapped_column(
        "fecha", DateTime(timezone=True), server_default=func.now()
    )


class Notification(Base, TimestampedModel):
    """System notification for user."""

    __tablename__ = "notificaciones"
    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column("empresa_id", ForeignKey("empresas.id"), index=True)
    user_id: Mapped[int] = mapped_column("usuario_id", ForeignKey("usuarios.id"), index=True)
    title: Mapped[str] = mapped_column("titulo", String(150))
    message: Mapped[str] = mapped_column("mensaje", Text())
    type: Mapped[str] = mapped_column("tipo", String(50), default="INFO")
    read: Mapped[bool] = mapped_column("leido", Boolean, default=False)

