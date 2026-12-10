# SmartMaintenance Lite

SaaS multi-tenant para gestionar mantenimiento de equipos: activos, planes preventivos, órdenes de trabajo (OT), incidentes, evidencias con cámara, firmas digitales y reportes PDF de confiabilidad (MTBF, MTTR, disponibilidad). Monorepo con `backend/` (API) y `frontend/` (SPA).

Idioma de trabajo: español. La UI es bilingüe (es/en).

## Stack

| Capa | Tecnología |
|---|---|
| Backend | Python 3.13, FastAPI, SQLAlchemy 2 async, Pydantic v2 + pydantic-settings, PyJWT (HS256), pwdlib[argon2], Alembic |
| Base de datos | PostgreSQL 17 (asyncpg) en dev/prod · SQLite (aiosqlite) en tests |
| Frontend | React 18, TypeScript, Vite 6, Tailwind CSS 3, react-router-dom v7, react-i18next, Recharts, lucide-react |
| Pruebas | pytest + pytest-asyncio + httpx · Vitest + React Testing Library + jsdom |

## Comandos

Backend (desde `backend/`, PowerShell):

```powershell
python -m venv venv; .\venv\Scripts\activate
pip install -r requirements-dev.txt
alembic upgrade head          # con PostgreSQL: aplicar migraciones antes de arrancar
alembic revision --autogenerate -m "descripcion"   # nueva migración (revisarla a mano)
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000   # Swagger en /docs
$env:PYTHONPATH="."; .\venv\Scripts\python -m pytest -v       # 555 pruebas
# Pruebas de migraciones contra un PostgreSQL desechable (su esquema se borra):
# $env:TEST_POSTGRES_URL="postgresql+asyncpg://user:pass@127.0.0.1:5432/scratch"
ruff check app tests
python scripts/export_openapi.py --check   # contrato OpenAPI (C-11); si el cambio es intencional: --write, y en el mismo commit domain.ts y services.ts
# Prueba de carga (C-25), contra una BD desechable: scripts/seed_load.py + loadtest/locustfile.py (ver docs/load-test.md)
docker compose up -d db      # desde la RAÍZ: PostgreSQL local (Dockerfile y docker-compose.yml viven en la raíz)
```

Docker (desde la **raíz**; `Dockerfile`, `docker-compose.yml`, `.dockerignore` y `.env.example` viven ahí):

```powershell
Copy-Item .env.example .env       # editar POSTGRES_PASSWORD y JWT_SECRET_KEY
docker compose up -d --build      # db + backend (API, :8005) + frontend (React en nginx, :5178)
docker compose logs -f backend
```

- **Dos contenedores:** el `Dockerfile` tiene los targets `frontend` (build de Vite servido por nginx, `deploy/frontend/nginx.conf.template`, que también reenvía `<base>api/` al backend) y `backend` (solo la API). `app/core/spa.py` sigue disponible si `static/` existe, pero la imagen del backend ya no lo incluye; si se usa, la SPA se registra **después** de todos los routers.
- **Subruta de producción:** `PUBLIC_BASE_PATH=/smartmaintenance/` y `ROOT_PATH=/smartmaintenance`. `PUBLIC_BASE_PATH` se fija al compilar el frontend, así que hay que reconstruir tras cambiarlo. El proxy del VPS recorta el prefijo.
- **Sondas:** `/health/live` y `/health/ready` (verifica la BD). Los puertos se publican solo en `127.0.0.1`.
- **Despliegue y CI (C-21):** `deploy/` contiene el proxy (Caddy o Nginx con HTTPS y HSTS), `backup.sh` y `restore.sh` y el manual. `.github/workflows/ci.yml` ejecuta ruff, mypy, bandit, pip-audit, pytest (con PostgreSQL), npm audit, tsc, vitest, el build y la imagen. mypy usa una lista de deuda en `backend/pyproject.toml`, que solo puede reducirse.

Frontend (desde `frontend/`):

```powershell
npm install
npm run dev      # http://localhost:3000, proxy /api -> http://127.0.0.1:8000
npm test         # vitest run, 438 pruebas
npm run build    # tsc && vite build
```

## Reparto entre agentes (`.claude/agents/`)

La sesión principal corre en Sonnet (`.claude/settings.json`). Hace la mayor parte del trabajo y delega solo cuando ahorra tokens o aporta criterio.

