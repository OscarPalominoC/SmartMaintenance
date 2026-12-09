-- ============================================================
-- SMARTMAINTENANCE LITE
-- PostgreSQL 17+
-- Schema: smartmaintenance
-- Multiempresa
-- Multiusuario
-- Internacionalización manejada por el frontend
-- Arquitectura SaaS
-- ============================================================

CREATE SCHEMA IF NOT EXISTS smartmaintenance;

-- Native enums must exist before tables that reference them.
CREATE TYPE smartmaintenance.estado_equipo AS ENUM ('ACTIVE', 'MAINTENANCE', 'OUT_OF_SERVICE', 'DECOMMISSIONED');
CREATE TYPE smartmaintenance.criticidad_tipo AS ENUM ('LOW', 'MEDIUM', 'HIGH');
CREATE TYPE smartmaintenance.prioridad_tipo AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE smartmaintenance.estado_orden_trabajo AS ENUM ('OPEN', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
CREATE TYPE smartmaintenance.estado_calendario AS ENUM ('PENDING', 'OVERDUE', 'COMPLETED');
CREATE TYPE smartmaintenance.estado_incidencia AS ENUM ('OPEN', 'IN_PROGRESS', 'CLOSED');
CREATE TYPE smartmaintenance.urgencia_tipo AS ENUM ('LOW', 'MEDIUM', 'HIGH');
CREATE TYPE smartmaintenance.tipo_firma AS ENUM ('TECHNICIAN', 'SUPERVISOR', 'CLIENT');
CREATE TYPE smartmaintenance.accion_auditoria AS ENUM (
    'INSERT', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT',
    'DOWNLOAD', 'PERMISSION_CHANGE', 'DEACTIVATE', 'REACTIVATE', 'STATUS_CHANGE'
);

-- ============================================================
-- EMPRESAS
-- ============================================================

CREATE TABLE smartmaintenance.empresas (
    id                  SERIAL PRIMARY KEY,
    nombre              VARCHAR(150) NOT NULL,
    nit                 VARCHAR(30),
    direccion           TEXT,
    telefono            VARCHAR(30),
    correo              VARCHAR(120),
    logo                TEXT,

    propietario_id      INTEGER,

    activo              BOOLEAN NOT NULL DEFAULT TRUE,

    fecha_creacion      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- USUARIOS
-- ============================================================

CREATE TABLE smartmaintenance.usuarios (
    id                  SERIAL PRIMARY KEY,

    empresa_id          INTEGER NOT NULL
                        REFERENCES smartmaintenance.empresas(id),

    nombres             VARCHAR(100) NOT NULL,
    apellidos           VARCHAR(100),

    correo              VARCHAR(150) NOT NULL UNIQUE,

    password_hash       TEXT NOT NULL,

    telefono            VARCHAR(30),

    es_propietario      BOOLEAN NOT NULL DEFAULT FALSE,

    activo              BOOLEAN NOT NULL DEFAULT TRUE,

    ultimo_acceso       TIMESTAMP,

    fecha_creacion      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE smartmaintenance.empresas
ADD CONSTRAINT fk_empresa_propietario
FOREIGN KEY (propietario_id)
REFERENCES smartmaintenance.usuarios(id);

-- ============================================================
-- ROLES
-- OWNER
-- ADMIN
-- WORKSHOP_MANAGER
-- SUPERVISOR
-- FIELD_TECHNICIAN
-- EXTERNAL_CLIENT
-- ============================================================

CREATE TABLE smartmaintenance.roles (
    id                  SERIAL PRIMARY KEY,

    empresa_id          INTEGER NOT NULL
                        REFERENCES smartmaintenance.empresas(id),

    codigo              VARCHAR(50) NOT NULL,

    nombre              VARCHAR(100) NOT NULL,

    descripcion         TEXT,

    es_sistema          BOOLEAN NOT NULL DEFAULT FALSE,

    activo              BOOLEAN NOT NULL DEFAULT TRUE,

    fecha_creacion      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    UNIQUE (empresa_id, codigo)
);

-- ============================================================
-- MODULOS
-- ============================================================

CREATE TABLE smartmaintenance.modulos (
    id                  SERIAL PRIMARY KEY,

    codigo              VARCHAR(50) NOT NULL UNIQUE,

    nombre              VARCHAR(100) NOT NULL
);

-- ============================================================
-- PERMISOS
-- ============================================================

CREATE TABLE smartmaintenance.permisos (
    id                  SERIAL PRIMARY KEY,

    modulo_id           INTEGER NOT NULL
                        REFERENCES smartmaintenance.modulos(id),

    codigo              VARCHAR(100) NOT NULL UNIQUE,

    lectura             BOOLEAN NOT NULL DEFAULT FALSE,

    escritura           BOOLEAN NOT NULL DEFAULT FALSE,

    eliminar            BOOLEAN NOT NULL DEFAULT FALSE,

    aprobar             BOOLEAN NOT NULL DEFAULT FALSE
);

-- ============================================================
-- ROLES Y PERMISOS
-- ============================================================

CREATE TABLE smartmaintenance.roles_permisos (
    id                  SERIAL PRIMARY KEY,

    rol_id              INTEGER NOT NULL
                        REFERENCES smartmaintenance.roles(id)
                        ON DELETE CASCADE,

    permiso_id          INTEGER NOT NULL
                        REFERENCES smartmaintenance.permisos(id)
                        ON DELETE CASCADE,

    UNIQUE (rol_id, permiso_id)
);

-- ============================================================
-- USUARIOS Y ROLES
-- ============================================================

CREATE TABLE smartmaintenance.usuarios_roles (
    id                  SERIAL PRIMARY KEY,

    usuario_id          INTEGER NOT NULL
                        REFERENCES smartmaintenance.usuarios(id)
                        ON DELETE CASCADE,

    rol_id              INTEGER NOT NULL
                        REFERENCES smartmaintenance.roles(id)
                        ON DELETE CASCADE,

    UNIQUE (usuario_id, rol_id)
);

-- ============================================================
-- CATEGORIAS DE EQUIPOS
-- ============================================================

CREATE TABLE smartmaintenance.categorias_equipos (
    id                  SERIAL PRIMARY KEY,

    empresa_id          INTEGER NOT NULL
                        REFERENCES smartmaintenance.empresas(id),

    codigo              VARCHAR(50) NOT NULL,

    nombre              VARCHAR(100) NOT NULL,

    descripcion         TEXT,

    UNIQUE (empresa_id, codigo)
);

-- ============================================================
-- EQUIPOS
-- ============================================================

CREATE TABLE smartmaintenance.equipos (
    id                  SERIAL PRIMARY KEY,

    empresa_id          INTEGER NOT NULL
                        REFERENCES smartmaintenance.empresas(id),

    categoria_id        INTEGER
                        REFERENCES smartmaintenance.categorias_equipos(id),

    codigo              VARCHAR(50) NOT NULL,

    nombre              VARCHAR(150) NOT NULL,

    marca               VARCHAR(100),

    modelo              VARCHAR(100),

    numero_serie        VARCHAR(100),

    ubicacion           VARCHAR(150),

    fecha_adquisicion   DATE,

    estado              smartmaintenance.estado_equipo NOT NULL DEFAULT 'ACTIVE',

    criticidad          smartmaintenance.criticidad_tipo NOT NULL DEFAULT 'MEDIUM',

    fecha_creacion      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    UNIQUE (empresa_id, codigo)
);

-- ============================================================
-- FICHAS TECNICAS
-- ============================================================

CREATE TABLE smartmaintenance.fichas_tecnicas (
    id                  SERIAL PRIMARY KEY,

    equipo_id           INTEGER NOT NULL
                        REFERENCES smartmaintenance.equipos(id)
                        ON DELETE CASCADE,

    fabricante          VARCHAR(150),

    potencia            VARCHAR(50),

    voltaje             VARCHAR(50),

    corriente           VARCHAR(50),

    capacidad           VARCHAR(50),

    peso                VARCHAR(50),

    manual_url          TEXT,

    observaciones       TEXT
);

-- ============================================================
-- TIPOS DE MANTENIMIENTO
-- PREVENTIVE
-- CORRECTIVE
-- SCHEDULED
-- ============================================================

CREATE TABLE smartmaintenance.tipos_mantenimiento (
    id                  SERIAL PRIMARY KEY,

    codigo              VARCHAR(50) NOT NULL UNIQUE,

    nombre              VARCHAR(100)
);

-- ============================================================
-- PLANES DE MANTENIMIENTO
-- ============================================================

CREATE TABLE smartmaintenance.planes_mantenimiento (
    id                      SERIAL PRIMARY KEY,

    equipo_id               INTEGER NOT NULL
                            REFERENCES smartmaintenance.equipos(id),

    tipo_mantenimiento_id   INTEGER NOT NULL
                            REFERENCES smartmaintenance.tipos_mantenimiento(id),

    frecuencia_dias         INTEGER,

    descripcion             TEXT,

    activo                  BOOLEAN NOT NULL DEFAULT TRUE
);

-- ============================================================
-- CALENDARIO
-- PENDING
-- OVERDUE
-- COMPLETED
-- ============================================================

CREATE TABLE smartmaintenance.calendario_mantenimientos (
    id                  SERIAL PRIMARY KEY,

    plan_id             INTEGER NOT NULL
                        REFERENCES smartmaintenance.planes_mantenimiento(id)
                        ON DELETE CASCADE,

    fecha_programada    DATE NOT NULL,

    estado              smartmaintenance.estado_calendario NOT NULL DEFAULT 'PENDING'
);

-- ============================================================
-- ORDENES DE TRABAJO
-- OPEN
-- ASSIGNED
-- IN_PROGRESS
-- COMPLETED
-- CANCELLED
-- ============================================================

CREATE TABLE smartmaintenance.ordenes_trabajo (
    id                      SERIAL PRIMARY KEY,

    empresa_id              INTEGER NOT NULL
                            REFERENCES smartmaintenance.empresas(id),

    equipo_id               INTEGER NOT NULL
                            REFERENCES smartmaintenance.equipos(id),

    tipo_mantenimiento_id   INTEGER
                            REFERENCES smartmaintenance.tipos_mantenimiento(id),

    tecnico_id             INTEGER
                            REFERENCES smartmaintenance.usuarios(id),

    solicitante_id         INTEGER
                            REFERENCES smartmaintenance.usuarios(id),

    prioridad              smartmaintenance.prioridad_tipo NOT NULL DEFAULT 'MEDIUM',

    estado                 smartmaintenance.estado_orden_trabajo NOT NULL DEFAULT 'OPEN',

    descripcion            TEXT,

    observaciones          TEXT,

    fecha_creacion         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    fecha_programada       TIMESTAMP,

    fecha_inicio           TIMESTAMP,

    fecha_cierre           TIMESTAMP
);

-- ============================================================
-- ACTIVIDADES DE LAS ORDENES
-- ============================================================

CREATE TABLE smartmaintenance.orden_actividades (
    id                  SERIAL PRIMARY KEY,

    orden_id            INTEGER NOT NULL
                        REFERENCES smartmaintenance.ordenes_trabajo(id)
                        ON DELETE CASCADE,

    descripcion         TEXT NOT NULL,

    completada          BOOLEAN NOT NULL DEFAULT FALSE,

    fecha               TIMESTAMP
);

-- ============================================================
-- EVIDENCIAS
-- ============================================================

CREATE TABLE smartmaintenance.evidencias (
    id                  SERIAL PRIMARY KEY,

    orden_id            INTEGER NOT NULL
                        REFERENCES smartmaintenance.ordenes_trabajo(id)
                        ON DELETE CASCADE,

    usuario_id          INTEGER NOT NULL
                        REFERENCES smartmaintenance.usuarios(id),

    archivo             TEXT NOT NULL,

    descripcion         TEXT,

    fecha_subida        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- FIRMAS DIGITALES
-- TECHNICIAN
-- SUPERVISOR
-- CLIENT
-- ============================================================

CREATE TABLE smartmaintenance.firmas_digitales (
    id                  SERIAL PRIMARY KEY,

    orden_id            INTEGER NOT NULL
                        REFERENCES smartmaintenance.ordenes_trabajo(id)
                        ON DELETE CASCADE,

    usuario_id          INTEGER NOT NULL
                        REFERENCES smartmaintenance.usuarios(id),

    tipo                smartmaintenance.tipo_firma NOT NULL,

    firma               TEXT NOT NULL,

    fecha_firma         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- INCIDENCIAS
-- OPEN
-- IN_PROGRESS
-- CLOSED
-- ============================================================

CREATE TABLE smartmaintenance.incidencias (
    id                  SERIAL PRIMARY KEY,

    empresa_id          INTEGER NOT NULL
                        REFERENCES smartmaintenance.empresas(id),

    equipo_id           INTEGER NOT NULL
                        REFERENCES smartmaintenance.equipos(id),

    usuario_id          INTEGER
                        REFERENCES smartmaintenance.usuarios(id),

    urgencia            smartmaintenance.urgencia_tipo NOT NULL DEFAULT 'MEDIUM',

    estado              smartmaintenance.estado_incidencia NOT NULL DEFAULT 'OPEN',

    descripcion         TEXT,

    foto                TEXT,

    fecha_reporte       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- REPORTES
-- ============================================================

CREATE TABLE smartmaintenance.reportes (
    id                  SERIAL PRIMARY KEY,

    empresa_id          INTEGER NOT NULL
                        REFERENCES smartmaintenance.empresas(id),

    usuario_id          INTEGER
                        REFERENCES smartmaintenance.usuarios(id),

    tipo                VARCHAR(50),

    formato             VARCHAR(10) DEFAULT 'PDF',

    fecha_inicio        DATE,

    fecha_fin           DATE,

    archivo             TEXT,

    fecha_generacion    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- AUDITORIA
-- INSERT
-- UPDATE
-- DELETE
-- LOGIN
-- LOGOUT
-- ============================================================

CREATE TABLE smartmaintenance.auditoria (
    id                  SERIAL PRIMARY KEY,

    usuario_id          INTEGER
                        REFERENCES smartmaintenance.usuarios(id),

    tabla               VARCHAR(100),

    registro_id         INTEGER,

    accion              smartmaintenance.accion_auditoria,

    ip                  VARCHAR(50),

    detalle             TEXT,

    request_id          VARCHAR(64),

    fecha               TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- DATOS DEL SISTEMA
-- ============================================================

INSERT INTO smartmaintenance.modulos (codigo, nombre)
VALUES
('USERS', 'Users'),
('ROLES', 'Roles'),
('EQUIPMENT', 'Equipment'),
('MAINTENANCE', 'Maintenance'),
('WORK_ORDERS', 'Work Orders'),
('REPORTS', 'Reports'),
('INCIDENTS', 'Incidents'),
('SIGNATURES', 'Signatures');

INSERT INTO smartmaintenance.tipos_mantenimiento
(codigo, nombre)
VALUES
('PREVENTIVE', 'Preventive'),
('CORRECTIVE', 'Corrective'),
('SCHEDULED', 'Scheduled');

-- ============================================================
-- TIPOS ENUM DEFINIDOS POR EL SISTEMA
-- ============================================================

-- Los tipos nativos se declaran antes de las tablas (inicio del archivo).

-- Estados de Órdenes de Trabajo

-- Estados de Calendario

-- Estados de Incidencias

-- Tipos de Firma

-- Acciones de Auditoría

-- ============================================================
-- ROLES DEL SISTEMA
-- (Se crean automáticamente al registrar una empresa)
-- ============================================================

/*

OWNER
ADMIN
WORKSHOP_MANAGER
SUPERVISOR
FIELD_TECHNICIAN
EXTERNAL_CLIENT

*/

-- ============================================================
-- FLUJO DE REGISTRO
-- ============================================================

/*

1. Usuario se registra.

2. Se crea la empresa.

3. Se crea el usuario.

4. usuario.es_propietario = TRUE

5. empresa.propietario_id = usuario.id

6. Se crean automáticamente:

   OWNER
   ADMIN
   WORKSHOP_MANAGER
   SUPERVISOR
   FIELD_TECHNICIAN
   EXTERNAL_CLIENT

7. Se asignan al usuario:

   OWNER
   ADMIN

8. El propietario puede:

   - Crear usuarios.
   - Crear administradores.
   - Crear roles personalizados.
   - Asignar permisos.
   - Configurar la empresa.

*/

-- ============================================================
-- ENUMERACIONES DEL SISTEMA
-- ============================================================

/*

ESTADO EQUIPO

ACTIVE
MAINTENANCE
OUT_OF_SERVICE
DECOMMISSIONED

CRITICIDAD

LOW
MEDIUM
HIGH

PRIORIDAD

LOW
MEDIUM
HIGH
CRITICAL

ESTADO ORDEN

OPEN
ASSIGNED
IN_PROGRESS
COMPLETED
CANCELLED

ESTADO CALENDARIO

PENDING
OVERDUE
COMPLETED

ESTADO INCIDENCIA

OPEN
IN_PROGRESS
CLOSED

URGENCIA

LOW
MEDIUM
HIGH

TIPO FIRMA

TECHNICIAN
SUPERVISOR
CLIENT

ACCIONES AUDITORIA

INSERT
UPDATE
DELETE
LOGIN
LOGOUT

*/
