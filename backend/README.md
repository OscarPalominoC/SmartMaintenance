# SmartMaintenance Lite — Backend API

[![FastAPI](https://img.shields.io/badge/Framework-FastAPI%200.115+-009688.svg)]()
[![Python](https://img.shields.io/badge/Python-3.13+-3776AB.svg)]()
[![SQLAlchemy](https://img.shields.io/badge/ORM-SQLAlchemy%202.0%20Async-D71F00.svg)]()
[![Tests](https://img.shields.io/badge/Tests-555%20Passing-success.svg)]()

Backend asíncrono multi-empresa de alto rendimiento para **SmartMaintenance Lite**, construido con **FastAPI**, **SQLAlchemy 2.0 Async**, **PostgreSQL 17** y autenticación **JWT** con control de acceso basado en roles (**RBAC**).

---

## Tabla de Contenidos

1. [Arquitectura por Capas](#arquitectura-por-capas)
2. [Stack y Tecnologías](#stack-y-tecnologías)
3. [Estructura del Proyecto](#estructura-del-proyecto)
4. [Instalación y Puesta en Marcha](#instalación-y-puesta-en-marcha)
5. [Variables de Entorno](#variables-de-entorno)
6. [Autenticación y Seguridad](#autenticación-y-seguridad)
7. [Multi-Tenancy y Aislamiento de Datos](#multi-tenancy-y-aislamiento-de-datos)
8. [Sistema de Roles y Permisos (RBAC)](#sistema-de-roles-y-permisos-rbac)
9. [Catálogo de Endpoints de la API](#catálogo-de-endpoints-de-la-api)
10. [Esquemas Pydantic V2](#esquemas-pydantic-v2)
11. [Capa de Repositorios y Servicios](#capa-de-repositorios-y-servicios)
12. [Ciclo de Vida de la Aplicación (`lifespan`)](#ciclo-de-vida-de-la-aplicación-lifespan)
13. [Motor de Generación de Reportes PDF (`fpdf2`)](#motor-de-generación-de-reportes-pdf-fpdf2)
14. [Gestión Segura de Evidencias Multimedia](#gestión-segura-de-evidencias-multimedia)
15. [Auditoría y Trazabilidad](#auditoría-y-trazabilidad)
16. [Ejecución de Pruebas TDD (`pytest`)](#ejecución-de-pruebas-tdd-pytest)
17. [Reglas de Desarrollo Backend](#reglas-de-desarrollo-backend)

---

## Arquitectura por Capas

El backend está diseñado siguiendo el principio de **Separación de Responsabilidades** (SoC) en 4 capas estrictamente desacopladas:

```
┌─────────────────────────────────────────────────────────────────┐
│ 1. API LAYER (Routers & Controllers)                            │
│    - Endpoints FastAPI, validación de schemas con Pydantic      │
│    - Inyección de dependencias (SessionDep, CurrentUser)        │
│    - Guards de seguridad con require_permission(module, action) │
└───────────────────────────────┬─────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│ 2. SERVICE LAYER (Business Logic)                               │
│    - Reglas de negocio, transiciones de estado de OTs           │
│    - Generación de reportes ejecutivos (MTBF, MTTR, PDF)        │
│    - Validación estricta de asignaciones de técnicos            │
│    - Registro de eventos en la tabla de auditoría               │
└───────────────────────────────┬─────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│ 3. REPOSITORY LAYER (Data Access)                               │
│    - Consultas SQLAlchemy 2.0 Async                             │
│    - Filtrado forzoso por company_id (Tenant Isolation)         │
│    - Agregaciones bit a bit de permisos por usuario             │
└───────────────────────────────┬─────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│ 4. DATABASE LAYER (ORM Models & Engine)                         │
│    - Modelos declarativos SQLAlchemy con Base & TimestampedModel│
│    - Motor AsyncEngine conectado a PostgreSQL / SQLite          │
└─────────────────────────────────────────────────────────────────┘
```

---

## Stack y Tecnologías

- **Lenguaje**: Python 3.13
- **Framework Web**: FastAPI 0.115+
- **Servidor ASGI**: Uvicorn con auto-recarga
- **ORM**: SQLAlchemy 2.0 (Async Extension con `AsyncSession`)
- **Driver de Base de Datos**: `asyncpg` (PostgreSQL) y `aiosqlite` (Testing/SQLite)
- **Autenticación**: `PyJWT` (JWT HS256) + `argon2-cffi` / `passlib`
- **Serialización & Validación**: `Pydantic V2` con `ORMModel` (ConfigDict `from_attributes=True`)
- **Generación de PDFs**: `fpdf2` (Diseño vectorial nativo)
- **Linter & Formatter**: `ruff`
- **Testing**: `pytest`, `pytest-asyncio`, `httpx`

---

## Estructura del Proyecto

```
backend/
├── app/
│   ├── api/                        # Controladores / Routers por dominio
│   │   ├── alerts/                 # Rutas de notificaciones del sistema
│   │   ├── audit/                  # Rutas de consulta de bitácora de auditoría
│   │   ├── auth/                   # Login, registro, refresh token, me
│   │   ├── companies/              # Perfil de empresa (restringido a Owner)
│   │   ├── equipment/              # Equipos, categorías, fichas técnicas y QR
│   │   ├── incidents/              # Reporte de fallas y conversión a OTs
│   │   ├── maintenance/            # Tipos de mantenimiento, planes preventivos
│   │   ├── permissions/            # Módulos y permisos del sistema
│   │   ├── reports/                # Métricas de dashboard, vista previa y PDF
│   │   ├── roles/                  # CRUD de roles y asignación de permisos
│   │   ├── users/                  # Personal, perfiles y cargas de trabajo
│   │   └── work_orders/            # OTs, checklist, evidencias y firmas
│   ├── core/                       # Núcleo del framework
│   │   ├── config.py               # Pydantic Settings y variables de entorno
│   │   ├── dependencies.py         # Inyectores de sesión, usuario actual y RBAC
│   │   └── security.py             # Funciones de hash, verificación y JWT
│   ├── database/                   # Infraestructura de datos
│   │   ├── base.py                 # DeclarativeBase y TimestampedModel
│   │   ├── session.py              # AsyncEngine y SessionLocal async factory
│   │   └── migrations.py           # Comprobación de la revisión de Alembic
│   ├── enums.py                    # Enumeradores tipados del sistema
│   ├── main.py                     # Instancia principal FastAPI y lifespan
│   ├── models.py                   # Modelos ORM relacionales
│   ├── schemas.py                  # Esquemas Pydantic V2 de entrada y salida
│   ├── repositories/               # Repositorios de acceso a datos
│   └── services/                   # Servicios con lógica de negocio
├── tests/                          # Suite de pruebas unitarias y de integración
├── uploads/                        # Almacenamiento local de evidencias fotográficas
├── exports/                        # Directorio temporal de PDFs exportados
├── requirements.txt                # Dependencias de producción
├── requirements-dev.txt            # + herramientas de prueba (pytest, ruff)
└── pyproject.toml                  # Configuración de herramientas
```

El `Dockerfile` y el `docker-compose.yml` están en la raíz del repositorio, no en `backend/`.

---

## Instalación y Puesta en Marcha

### 1. Crear y activar entorno virtual
```powershell
python -m venv venv
.\venv\Scripts\activate
```

### 2. Instalar dependencias
```powershell
pip install -r requirements-dev.txt
```

### 3. Configurar variables de entorno
```powershell
cp .env.example .env
```

### 4. Ejecutar la API en modo desarrollo
```powershell
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```
La documentación interactiva estará disponible en:
- **Swagger UI**: `http://127.0.0.1:8000/docs`
- **ReDoc**: `http://127.0.0.1:8000/redoc`

---

## Variables de Entorno

| Variable | Tipo | Descripción | Ejemplo |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | `str` | Cadena de conexión async a PostgreSQL o SQLite | `postgresql+asyncpg://postgres:postgres@localhost:5432/smartmaintenance` |
| `JWT_SECRET_KEY` | `str` | Clave para firmar los JWT; en `staging`/`production` se exigen 32+ caracteres y que no sea de ejemplo | `${JWT_SECRET_KEY}` |
| `JWT_ALGORITHM` | `str` | Algoritmo criptográfico | `HS256` |
| `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` | `int` | Expiración del access token | `30` |
| `JWT_REFRESH_TOKEN_EXPIRE_DAYS` | `int` | Expiración del refresh token (de un solo uso) | `7` |
| `ENVIRONMENT` | `str` | `development`, `test`, `staging` o `production` (estos dos validan secretos y BD al arrancar) | `development` |
| `CORS_ORIGINS` | `str` | Orígenes permitidos, separados por comas; `*` se ignora | `http://localhost:3000,http://localhost:5173` |
| `ROOT_PATH` | `str` | Subruta detrás del proxy inverso | vacío (`/smartmaintenance` en el VPS) |
| `EXPORTS_DIR` | `path` | Reportes generados, fuera de git y de la raíz web | `exports` |
| `EVIDENCE_DIR` | `path` | Evidencias y selfies (`<empresa>/<uuid>.webp`) | `evidence` |
| `EVIDENCE_MAX_BYTES` | `int` | Tamaño máximo de cada foto original | `10485760` |
| `IMAGE_MAX_SIDE` | `int` | Lado mayor de la imagen guardada, en píxeles | `1600` |
| `WEBP_QUALITY` | `int` | Calidad WebP (1–100) | `75` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_USE_TLS` | `str`/`int`/`bool` | Correo saliente (Gmail: `smtp.gmail.com`, 587, STARTTLS y contraseña de aplicación). `SMTP_HOST` vacío desactiva el envío | `smtp.gmail.com` |
| `PUBLIC_APP_URL` | `str` | Dirección pública de la app, para los enlaces de los correos (recuperación de contraseña) | `https://example.com/smartmaintenance` |
| `ALERT_EMAIL_DAILY_LIMIT` | `int` | Máximo de correos de alertas al día | `450` |
| `ALERT_EMAIL_HOUR_UTC` | `int` | Hora UTC del correo diario de alertas; vacío = ejecutarlo con cron (`python -m app.jobs.daily_alerts`) | `6` |

---

## Autenticación y Seguridad

- **Flujo de Registro (`POST /api/v1/auth/register`)**:
  - Crea la empresa (`empresa_id`).
  - Inicializa los 7 roles estándar del sistema (`OWNER`, `ADMIN`, `WORKSHOP_MANAGER`, `SUPERVISOR`, `FIELD_TECHNICIAN`, `OPERATOR`, `EXTERNAL_CLIENT`).
  - Asigna permisos funcionales por defecto a cada rol.
  - Registra al usuario como `is_owner = True` y le asigna el rol `OWNER`.
  - Retorna un par `Access Token` y `Refresh Token`.
- **Criptografía**: Las contraseñas se hashean utilizando `Argon2` o `Bcrypt` con salt único.
- **Tokens**:
  - `Access Token`: Caducidad corta (60 minutos), incluye `sub` (user_id) y `company_id`.
  - `Refresh Token`: Caducidad extendida (7 días), almacenado de forma segura para renovación transparente.

---

## Multi-Tenancy y Aislamiento de Datos

El backend aplica un aislamiento riguroso en cada consulta:
1. `CurrentUser` extrae el usuario autenticado y su `company_id` desde el token.
2. Cada llamada a los repositorios inyecta el filtro `company_id == actor.company_id`.
3. Cualquier intento de consulta o manipulación de un recurso perteneciente a otra empresa (`equipment_id`, `work_order_id`, etc.) retorna un error `404 Not Found`.

---

## Sistema de Roles y Permisos (RBAC)

### 1. Catálogo de Módulos
Existen 8 módulos funcionales definidos en el sistema:
`USERS`, `ROLES`, `EQUIPMENT`, `MAINTENANCE`, `WORK_ORDERS`, `REPORTS`, `INCIDENTS`, `SIGNATURES`.

### 2. Acciones Granulares
Cada módulo evalúa 4 posibles operaciones:
- `read` (Lectura)
- `write` (Creación y edición)
- `delete` (Eliminación / archivo)
- `approve` (Aprobación y visto bueno)

### 3. Guard de Seguridad
Se utiliza la dependencia declarativa `require_permission`:
```python
@router.post(
    "",
    response_model=WorkOrderRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_permission("WORK_ORDERS", "write"))],
)
async def create_work_order(...) -> WorkOrderRead:
    ...
```

---

## Catálogo de Endpoints de la API

| Prefijo de Ruta | Etiqueta | Descripción |
| :--- | :--- | :--- |
| `/api/v1/auth` | **Auth** | Login, registro de tenant, refresco de sesión y perfil propio (`/me`). |
| `/api/v1/companies` | **Companies** | Consulta y actualización de datos de la empresa (solo `OWNER`). |
| `/api/v1/users` | **Users** | Gestión de usuarios, asignación de roles y cargas de trabajo. |
| `/api/v1/roles` | **Roles** | Catálogo de roles, asignación interactiva de permisos modulares. |
| `/api/v1/permissions`| **Permissions**| Catálogo de módulos y permisos del sistema. |
| `/api/v1/equipment` | **Equipment** | Inventario de máquinas, fichas técnicas, bitácora y QR codes. |
| `/api/v1/maintenance`| **Maintenance**| Tipos de mantenimiento y planes preventivos periódicos. |
| `/api/v1/work-orders`| **Work Orders**| OTs, checklists de tareas, carga de evidencias y firmas digitales. |
| `/api/v1/incidents` | **Incidents** | Reporte ágil de fallas operativas y conversión a órdenes de trabajo. |
| `/api/v1/reports` | **Reports** | Indicadores KPI de mantenimiento (MTBF, MTTR) y generación de PDF. |
| `/api/v1/alerts` | **Alerts** | Centro de alertas y notificaciones de mantenimiento. |
| `/api/v1/audit` | **Audit** | Bitácora inmutable de eventos del sistema. |

---

## Esquemas Pydantic V2

Todos los esquemas heredan de `BaseModel` o `ORMModel` (con `ConfigDict(from_attributes=True)`):
- **Creación / Actualización**: `UserCreate`, `WorkOrderCreate`, `WorkOrderUpdate`, `EquipmentCreate`, etc.
- **Lectura / Respuesta**: `UserRead`, `WorkOrderRead`, `EquipmentRead`, `ReportPreviewData`, etc.
- **Tipado Estricto**: Uso de `datetime`, `int | None`, `float | None` y `StrEnum`.

---

## Capa de Repositorios y Servicios

- **Repositorios**:
  - `UserRepository`, `RoleRepository`, `EquipmentRepository`, `WorkOrderRepository`, `ReportRepository`, `AuditRepository`.
  - Encapsulan consultas SQL optimizadas (`select`, `scalars`, joins con relaciones).
- **Servicios**:
  - `AuthService`: Generación de tokens, registro de tenants con roles por defecto.
  - `PermissionService`: Inicialización de catálogo del sistema y matrices de roles.
  - `WorkOrderService`: Ciclo de vida de órdenes, validación de técnicos y auto-asignación de estados.
  - `ReportService`: Cálculo analítico de confiabilidad (MTTR, MTBF, Disponibilidad) y generación de PDFs con `fpdf2`.

---

## Ciclo de Vida de la Aplicación (`lifespan`)

El esquema de PostgreSQL lo gestionan las migraciones Alembic (`migrations/`). Ejecuta `alembic upgrade head` desde `backend/` antes de arrancar; la imagen Docker lo hace en cada inicio. La primera migración (`0001`) también actualiza en su sitio una BD creada antes de Alembic.

Al arrancar la aplicación en `app/main.py`:
1. Con PostgreSQL, comprueba que la BD esté en la última revisión; si no, se niega a arrancar. Con SQLite (pruebas), crea las tablas con `create_all`.
2. Con un advisory lock (varios procesos a la vez), llama a `PermissionService.ensure_system_catalog()` para que existan los 8 módulos y sus permisos.
3. Sincroniza las matrices de permisos por defecto de los roles del sistema y los tipos de mantenimiento base.
4. Si `ALERT_EMAIL_HOUR_UTC` tiene valor, arranca la tarea del correo diario de alertas (C-14): se ejecuta al arrancar y luego cada día a esa hora. Es idempotente: cada usuario recibe el resumen de un día una sola vez.

---

## Motor de Generación de Reportes PDF (`fpdf2`)

`ReportService.generate_pdf_report` produce un documento formal con diseño industrial:
- **Encabezado Corporativo**: Logotipo, Razón Social, NIT, fecha y número de informe.
- **Resumen Ejecutivo de Confiabilidad**: Cajas con métricas MTBF, MTTR, Disponibilidad (%) y Total de OTs.
- **Tabla de Activos Intervenidos**: Código, Nombre, Ubicación, Criticidad y Estado.
- **Análisis de Tendencias y Observaciones**: Diagnóstico técnico del período.
- **Detalle de Órdenes y Firmas Digitales**: Detalle por OT con técnico responsable y estado de aprobación.

---

## Gestión Segura de Evidencias Multimedia

- Fotos de inicio (`BEFORE`) y de fin (`AFTER`), de 1 a 10 por etapa, en una subida multipart todo o nada (`POST /api/v1/work-orders/{order_id}/evidences` con `stage` y `files`). Solo sube el técnico asignado con la OT `IN_PROGRESS`.
- `app/services/images.py`: formato real por *magic bytes* (JPEG, PNG, WebP), límite de 40 MP contra bombas de descompresión, orientación EXIF aplicada y todos los metadatos eliminados; se guarda un WebP (`IMAGE_MAX_SIDE`, `WEBP_QUALITY`). Cada original admite hasta `EVIDENCE_MAX_BYTES`.
- Almacenamiento fuera del web root en `EVIDENCE_DIR/<company_id>/<uuid>.webp` (`app/services/evidence_files.py`); al borrar la evidencia se borra el archivo.
- Lectura solo con sesión y filtrada por empresa: `GET /api/v1/evidences/{id}/file` (`Cache-Control: private`). Las respuestas JSON nunca incluyen el contenido ni la ruta.
- Solo el técnico asignado pasa una OT a `IN_REVIEW` (403) y solo con al menos una foto de inicio y una de fin (409). Las evidencias se borran únicamente con la OT `IN_PROGRESS`.
- Revisión del cierre (C-27): `POST /work-orders/{id}/submit` (técnico asignado), `/approve` (firma + selfie, `SUPERVISOR` o `WORKSHOP_MANAGER` distinto del técnico), `/reject` (motivo) y `/approve-exception` (propietario o ADMIN, sin selfie, con justificación). `PATCH` nunca lleva a `IN_REVIEW` ni a `COMPLETED`; una OT completada es de solo lectura. Las selfies (`EVIDENCE_DIR/<company_id>/selfies/`) solo las ven propietario, ADMIN, SUPERVISOR y WORKSHOP_MANAGER (`GET /signatures/{id}/selfie`).
- La conversión corre en un hilo aparte (no bloquea el event loop) y la subida bloquea la fila de la OT antes de volver a contar, así que dos subidas simultáneas no superan las 10 fotos por etapa.

---

## Auditoría y Trazabilidad

Cada operación de creación, modificación o eliminación sensible queda registrada en la tabla `auditoria` mediante `AuditService.log_event` con:
- `usuario_id`, `empresa_id`
- `tabla_afectada`, `registro_id`
- `accion` (`INSERT`, `UPDATE`, `DELETE`, `LOGIN`, `LOGOUT`)
- `ip_address` y `timestamp`

---

## Ejecución de Pruebas TDD (`pytest`)

```powershell
cd backend
$env:PYTHONPATH="."
.\venv\Scripts\python -m pytest -v
```

### Casos de Prueba Clave:
- `tests/test_api.py`: Flujos completos de autenticación, equipos, órdenes, incidentes y reportes.
- `tests/test_multi_tenant_isolation.py`: Verificación de aislamiento estricto entre diferentes tenants.
- `tests/test_rbac_real.py`: Validación de guards de permisos y restricciones de roles.
- `tests/test_evidence_security.py`: Protección y servicio seguro de archivos multimedia.
- `tests/test_reports_professional.py`: Renderizado de PDF, XLSX y CSV.
- `tests/test_kpis.py`: Fórmulas de MTTR, MTBF, disponibilidad y cumplimiento en SQL (también en PostgreSQL), índices y costo constante del dashboard.
- `tests/test_work_order_review.py`, `tests/test_evidence_stages.py`: Revisión del cierre con firma y selfie, y evidencias de inicio y fin.
- `tests/test_migrations.py`: Migraciones Alembic frente a los modelos (con `TEST_POSTGRES_URL`).
- `tests/test_openapi_contract.py`: Deriva del contrato frente a `openapi-baseline.json`.

Las pruebas que necesitan PostgreSQL se omiten si `TEST_POSTGRES_URL` no apunta a una base desechable. Prueba de carga: [`docs/load-test.md`](docs/load-test.md).

---

## Reglas de Desarrollo Backend

1. **Nunca escribir consultas SQL directas en routers**: Toda la lógica debe residir en `services` y el acceso a datos en `repositories`.
2. **Siempre aplicar aislamiento multi-tenant**: Ninguna consulta debe ejecutarse sin filtrar por `company_id` (a excepción del login inicial).
3. **Validación estricta de técnicos**: Solo colaboradores con rol técnico o supervisor pueden ser asignados a órdenes de trabajo (el `OWNER` está estrictamente excluido).
4. **Respuestas tipadas**: Todas las funciones de endpoint deben declarar explícitamente `response_model` y tipo de retorno.
5. **Formateo y Linting**: Mantener el código verificado con `ruff check app tests`.