| Situación | Quién | Ejemplos en este repo |
|---|---|---|
| Documentos largos, logs, volcados de error o «¿dónde está X?» | `haiku-intake` primero; no los leas crudos en la sesión principal | `informe.md` (90 KB), `docs/informe/informe-qa-perfiles.md` (45 KB), `backend/Database SmartMaintenance.sql`, la salida larga de pytest o Vitest; ubicar código en `services/reports.py` (54 KB), `services/work_orders.py` (40 KB) o `WorkOrdersPage.tsx` (64 KB) |
| Requisitos ambiguos, diseño de modelo o de contrato API, refactor transversal, bug que resistió 2 intentos | `opus-architect` | Identidad del firmante del cliente (C-30), matriz de permisos, valores nuevos en enums nativos de PostgreSQL, refresh token en cookie HttpOnly (deuda técnica) |
| Implementación acotada, fixes, tests | Sesión principal, o `sonnet-coder` si es un módulo aislado | Un endpoint con su servicio y repositorio, un componente o página, una migración, una tanda de pruebas |
| Correr pruebas, linters, tipos, contrato | `haiku-runner` con los comandos de «Comandos» | `pytest -q`, `npm test`, `ruff check app tests`, `npm run build`, `python scripts/export_openapi.py --check` |
| Revisar el diff antes de cerrar | `/code-review` | Al cerrar un plan o una rama |

- **Tarea simple:** implementar → `haiku-runner`.
- **Tarea grande o ambigua:** `haiku-intake` → `opus-architect` → principal o `sonnet-coder` → `haiku-runner` → `/code-review`.
- No llames a `opus-architect` para trabajo de rutina.
- A los subagentes pásales solo rutas, error exacto, spec y las reglas que apliquen de «Reglas del proyecto»; no la conversación entera.
- `revisor-reglas` (`.claude/agents/revisor-reglas.md`) es de otro proyecto (SOPROTECO: `PLAN.md`, `comun/`, prohíbe PDF y Excel). No lo uses aquí hasta adaptarlo.

## Cómo se escribe código aquí

- **TDD:** primero la prueba que falla, luego el código. Aplica también a `sonnet-coder`. Solo los cambios de configuración, textos o estilo van sin prueba nueva.
- **Sigue lo que ya existe en el backend:**
  - capas `api/<recurso>/router.py` → `services/` → `repositories/`;
  - DTOs `StrictModel` en `schemas.py`, con `not_null(...)` en los `*Update`;
  - permisos con `require_permission`, `require_owner` o `require_owner_or_admin` de `core/dependencies.py`;
  - errores con `HTTPException(detail=...)`;
  - auditoría con `AuditService.record` en la misma transacción;
  - concurrencia con `repository.lock(id)` antes de comprobar y escribir;
  - listados `Page` `{data, meta, links}`;
  - migraciones Alembic que no importan `app.models`.
- **Sigue lo que ya existe en el frontend:**
  - React con páginas en `features/<dominio>/` y primitivas en `components/ui/` (`Button`, `Input`, `Select`, `Modal`, `Card`, `Badge`, `FeedbackStates`, `Pagination`);
  - la API solo vía `lib/api/services.ts` (`getPage`/`getAll`);
  - guardas con `usePermissions` y `ProtectedRoute`;
  - textos con `t()` en `es.json` y `en.json`;
  - fechas y números con `lib/utils/formatters.ts`;
  - iconos de `lucide-react` y gráficos con Recharts;
  - colores solo con los tokens de `tailwind.config.js`. En modo oscuro, el texto claro es `bone` (blanco hueso), nunca `text-white`.
- **Nada a medias:** sin placeholders, sin TODO y sin código comentado. Lo que dependa de una decisión pendiente se pregunta o queda registrado en el plan vigente (`docs/informe/plan-correcciones-qa.md`).
- **Accesibilidad:** WCAG 2.2 AA (contraste ≥ 4.5:1 en claro y oscuro), foco visible y etiquetas, con textos claros.
- **Quién edita qué:** la configuración (`.env*`, `core/config.py`, `tailwind.config.js`, `.claude/settings.json`, `ci.yml`) la editan la sesión principal o `sonnet-coder`, nunca los agentes Haiku.


## Configuración

