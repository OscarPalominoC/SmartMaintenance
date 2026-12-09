# SmartMaintenance Lite — Frontend SPA

[![React](https://img.shields.io/badge/Framework-React%2019-61DAFB.svg)]()
[![TypeScript](https://img.shields.io/badge/Language-TypeScript%205.8-3178C6.svg)]()
[![Vite](https://img.shields.io/badge/Bundler-Vite%206-646CFF.svg)]()
[![TailwindCSS](https://img.shields.io/badge/Styling-TailwindCSS%203-38B2AC.svg)]()
[![Tests](https://img.shields.io/badge/Tests-434%20Passing-success.svg)]()

Frontend Single Page Application (SPA) para **SmartMaintenance Lite**, desarrollado con **React 18**, **TypeScript**, **Vite**, **TailwindCSS** y **i18next**. Ofrece una experiencia de usuario fluida, reactiva, accesible y visualmente premium para la gestión integral de mantenimiento en planta.

---

## Tabla de Contenidos

1. [Arquitectura del Frontend](#arquitectura-del-frontend)
2. [Stack Tecnológico](#stack-tecnológico)
3. [Estructura de Directorios](#estructura-de-directorios)
4. [Instalación y Ejecución](#instalación-y-ejecución)
5. [Enrutamiento y Guards de Seguridad](#enrutamiento-y-guards-de-seguridad)
6. [Autenticación y Gestión de Sesión](#autenticación-y-gestión-de-sesión)
7. [Control de Acceso Basado en Roles (RBAC) en UI](#control-de-acceso-basado-en-roles-rbac-en-ui)
8. [Navegación Dinámica y Responsive Layout](#navegación-dinámica-y-responsive-layout)
9. [Sistema de Diseño y Estética Visual](#sistema-de-diseño-y-estética-visual)
10. [Módulos Funcionales](#módulos-funcionales)
    - [Dashboard Operativo](#dashboard-operativo)
    - [Inventario de Equipos y Fichas Técnicas](#inventario-de-equipos-y-fichas-técnicas)
    - [Órdenes de Trabajo y Tablero Kanban](#órdenes-de-trabajo-y-tablero-kanban)
    - [Captura de Evidencias con Cámara y Auto-Compresión](#captura-de-evidencias-con-cámara-y-auto-compresión)
    - [Firmas Digitales de Conformidad](#firmas-digitales-de-conformidad)
    - [Generador de Reportes Industriales](#generador-de-reportes-industriales)
    - [Centro de Ayuda y Base de Conocimientos FAQ](#centro-de-ayuda-y-base-de-conocimientos-faq)
11. [Internacionalización (i18n) Bilingüe](#internacionalización-i18n-bilingüe)
12. [Testing y Cobertura TDD (`vitest`)](#testing-y-cobertura-tdd-vitest)
13. [Compilación y Validación de Build](#compilación-y-validación-de-build)
14. [Reglas y Convenciones de Desarrollo](#reglas-y-convenciones-de-desarrollo)

---

## Arquitectura del Frontend

El frontend sigue una arquitectura **Feature-Driven** orientada al dominio:

```
src/
├── app/                  # Orquestación global: Router, Providers (Auth, Theme, Toast, I18n)
├── components/           # Componentes UI reutilizables (Botones, Modales, Selects, Spinners, Firma)
├── features/             # Módulos por dominio de negocio (cada feature contiene vistas, componentes y estados)
│   ├── auth/             # Login, Registro, Recuperación
│   ├── dashboard/        # KPIs, métricas de confiabilidad, gráficas
│   ├── equipment/        # Listado de equipos, fichas técnicas, QR
│   ├── maintenance/      # Planes preventivos, OTs, Kanban, cámara y firmas
│   ├── incidents/        # Reporte de incidentes y conversión a OT
│   ├── reports/          # Modal de generación, filtros y previsualización
│   ├── personnel/        # Usuarios y asignación de roles
│   ├── roles/            # Matriz de permisos interactiva
│   ├── settings/         # Perfil de empresa (Owner) y preferencias
│   └── help/             # Centro de ayuda y FAQ accordion
├── lib/                  # Infraestructura: apiClient, storage, formatters, i18n, usePermissions
└── types/                # Modelos y contratos de datos tipados (domain.ts)
```

---

## Stack Tecnológico

- **Framework**: React 18
- **Lenguaje**: TypeScript 5.7
- **Empaquetador / Dev Server**: Vite 6
- **Enrutador**: React Router DOM v6
- **Estilos**: TailwindCSS v3 + CSS Variables HSL + Animaciones
- **Cliente HTTP**: `apiClient` nativo (`fetch` con auto-inyección de Bearer Token y manejo de 401)
- **Internacionalización**: `i18next` + `react-i18next`
- **Iconos**: `lucide-react`
- **Lienzo de Firmas**: `react-signature-canvas`
- **Testing**: `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`

---

## Estructura de Directorios

```
frontend/
├── src/
│   ├── app/
│   │   ├── App.tsx                 # Enrutador principal y rutas protegidas
│   │   └── providers/              # AuthProvider, ThemeProvider, ToastProvider
│   ├── components/
│   │   ├── forms/                  # SignaturePad, etc.
│   │   ├── layout/                 # MainLayout, Sidebar, Navbar
│   │   └── ui/                     # Button, Modal, Select, FeedbackStates
│   ├── features/                   # Páginas y componentes de cada módulo
│   ├── lib/
│   │   ├── api/                    # client.ts y services.ts
│   │   ├── auth/                   # tokenStorage.ts y usePermissions.ts
│   │   ├── i18n/                   # i18n.ts, locales/es.json, locales/en.json
│   │   └── utils/                  # formatters.ts, imageCompressor.ts
│   ├── test/                       # Suites de pruebas automáticas (434 pruebas)
│   ├── types/                      # domain.ts
│   ├── index.css                   # Variables de diseño y estilos globales
│   └── main.tsx                    # Punto de entrada React
├── package.json
├── vite.config.ts
└── tsconfig.json
```

---

## Instalación y Ejecución

```powershell
# 1. Instalar dependencias
npm install

# 2. Ejecutar servidor de desarrollo
npm run dev

# 3. Ejecutar suite de pruebas unitarias
npm run test

# 4. Validar compilación TypeScript y empaquetado de producción
npm run build
```

---

## Enrutamiento y Guards de Seguridad

- **Rutas Públicas**: `/login`, `/register`, `/forgot-password`.
- **Rutas Protegidas (`ProtectedRoute`)**: Valida que el usuario tenga un token JWT válido antes de cargar el layout.
- **Guardia de Permisos (`RoleGuard`)**:
  - Verifica si el usuario tiene permiso para el módulo requerido (`canRead`, `canWrite`, `canApprove`, `isOwner`).
  - Si el usuario no tiene acceso, renderiza la vista `Forbidden403Page` con opciones de navegación segura.

---

## Autenticación y Gestión de Sesión

1. **`AuthProvider`**: Almacena el usuario autenticado, empresa, rol e información de permisos.
2. **`tokenStorage`**: Maneja el almacenamiento seguro del Access Token y Refresh Token en `localStorage`.
3. **`apiClient`**: Intercepta automáticamente las peticiones HTTP agregando la cabecera `Authorization: Bearer <token>` y manejando la expiración de sesión.

---

## Control de Acceso Basado en Roles (RBAC) en UI

El hook personalizado `usePermissions()` provee utilidades reactivas para la interfaz:

```typescript
const { canRead, canWrite, canDelete, canApprove, isOwner, user } = usePermissions();

// Renderizado condicional de acciones
{canWrite('WORK_ORDERS') && (
  <Button onClick={openCreateModal}>Nueva Orden</Button>
)}
```

- **Propietario (`isOwner === true`)**: Acceso administrativo total a todos los módulos y pestañas.
- **Visualización de Perfil de Empresa**: Restringido exclusivamente al `OWNER` en `/settings`.
- **Filtro de Asignación de Técnicos**: Solo usuarios con roles técnicos (`FIELD_TECHNICIAN`, `TECH`, `WORKSHOP_MANAGER`, `SUPERVISOR`) se muestran en los selectores de técnicos. El `OWNER` está excluido de la lista de asignación.

---

## Navegación Dinámica y Responsive Layout

- **Sidebar Dinámico**: Adapta los enlaces visibles según los permisos del usuario (oculta módulos no autorizados).
- **Navbar Superior**:
  - Selector de idioma dinámico (Español / English).
  - Selector de tema (Dark / Light Mode con persistencia).
  - Campana de notificaciones con dropdown interactivo de alertas no leídas.
  - Menú de perfil de usuario con enlace a configuración y cierre de sesión.
- **Mobile First**: Diseño totalmente adaptable a pantallas de escritorio, tablets y teléfonos móviles de operarios.

---

## Sistema de Diseño y Estética Visual

- **Paleta de Colores Curada**:
  - Primario: Azul zafiro industrial (`#2563EB` / `hsl(221, 83%, 53%)`).
  - Éxito / Operativo: Esmeralda (`#10B981`).
  - Advertencia / Mantenimiento: Ámbar (`#F59E0B`).
  - Peligro / Fuera de Servicio: Rubí (`#EF4444`).
- **Modo Oscuro Sofisticado**: Fondo pizarra profundo (`#0B0F19`) con bordes contrastantes (`#1E293B`).
- **Micro-Animaciones**: Transiciones de 150ms a 200ms en botones, tarjetas y modales.

---

## Módulos Funcionales

### Dashboard Operativo
- Tarjetas de resumen con indicadores en tiempo real: Total de Equipos, OTs en Progreso, Incidentes Abiertos, Tasa de Disponibilidad.
- Gráficas de órdenes de trabajo por estado y criticidad.
- Lista rápida de próximas intervenciones preventivas.

### Inventario de Equipos y Fichas Técnicas
- Búsqueda y filtrado por categoría, estado (`ACTIVE`, `MAINTENANCE`, `OUT_OF_SERVICE`, `DECOMMISSIONED`) y criticidad.
- Modal de especificaciones técnicas (potencia, voltaje, manual de fabricante, etc.).
- Historial y bitácora de intervenciones del equipo.
- Generador de código QR identificador por máquina.

### Órdenes de Trabajo y Tablero Kanban
- Vista dual: **Tabla Tabular** interactiva y **Tablero Kanban** por columnas de estado (`OPEN`, `ASSIGNED`, `IN_PROGRESS`, `IN_REVIEW`, `COMPLETED`).
- Modal de detalle extendido con pestañas para **Detalles**, **Checklist de Actividades**, **Evidencias** y **Firmas**.
- Modal de **Reprogramación y Reasignación** de fecha y técnico.
- Asignación restringida exclusivamente a técnicos de mantenimiento.

### Captura de Evidencias con Cámara y Auto-Compresión
- Componente `CameraEvidenceCapture.tsx` con soporte para cámara web o carga desde galería.
- De 1 a 10 fotos de inicio y de 1 a 10 de fin por OT, enviadas en una sola carga multipart. El cliente solo reduce las fotos muy grandes; el servidor las convierte a WebP sin EXIF.
- Galería por etapa con visor modal (flechas y Escape). El técnico asignado indica que terminó solo cuando hay fotos de ambas etapas.

### Firmas Digitales de Conformidad
- `ReviewWorkOrderModal`: el supervisor o jefe de taller, distinto del técnico, aprueba con firma (`SignaturePad`) y selfie (`SelfieCapture`, cámara frontal) o rechaza con un motivo.
- El propietario o un ADMIN pueden hacer un cierre excepcional, sin cámara, con justificación.

### Generador de Reportes Industriales
- Modal `GenerateReportModal.tsx` con selección de período, selección individual o por lotes de equipos.
- Vista previa interactiva con cálculo de métricas MTTR, MTBF y Disponibilidad.
- Botón de descarga de informe en formato PDF profesional.

### Centro de Ayuda y Base de Conocimientos FAQ
- 11 categorías temáticas y más de 30 artículos interactivos.
- Buscador reactivo en tiempo real con resaltado de términos.
- Acordeón interactivo con explicaciones detalladas de cada módulo y flujo del sistema.
- Modal de contacto de soporte técnico.

---

## Internacionalización (i18n) Bilingüe

- Todo el sistema está traducido al **Español (`es`)** y al **Inglés (`en`)** sin textos hardcodeados.
- Archivos de traducción en `src/lib/i18n/locales/es.json` y `en.json`.
- Namespaces completos para: `navigation`, `dashboard`, `equipment`, `workOrders`, `incidents`, `reports`, `personnel`, `roles`, `settings`, `helpCenter`, `common`.

---

## Testing y Cobertura TDD (`vitest`)

```powershell
cd frontend
npm run test
```

### Suites de Prueba (42 archivos, 434 pruebas). Las principales:
- `userStories.test.tsx`, `userStoriesNew.test.tsx`: historias de usuario por rol.
- `i18nCoverage.test.ts`: paridad es/en, cero textos fijos en JSX, toasts y atributos.
- `noFakeSuccess.test.tsx`, `authNoDemo.test.tsx`: los errores de la API se muestran; no hay sesiones ni datos inventados.
- `rbacNavAndGuards.test.tsx`: guardas de ruta, navegación por permisos y pantalla 403.
- `evidenceStages.test.tsx`, `reviewWorkOrder.test.tsx`: evidencias de inicio y fin, y revisión del cierre.
- `kpiDashboards.test.tsx`: KPIs del servidor, «—» sin datos y sin cifras inventadas.
- `reportsModal.test.tsx`, `pagination.test.tsx`, `globalSearch.test.tsx`, `passwordRecovery.test.tsx`.

---

## Compilación y Validación de Build

```powershell
npm run build
```
- Valida tipos estrictos con TypeScript (`tsc`).
- Empaqueta assets optimizados con Vite en `dist/`.

---

## Reglas y Convenciones de Desarrollo

1. **Cero Textos Hardcodeados**: Todo texto visible debe utilizar `t('namespace.key')`.
2. **Tipado Estricto**: No utilizar `any` a menos que sea estrictamente necesario en mocks de pruebas.
3. **Consistencia de Roles**: No permitir asignar al `OWNER` a tareas de mantenimiento de campo.
4. **Diseño Mobile-First**: Verificar siempre que los modales y tablas sean legibles en resoluciones pequeñas.
5. **No Mutar Estado Directamente**: Utilizar siempre setters de React o funciones inmutables.
