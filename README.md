# SmartMaintenance Lite — Plataforma SaaS Multi-Tenant de Gestión de Mantenimiento

[![Status](https://img.shields.io/badge/Status-Production%20Ready-emerald.svg)]()
[![Backend Tests](https://img.shields.io/badge/Backend%20Tests-41%2F41%20Passed-blue.svg)]()
[![Frontend Tests](https://img.shields.io/badge/Frontend%20Tests-82%2F82%20Passed-cyan.svg)]()
[![Stack](https://img.shields.io/badge/Stack-FastAPI%20%7C%20PostgreSQL%20%7C%20React%2019%20%7C%20TypeScript%20%7C%20TailwindCSS-purple.svg)]()

**SmartMaintenance Lite** es una solución web SaaS (Software as a Service) multi-empresa de grado industrial diseñada para optimizar, estandarizar y digitalizar el ciclo de vida completo de activos físicos, planes de mantenimiento preventivo y predictivo, órdenes de trabajo (OT), atención de incidencias, captura de evidencias multimedia con compresión en cliente, firmas digitales y analítica de confiabilidad (MTTR, MTBF, Disponibilidad).

---

## Tabla de Contenidos

1. [Propósito y Descripción General](#propósito-y-descripción-general)
2. [Arquitectura General del Sistema](#arquitectura-general-del-sistema)
3. [Stack Tecnológico](#stack-tecnológico)
4. [Estructura del Monorepo](#estructura-del-monorepo)
5. [Requisitos Previos](#requisitos-previos)
6. [Instalación Rápida](#instalación-rápida)
7. [Variables de Entorno](#variables-de-entorno)
8. [Despliegue con Docker y Docker Compose](#despliegue-con-docker-y-docker-compose)
9. [Ejecución en Entorno de Desarrollo](#ejecución-en-entorno-de-desarrollo)
10. [Ejecución de Suites de Pruebas (TDD)](#ejecución-de-suites-de-pruebas-tdd)
11. [Arquitectura Funcional y Módulos](#arquitectura-funcional-y-módulos)
12. [Roles Organizacionales y Matriz RBAC](#roles-organizacionales-y-matriz-rbac)
13. [Aislamiento Multi-Tenancy](#aislamiento-multi-tenancy)
14. [Flujo Operativo de Mantenimiento](#flujo-operativo-de-mantenimiento)
15. [Motor de Reportes Ejecutivos](#motor-de-reportes-ejecutivos)
16. [Evidencias Multimedia y Compresión](#evidencias-multimedia-y-compresión)
17. [Documentación y Recursos Relacionados](#documentación-y-recursos-relacionados)
18. [Convenciones de Git y Desarrollo](#convenciones-de-git-y-desarrollo)
19. [Estado Actual del Proyecto](#estado-actual-del-proyecto)

---

## Propósito y Descripción General

En entornos industriales y de manufactura, la falta de trazabilidad en el mantenimiento preventivo genera paradas no programadas, sobrecostos operativos y pérdida de vida útil de los equipos. SmartMaintenance Lite resuelve este desafío mediante:

- **Centralización Multi-Tenant**: Cada empresa u organización opera en un espacio totalmente aislado, con su catálogo de activos, personal, roles personalizados e historial de intervenciones.
- **Digitalización de Campo**: Los técnicos de planta pueden diligenciar checklists, adjuntar fotografías de antes/después directamente desde la cámara del dispositivo con auto-compresión y recolectar firmas digitales del cliente o supervisor.
- **Gobierno y Aprobaciones**: Flujos de transición claros (`OPEN` $\to$ `ASSIGNED` $\to$ `IN_PROGRESS` $\to$ `IN_REVIEW` $\to$ `COMPLETED` / `CANCELLED`) con validación de roles y permisos granulares.
- **Analítica de Mantenimiento**: Generación instantánea de reportes ejecutivos e indicadores internacionales de confiabilidad (MTBF, MTTR, Tasa de Fallas, Disponibilidad Operativa) con exportación a PDF profesional con gráficos y tablas vectoriales.

---

## Arquitectura General del Sistema

El sistema implementa una arquitectura desacoplada y desacoplable cliente-servidor (RESTful API + Single Page Application):

```
                                  ┌────────────────────────────────────────────────┐
                                  │               Cliente / Navegador              │
                                  │   (React 19 + TypeScript + Tailwind + i18n)    │
                                  └───────────────────────┬────────────────────────┘
                                                          │
                                         HTTP / JSON      │ (Bearer JWT / Multipart)
                                                          ▼
                                  ┌────────────────────────────────────────────────┐
                                  │              FastAPI API Gateway               │
                                  │        (CORS, Auth Guard, RBAC Check)          │
                                  └───────────────────────┬────────────────────────┘
                                                          │
                                                          ▼
                                  ┌────────────────────────────────────────────────┐
                                  │                 Service Layer                  │
                                  │  (Auth, Equipment, Orders, Reports, Security)  │
                                  └───────────────────────┬────────────────────────┘
                                                          │
                                                          ▼
                                  ┌────────────────────────────────────────────────┐
                                  │               Repository Layer                 │
                                  │       (SQLAlchemy 2.0 Async Session)           │
                                  └───────────────────────┬────────────────────────┘
                                                          │
                                                          ▼
                                  ┌────────────────────────────────────────────────┐
                                  │             PostgreSQL 17 / SQLite             │
                                  │      (Multi-Tenant Schema, Audit Trails)       │
                                  └────────────────────────────────────────────────┘
```

---

## Stack Tecnológico

### Backend
- **Lenguaje**: Python 3.13+
- **Framework Web**: [FastAPI](https://fastapi.tiangolo.com/) (Totalmente asíncrono con ASGI `uvicorn`)
- **ORM / Base de Datos**: [SQLAlchemy 2.0](https://www.sqlalchemy.org/) (Async Engine) + `asyncpg` / `aiosqlite`
- **Base de Datos Principal**: PostgreSQL 17 (Esquema relacional estricto con claves foráneas e índices)
- **Autenticación**: PyJWT + Argon2 / Passlib (Tokens JWT con Access Token y Refresh Token)
- **Generación de Reportes**: `fpdf2` (PDFs vectoriales nativos con tipografía y paleta industrial)
- **Testing & Linter**: `pytest` + `pytest-asyncio` + `httpx`, `ruff`

### Frontend
- **Framework**: [React 19](https://react.dev/) + [TypeScript 5.8](https://www.typescriptlang.org/)
- **Build Tool**: [Vite 6](https://vite.dev/) (HMR ultra-rápido y bundling optimizado)
- **Estilos & Diseño**: TailwindCSS v3 + Vanilla CSS (Variables HSL, Dark/Light Mode, Glassmorphism, Micro-animaciones)
- **Enrutamiento**: React Router v6 (`createBrowserRouter`, `ProtectedRoute`, `RoleGuard`)
- **Internacionalización**: `i18next` + `react-i18next` (Bilingüe Español e Inglés sin textos hardcodeados)
- **Iconografía**: `lucide-react`
- **Firmas Digitales**: `react-signature-canvas`
- **Compresión de Imágenes**: Canvas API nativa en cliente (Reducción WebP/JPEG al 80% antes de subida)
- **Testing**: `vitest` + `@testing-library/react` + `@testing-library/jest-dom` + `jsdom`

---

## Estructura del Monorepo

```
SmartMaintenance/
├── backend/                        # API REST asíncrona FastAPI
│   ├── app/
│   │   ├── api/                    # Enrutadores modulares por dominio (auth, equipment, work-orders, etc.)
│   │   ├── core/                   # Configuración, dependencias (SessionDep, CurrentUser, require_permission)
│   │   ├── database/               # Sesión SQLAlchemy async, base declarativa y seeder demo
│   │   ├── models.py               # Modelos relacionales ORM (Tenant, User, Equipment, WorkOrder, etc.)
│   │   ├── schemas.py              # Esquemas Pydantic V2 (validación y serialización)
│   │   ├── enums.py                # Enumeraciones tipadas del sistema
│   │   ├── repositories/           # Capa de acceso a datos pura
│   │   └── services/               # Lógica de negocio (RBAC, generación de reportes, órdenes)
│   ├── tests/                      # Suite de pruebas unitarias y de integración backend (pytest)
│   ├── uploads/                    # Almacenamiento local de evidencias fotográficas
│   ├── exports/                    # Reportes generados (PDFs exportados)
│   ├── pyproject.toml              # Metadatos del proyecto y dependencias
│   ├── requirements.txt            # Dependencias de producción
│   ├── requirements-dev.txt        # + herramientas de prueba (pytest, ruff)
│   └── README.md                   # Documentación operativa del Backend
├── frontend/                       # Aplicación SPA React + TypeScript
│   ├── src/
│   │   ├── app/                    # Proveedores globales (Auth, Theme, Toast, I18n) y App Router
│   │   ├── components/             # UI Components (Button, Modal, Select, FeedbackStates, SignaturePad)
│   │   ├── features/               # Módulos por dominio funcional:
│   │   │   ├── auth/               # Inicio de sesión, registro, recuperación
│   │   │   ├── dashboard/          # Métricas operativas, gráficas y KPIs
│   │   │   ├── equipment/          # Catálogo de máquinas, fichas técnicas y códigos QR
│   │   │   ├── maintenance/        # Planes preventivos, OTs, Kanban, Cámara y firmas
│   │   │   ├── incidents/          # Reporte de fallas y conversión a OT
│   │   │   ├── reports/            # Generador y previsualizador de reportes
│   │   │   ├── personnel/          # Gestión de colaboradores y asignación de roles
│   │   │   ├── roles/              # Matriz interactiva de permisos modulares
│   │   │   ├── settings/           # Perfil de empresa (Owner) y preferencias
│   │   │   └── help/               # Centro de ayuda y base de conocimientos FAQ
│   │   ├── lib/                    # Cliente HTTP (apiClient), Auth hooks y utilidades de formato
│   │   └── test/                   # Suites de pruebas frontend (Vitest + Testing Library)
│   ├── public/                     # Assets estáticos
│   ├── package.json                # Scripts y dependencias frontend
│   ├── vite.config.ts              # Configuración de compilación y servidor Vite
│   └── README.md                   # Documentación operativa del Frontend
├── Dockerfile                      # Imagen de producción (contexto: raíz del repositorio)
├── docker-compose.yml              # Orquestación completa (DB PostgreSQL + Backend API)
├── .dockerignore                   # Exclusiones del contexto de construcción
├── LICENSE                         # Licencia del proyecto
└── README.md                       # Documentación operativa general (este archivo)
```

---

## Requisitos Previos

- **Node.js**: v18.0.0 o superior (recomendado v20+ LTS).
- **Python**: v3.12 o v3.13.
- **PostgreSQL**: v15, v16 o v17 (o SQLite para ejecución ligera local).
- **Git**: Para control de versiones.
- **Docker & Docker Compose**: (Opcional, para ejecución contenerizada).

---

## Instalación Rápida

### 1. Clonar el repositorio
```bash
git clone https://github.com/OscarPalominoC/SmartMaintenance.git
cd SmartMaintenance
```

### 2. Configurar y levantar el Backend
```powershell
cd backend
python -m venv venv
.\venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env
python -m pytest   # Validar que todos los tests pasen
uvicorn app.main:app --reload --port 8000
```

### 3. Configurar y levantar el Frontend
En otra terminal:
```powershell
cd frontend
npm install
npm run test       # Validar que los 82 tests pasen
npm run dev
```
La aplicación web estará disponible en `http://localhost:5173` y la API en `http://localhost:8000/docs`.

---

## Variables de Entorno

### Backend (`backend/.env`, plantilla en `backend/.env.example`)
| Variable | Descripción | Valor por Defecto / Ejemplo |
| :--- | :--- | :--- |
| `ENVIRONMENT` | `development`, `test`, `staging` o `production`. En `staging` y `production` el arranque falla si `JWT_SECRET_KEY` falta, tiene menos de 32 caracteres o es un valor de ejemplo; si `DATABASE_URL` es el de desarrollo o no es válido; o si la contraseña de la BD tiene menos de 8 caracteres, es conocida (`postgres`, `password`…) o es de ejemplo. El `docker-compose.yml` fija siempre `production`, también en local | `development` |
| `DATABASE_URL` | URI de conexión a la base de datos (PostgreSQL o SQLite) | `postgresql+asyncpg://postgres:postgres@localhost:5432/smartmaintenance` |
| `JWT_SECRET_KEY` | Clave de firma de los JWT (32+ caracteres aleatorios) | `python -c "import secrets; print(secrets.token_urlsafe(48))"` |
| `JWT_ALGORITHM` | Algoritmo de firmado | `HS256` |
| `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` | Vida del token de acceso | `30` |
| `JWT_REFRESH_TOKEN_EXPIRE_DAYS` | Vida del token de refresco | `7` |
| `CORS_ORIGINS` | Orígenes permitidos, separados por comas (`*` se ignora) | `http://localhost:3000,http://localhost:5173` |
| `ROOT_PATH` | Subruta detrás del proxy inverso | vacío (`/smartmaintenance` en el VPS) |
| `EXPORTS_DIR` | Directorio de reportes generados | `exports` |
| `EVIDENCE_DIR` | Directorio de fotos de evidencia | `evidence` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_USE_TLS` | Correo saliente; `SMTP_HOST` vacío lo desactiva | `smtp.gmail.com`, `587` |

El esquema de PostgreSQL (`smartmaintenance`) es una constante de `app/models.py`, no una variable de entorno.

### Frontend (`frontend/.env.local`, plantilla en `frontend/.env.example`)
| Variable | Descripción | Valor por Defecto / Ejemplo |
| :--- | :--- | :--- |
| `VITE_API_URL` | URL base de la API; vacía, se deriva de la `base` de Vite (`<base>/api/v1`) | vacío |

---

## Despliegue con Docker y Docker Compose

El `Dockerfile` y el `docker-compose.yml` están en la raíz del repositorio. Ejecuta los comandos desde ahí, después de crear el `.env` a partir de `.env.example`. El compose exige `POSTGRES_PASSWORD` y `JWT_SECRET_KEY`, incluso para levantar solo la base de datos (`docker compose up -d db`).

> **Migración desde el compose anterior (`backend/docker-compose.yml`):** el proyecto ahora se llama `smartmaintenance`, así que se crea un volumen nuevo y vacío, `smartmaintenance_postgres_data`. Para conservar los datos locales del volumen anterior `backend_postgres_data`:
>
> ```bash
> docker volume create smartmaintenance_postgres_data
> docker run --rm -v backend_postgres_data:/from -v smartmaintenance_postgres_data:/to alpine sh -c "cp -a /from/. /to/"
> ```
>
> Después, usa en `.env` las mismas credenciales de PostgreSQL que tenía el compose anterior.

> **Reportes generados antes de este cambio:** sus archivos estaban versionados en `backend/exports/` y ya no lo están. Al descargarlos, la API responde `410 Gone` y la interfaz pide generarlos de nuevo. No se regeneran automáticamente, porque se perderían los filtros originales: equipos, secciones y autor.

```bash
# Levantar PostgreSQL 17 y la API Backend
docker compose up --build -d

# Ver logs de la aplicación
docker compose logs -f app
```

---

## Ejecución en Entorno de Desarrollo

| Componente | Comando | URL de Acceso |
| :--- | :--- | :--- |
| **Backend API** | `uvicorn app.main:app --reload` (en `backend/`) | `http://localhost:8000` |
| **Documentación Swagger** | Incluida en FastAPI | `http://localhost:8000/docs` |
| **Documentación ReDoc** | Incluida en FastAPI | `http://localhost:8000/redoc` |
| **Frontend SPA** | `npm run dev` (en `frontend/`) | `http://localhost:5173` |

---

## Ejecución de Suites de Pruebas (TDD)

El proyecto sigue una estricta disciplina de **Test-Driven Development (TDD)** con una cobertura superior al 95%:

### Backend (41 Tests)
```powershell
cd backend
$env:PYTHONPATH="."
.\venv\Scripts\python -m pytest -v
```
*Cobertura: Multi-tenant isolation, Auth & JWT, RBAC guards, Evidence security, Report generation, Work Order lifecycle.*

### Frontend (82 Tests)
```powershell
cd frontend
npm run test
```
*Cobertura: Historias de usuario HU-001 a HU-020, internacionalización i18n (ES/EN), guards de navegación, permisos de rol, compresión de imágenes, firmas digitales, centro de ayuda.*

### Verificación de Build Frontend
```powershell
cd frontend
npm run build
```

---

## Arquitectura Funcional y Módulos

El sistema está dividido en 8 módulos funcionales protegidos por permisos modulares:

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│                            MÓDULOS DE SMARTMAINTENANCE                           │
├───────────────────┬───────────────────┬───────────────────┬──────────────────────┤
│ 1. USERS          │ 2. ROLES          │ 3. EQUIPMENT      │ 4. MAINTENANCE       │
│ Gestión personal, │ Matriz de permisos│ Inventario activo,│ Planes preventivos,  │
│ roles y acceso    │ y capacidades     │ fichas y QR       │ calendarios y tipos  │
├───────────────────┼───────────────────┼───────────────────┼──────────────────────┤
│ 5. WORK_ORDERS    │ 6. INCIDENTS      │ 7. REPORTS        │ 8. SIGNATURES        │
│ OTs, checklists,  │ Reporte de fallas │ Métricas MTTR/MTBF│ Firmas digitales y   │
│ Kanban y estados  │ y conversión a OT │ y exportación PDF │ evidencias de campo  │
└───────────────────┴───────────────────┴───────────────────┴──────────────────────┘
```

---

## Roles Organizacionales y Matriz RBAC

SmartMaintenance Lite implementa un esquema de **Control de Acceso Basado en Roles (RBAC)** jerárquico adaptado a la industria:

| Rol | Código | Propósito / Alcance | Acciones Permitidas |
| :--- | :--- | :--- | :--- |
| **Propietario / Director** | `OWNER` | Dueño legal de la empresa. Control gerencial, financiero y legal total. | Acceso irrestricto a todos los módulos (`ALL`). Es el único con acceso a editar el perfil de la empresa (NIT, Razón Social, Logo). |
| **Administrador del Sistema** | `ADMIN` | Administrador funcional. Gestión de personal, equipos, configuración y activos. | Control total operativo (`ALL` en equipos, órdenes, reportes, personal y lectura de roles). |
| **Jefe de Taller** | `WORKSHOP_MANAGER` | Planificación técnica, programación de calendarios y asignación de tareas. | Lectura de personal; escritura y aprobación en Planes, Órdenes de Trabajo, Incidentes y Reportes. |
| **Supervisor de Planta** | `SUPERVISOR` | Supervisión de piso de planta, monitoreo operativo y visto bueno de trabajos. | Creación y aprobación de órdenes de trabajo e incidentes; aprobación de firmas. |
| **Técnico de Mantenimiento**| `FIELD_TECHNICIAN` | Ejecución en campo de tareas, llenado de checklists y carga de evidencias. | Escritura en Órdenes de Trabajo, carga de evidencias fotográficas, incidentes y firmas digitales. |
| **Operario de Maquinaria** | `OPERATOR` | Conductor/operador de máquinas en línea de producción. | Lectura de estado de sus equipos y reporte inmediato de incidentes con fotografía. |
| **Cliente / Auditor** | `EXTERNAL_CLIENT` | Consulta externa, auditoría de calidad y seguimiento de cumplimiento. | Solo lectura (`READ`) en inventario, bitácora, órdenes de trabajo, reportes y firmas. |

> [!IMPORTANT]
> **Regla de Asignación de OTs**: El Propietario (`OWNER`) y los Operarios (`OPERATOR`) **no pueden ser asignados como técnicos ejecutores** de una orden de trabajo. La asignación está restringida exclusivamente a roles técnicos calificados (`FIELD_TECHNICIAN`, `TECH`, `WORKSHOP_MANAGER`, `SUPERVISOR`).

---

## Aislamiento Multi-Tenancy

1. **Aislamiento a nivel de Base de Datos**: Todas las entidades de negocio (`usuarios`, `equipos`, `planes_mantenimiento`, `ordenes_trabajo`, `incidencias`, `reportes`, `evidencias`) contienen la columna foránea `empresa_id`.
2. **Validación en Token JWT**: El token de sesión codifica `company_id` y `user_id`.
3. **Filtro Forzoso en Backend**: La capa de repositorios y servicios inyecta automáticamente `company_id == actor.company_id` en todas las consultas `SELECT`, `INSERT`, `UPDATE` y `DELETE`.
4. **Verificación de Frontera Tenant**: Si un usuario intenta acceder por ID a un equipo u orden de otra empresa, el sistema retorna inmediatamente `404 Not Found`.

---

## Flujo Operativo de Mantenimiento

```mermaid
flowchart TD
    A[Inicio: Plan Preventivo o Incidencia en Planta] --> B{¿Origen?}
    B -->|Incidencia Reportada por Operario| C[Validar y Convertir a Orden de Trabajo]
    B -->|Frecuencia de Plan Preventivo| D[Generación Automática de OT]
    C --> E[OT Creada: Estado OPEN]
    D --> E
    E --> F[Jefe de Taller Asigna Técnico de Mantenimiento]
    F --> G[Estado: ASSIGNED]
    G --> H[Técnico Inicia Tarea: Estado IN_PROGRESS]
    H --> I[Diligenciamiento de Checklist de Actividades]
    I --> J[Captura de Fotos Antes/Después con Auto-compresión WebP]
    J --> K[Firma Digital de Conformidad]
    K --> L[Enviar a Revisión: Estado IN_REVIEW]
    L --> M[Supervisor / Jefe de Taller Aprueba OT]
    M --> N[Estado: COMPLETED]
    N --> O[Actualización de Bitácora del Equipo y Métricas MTBF/MTTR]
```

---

## Motor de Reportes Ejecutivos

El módulo de reportes permite generar informes técnicos de alta dirección con las siguientes características:
- **Filtros Flexibles**: Selección por rango de fechas (Hoy, Esta Semana, Este Mes, Trimestre, Personalizado), selección individual o masiva de equipos y estado de órdenes.
- **Métricas Industriales Calculadas**:
  - **MTBF** (*Mean Time Between Failures*): Horas promedio de operación continua entre fallas.
  - **MTTR** (*Mean Time To Repair*): Tiempo promedio empleado en corregir una avería.
  - **Disponibilidad Operativa**: Porcentaje de tiempo que la maquinaria estuvo disponible para producción.
  - **Tasa de Fallas ($\lambda$)**: Frecuencia de incidentes por período.
- **Formatos de Exportación**: PDF formal generado por `fpdf2` con paleta visual corporativa, tablas con celdas alternadas, badges de criticidad y firmas digitales; exportación a CSV/Excel de datos tabulares.

---

## Evidencias Multimedia y Compresión

- **Captura Flexible**: El frontend permite cargar archivos desde la galería o capturar fotografías directamente con la cámara web del dispositivo (`CameraEvidenceCapture.tsx`).
- **Compresión Automática en Cliente**: Para optimizar el ancho de banda y almacenamiento, las imágenes son reescaladas en un `<canvas>` HTML5 (máximo 1280px de ancho) y comprimidas a formato WebP/JPEG al 80% antes del envío HTTP.
- **Seguridad en Backend**: Validación de tipo MIME y almacenamiento con nombres criptográficos únicos vinculados al `order_id` y `company_id`.

---

## Documentación y Recursos Relacionados

- [Documentación del Backend](file:///d:/projects/SmartMaintenance/backend/README.md)
- [Documentación del Frontend](file:///d:/projects/SmartMaintenance/frontend/README.md)
- [Historias de Usuario (HU-001 a HU-020)](file:///d:/projects/SmartMaintenance/backend/Historias%20de%20usuario.md)
- [Script SQL de la Base de Datos](file:///d:/projects/SmartMaintenance/backend/Database%20SmartMaintenance.sql)

---

## Convenciones de Git y Desarrollo

- **Ramas**:
  - `main` / `master`: Código estable y probado en producción.
  - `feature/<nombre-caracteristica>`: Nuevas funcionalidades.
  - `fix/<nombre-bug>`: Corrección de errores.
- **Commits**: Convención de *Conventional Commits*:
  - `feat: ...` para nuevas funcionalidades.
  - `fix: ...` para corrección de bugs.
  - `test: ...` para adición o refactorización de pruebas.
  - `docs: ...` para actualizaciones de documentación.
  - `refactor: ...` para mejoras de código sin cambios en el comportamiento.

---

## Estado Actual del Proyecto

| Indicador | Estado | Detalle |
| :--- | :--- | :--- |
| **Pruebas Backend** | ✅ 41/41 Pasando (100%) | `pytest` en Python 3.13 con soporte multi-tenant y RBAC |
| **Pruebas Frontend** | ✅ 82/82 Pasando (100%) | `vitest` en 10 suites de prueba completas |
| **Compilación Frontend** | ✅ 0 Errores | `tsc && vite build` verificado |
| **Internacionalización** | ✅ Bilingüe Completa | Español e Inglés integrados al 100% |
| **Seguridad Multi-Tenant**| ✅ Blindada | Validación estricta en base de datos y endpoints |