- Backend: `backend/app/core/config.py` (`Settings`) lee variables de entorno o `backend/.env` (plantilla con todas las variables en `backend/.env.example`). Los valores por defecto son solo para desarrollo: con `ENVIRONMENT=production` (lo fija el compose) el arranque falla si `JWT_SECRET_KEY` es débil o de ejemplo, o si `DATABASE_URL` es el de desarrollo. Nunca subas `.env` ni secretos.
- `tests/conftest.py` fija `ENVIRONMENT=test` y usa una BD SQLite temporal por ejecución (y directorios temporales de exportes y evidencias): todo el código de datos debe funcionar en PostgreSQL **y** en SQLite.
- **Esquema con Alembic** (`backend/migrations/`): en PostgreSQL lo crean y actualizan las migraciones (la imagen ejecuta `alembic upgrade head` antes de uvicorn) y la app se niega a arrancar si la BD no está en la última revisión. SQLite (tests y desarrollo rápido) usa `create_all`. Todo cambio de modelo lleva su migración, que nunca importa `app.models`. `Database SmartMaintenance.sql` es solo referencia.
- **Cuentas demo públicas:** con `DEMO_PASSWORD` definido, `GET /auth/demo-accounts` (público) y el login muestran una cuenta por rol de la empresa ficticia; `python -m app.jobs.demo` la crea o restaura sin borrar nada ni tocar otras empresas (`services/demo.py`). Vacío = desactivado. No hay seeder destructivo.
- Frontend: la URL de la API se deriva de la `base` de Vite (`lib/api/basePath.ts`: `<base>/api/v1`); `VITE_API_URL` la sobreescribe. CORS por entorno con `CORS_ORIGINS` (por defecto `localhost:3000` y `localhost:5173`).
- Alias TS/Vite: `@` → `frontend/src`.

## Arquitectura

**Backend** `backend/app/`: `api/<recurso>/router.py` → `services/<recurso>.py` → `repositories/<recurso>.py` → `models.py`. Los DTOs están en `schemas.py` y los enums en `enums.py`. Las dependencias (`SessionDep`, `CurrentUser`, `require_permission`, `require_owner`, `require_owner_or_admin`) están en `core/dependencies.py`. Todas las rutas van bajo `/api/v1`, salvo las sondas de infraestructura `/health`, `/health/live` y `/health/ready`, que van en la raíz por convención de Docker y monitores.

**Frontend** `frontend/src/`:
- `app/`: router con `ProtectedRoute` y providers (Auth, Theme, Toast).
- `features/<dominio>/`: páginas.
- `components/ui/`: primitivas.
- `lib/api/`: `client.ts` (`apiClient` sobre fetch) y `services.ts`.
- `lib/auth/`: `tokenStorage` y `usePermissions`.
- `lib/i18n/locales/{es,en}.json`.
- `types/domain.ts` y `test/`.

**Diseño visual:** `backend/app/screens/smartmaintenance_lite/DESIGN.md` + `frontend/tailwind.config.js`. No introduzcas paletas ni estilos externos.

## Reglas del proyecto (innegociables)

1. **Multi-tenant:** toda consulta filtra por el `company_id` del usuario autenticado. Si el recurso pertenece a otra empresa, se responde 404.
2. **RBAC en servidor:** los endpoints protegidos usan `require_permission(MODULO, accion)`. El frontend solo oculta acciones; la autoridad es el backend.
   - Roles: `OWNER`, `ADMIN`, `WORKSHOP_MANAGER`, `SUPERVISOR`, `FIELD_TECHNICIAN`, `OPERATOR`, `EXTERNAL_CLIENT`.
   - Módulos: `USERS`, `ROLES`, `EQUIPMENT`, `MAINTENANCE`, `WORK_ORDERS`, `INCIDENTS`, `REPORTS`, `SIGNATURES`.
   - Los permisos son acumulativos (`*_WRITE` incluye lectura; `*_DELETE` y `*_APPROVE` incluyen escritura; `*_ALL` incluye todo). Un rol desactivado no otorga nada.
   - La matriz por defecto (`services/permissions.py`) solo se aplica a roles sin permisos: el arranque nunca pisa lo que editó el propietario. Un cambio de los valores por defecto llega a las empresas existentes con una migración (ejemplo: `0011`). El frontend recarga `/auth/me` al volver el foco y cada minuto.
   - La auditoría (`GET /audit` y los reportes `AUDIT_PACKAGE`) es solo para el propietario o un rol `ADMIN` activo (`RoleRepository.can_view_audit`); no depende de la matriz.
   - Las evidencias y las firmas de las OT se rigen por el módulo `SIGNATURES` (borrar evidencia exige `SIGNATURES:delete`).
3. **Reglas de negocio:** las OT se asignan a quien las ejecuta: `FIELD_TECHNICIAN`, `OPERATOR`, `SUPERVISOR` o `WORKSHOP_MANAGER` (nunca al `OWNER`; `EXECUTOR_ROLES` en `services/work_orders.py`). Crearlas es de `SUPERVISOR`, `WORKSHOP_MANAGER`, `ADMIN` u `OWNER` (403 si no). El perfil de empresa solo lo edita quien tenga `is_owner === true`. Flujo de OT: `OPEN → ASSIGNED → IN_PROGRESS → IN_REVIEW → COMPLETED/CANCELLED`.
   - **Evidencias:** de 1 a 10 fotos de inicio (`BEFORE`) y de 1 a 10 de fin (`AFTER`). El dispositivo envía la foto original y el servidor la convierte a WebP sin EXIF.
   - **Solicitud de cierre:** solo quien está asignado (técnico u operario) pasa la OT a `IN_REVIEW`, y solo si hay fotos de inicio y de fin. `POST /submit` lleva su firma (`{"signature"}`, PNG real), que se guarda como `TECHNICIAN` en la misma transacción; tras un rechazo, el nuevo envío lleva una firma nueva.
   - **Aprobación o rechazo:** solo `SUPERVISOR` o `WORKSHOP_MANAGER`, distinto del técnico asignado. Aprobar exige firma en pantalla y selfie, y deja la OT en `COMPLETED`; rechazar exige un motivo y la devuelve a `IN_PROGRESS`.
   - Nunca se llega a `COMPLETED` por `PATCH` ni desde el Kanban. Endpoints: `POST /work-orders/{id}/submit`, `/approve` (multipart: `signature` PNG + `selfie`), `/reject` (`reason`), `/approve-exception` (propietario o ADMIN, sin cámara, con justificación). `PATCH` solo hace las transiciones de `_PATCH_TRANSITIONS` (`services/work_orders.py`); una OT `COMPLETED` es de solo lectura y las OT se cancelan, no se borran.
   - **Preventivos (C-28):** una OT con `calendar_id` ejecuta una ocurrencia del calendario. Al aprobarla, en la misma transacción, la ocurrencia pasa a `COMPLETED` y, si el plan está activo, se programa la siguiente en fecha de cierre + `frequency_days` (par único `plan_id` + fecha).
   - **Incidente → OT (C-29):** solo con `POST /incidents/{id}/convert`, que crea la OT y cierra el incidente en una transacción y guarda `work_order_id`. Un segundo intento → 409.
   - **Usuarios con historial** (auditoría, incluido un LOGIN, u OT, evidencias, firmas, incidentes o reportes): no se borran (409); se desactivan.
   - **Empresas:** nombre (sin distinguir mayúsculas) y NIT únicos. **Tipos de mantenimiento:** los globales (`company_id` nulo) y los de cada empresa; un tipo propio no puede repetir un código global.
   - En los `*Update`, un `null` explícito en un campo NOT NULL es 422 (`not_null(...)` en `schemas.py`); para no cambiarlo, se omite.
   - **Firmas de la OT (C-30, C-31, C-32):** solo el técnico asignado, con la OT `IN_PROGRESS`, registra `TECHNICIAN` y `CLIENT` (el cliente firma en el dispositivo del técnico, con `signer_name` y `signer_document`); una sola `CLIENT` por OT (la segunda → 409) y no es obligatoria para cerrar. Toda firma es un PNG real y no vacío. La firma del cierre excepcional (propietario o ADMIN) se guarda como `EXCEPTION`.
   - **Alcance del técnico y del operario (C-33):** solo inician sus OT (`ASSIGNED → IN_PROGRESS`) y escriben notas; reasignar, cancelar o cambiar prioridad o fechas es de `SUPERVISOR`, `WORKSHOP_MANAGER`, `ADMIN` u `OWNER` (403 si no).
   - **Calendario preventivo (C-44, C-45):** una ocurrencia se completa solo al aprobar su OT. Se omite con motivo de 10 a 500 caracteres (`SKIPPED`, no cuenta como cumplida ni vencida) o se reprograma (solo `PENDING`/`OVERDUE` sin OT abierta; fecha ocupada → 409); ambas se auditan. No se crea OT sobre una ocurrencia omitida.
   - **Selfies:** visibles solo para `OWNER`, `ADMIN`, `SUPERVISOR` y `WORKSHOP_MANAGER`; se conservan indefinidamente.
4. **Nada de SQL en routers.** La lógica va en `services` y el acceso a datos en `repositories`. Los endpoints declaran `response_model` y el tipo de retorno.
5. **i18n total:** cero textos hardcodeados en JSX. Toda clave nueva se agrega en `es.json` **y** `en.json`. `test/i18nCoverage.test.ts` lo vigila (también toasts, atributos y la paridad de claves). Fechas y números, con `lib/utils/formatters.ts`, que sigue el idioma activo; los nombres que no se traducen van en `lib/brand.ts`.
6. **El frontend llama a la API solo vía `lib/api/services.ts`.** Si cambia la forma de una respuesta, actualiza en el mismo cambio `schemas.py`, `types/domain.ts`, `services.ts` y las pruebas.
7. **TDD:** escribe la prueba primero. No dejes en rojo las suites (555 backend / 438 frontend). Todo endpoint nuevo prueba: caso feliz, 401, 403 por rol, 404 de otra empresa y 422.
8. **Reportes y descargas** (PDF): requieren permiso `REPORTS`, filtro por tenant, nombre de archivo generado por el servidor y registro en auditoría.

## Deuda técnica conocida (no empeorar)

- Los tokens JWT se guardan en `localStorage` (`lib/auth/tokenStorage.ts`). El objetivo es un refresh token en cookie HttpOnly y el access token en memoria; ese cambio debe coordinarse entre backend y frontend.
- Paginación (C-24): equipos, OT, incidentes, auditoría y reportes devuelven `{data, meta, links}` con `page[number]`/`page[size]` (máximo 100); en `services.ts`, `getPage()` pide una página y `getAll()` recorre las páginas (tope de 50 peticiones). El resto de listados siguen siendo arrays planos. Los errores usan `HTTPException.detail`; RFC 7807 queda como objetivo y debe conservar `detail`.

## Skills del proyecto (`.claude/skills/`)

Usa la skill correspondiente **antes** de escribir o auditar código del área:

| Skill | Cuándo usarla |
|---|---|
| `backend-python-engineer` | Endpoints, schemas, modelos, repositorios, services, auth JWT y pruebas pytest. Contiene `references/convenciones-api.md` (estado actual vs objetivo). |
| `frontend-react-engineer` | Vistas, componentes, consumo de API, guardas RBAC, i18n y pruebas Vitest. |
| `blindaje-codigo-seguridad` | Cambios en auth, permisos, subida de evidencias o firmas, descargas, CORS, Docker; y auditorías de seguridad. |
| `kpi-dashboard-architect` | Dashboards por rol (`features/dashboard/`), KPIs de confiabilidad, `/api/v1/reports/dashboard` y reportes PDF. |
| `ux-ui-qol-auditor` | Mejoras de UX: formularios, tablas, modales, flujos del técnico en campo; auditorías QoL/WCAG. |
| `software-architect-documenter` | Documentación técnica: requisitos, C4, ADRs, STRIDE, RTM. Primero actualiza los documentos existentes (`backend/docs/`, `frontend/docs/`, `Historias de usuario.md`, `SmartMaintenance Backend Plan.md`, README). |

Validadores de las skills (ejecutar antes de entregar):

```powershell
# desde backend/
python ..\.claude\skills\backend-python-engineer\scripts\validar_api_conventions.py --path app/
# desde frontend/
python ..\.claude\skills\frontend-react-engineer\scripts\validar_frontend_react.py --path src/
python ..\.claude\skills\ux-ui-qol-auditor\scripts\validar_qol_frontend.py --dir src/components/
# desde la raíz
python .claude\skills\blindaje-codigo-seguridad\scripts\auditar_codigo_seguridad.py --path backend/app
```

## Git

- Rama principal: `main`. Commits con prefijos convencionales (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`).
- No subas `venv/`, `node_modules/`, `dist/`, `.env`, bases SQLite locales ni capturas de `screens/`.
