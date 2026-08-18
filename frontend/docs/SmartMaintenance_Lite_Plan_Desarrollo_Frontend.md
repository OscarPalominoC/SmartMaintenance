# SmartMaintenance Lite — Plan de Desarrollo Frontend

## 1. Propósito

Este documento define el plan técnico y de desarrollo del frontend de **SmartMaintenance Lite**, una plataforma SaaS para la gestión de mantenimiento preventivo en pequeñas y medianas empresas.

El frontend será una aplicación web moderna, responsiva y accesible, orientada a productividad, rapidez de consulta y facilidad de uso.

El alcance funcional se basa en los requisitos funcionales, no funcionales, historias de usuario y casos de uso definidos para el proyecto, incluyendo autenticación, empresas, equipos, mantenimientos, historial, alertas, reportes, usuarios, evidencias y exportaciones.

> **Decisión tecnológica:** aunque la documentación inicial del proyecto menciona Material UI, este plan establece **Tailwind CSS como solución definitiva para el sistema visual del frontend**, de acuerdo con la identidad visual actual del proyecto.

---

# 2. Objetivos del frontend

El frontend deberá:

- Proporcionar una interfaz profesional tipo SaaS.
- Permitir una navegación intuitiva y consistente.
- Implementar todas las funcionalidades definidas para el PMV.
- Consumir la API REST desarrollada con FastAPI.
- Implementar autenticación y control de acceso basado en roles.
- Ser completamente responsivo.
- Soportar modo claro y modo oscuro.
- Utilizar componentes reutilizables.
- Mantener una arquitectura escalable.
- Aplicar TypeScript de forma estricta.
- Utilizar desarrollo orientado a pruebas mediante **TDD**.
- Garantizar que los tests unitarios pasen antes de aceptar una funcionalidad.
- Mantener separación clara entre presentación, lógica de negocio, estado y acceso a API.
- Proporcionar estados de carga, vacío, error y éxito de manera consistente.
- Facilitar el crecimiento futuro del producto como SaaS.

---

# 3. Stack tecnológico

## 3.1 Tecnologías principales

| Tecnología | Uso |
|---|---|
| React | Biblioteca principal de interfaz |
| TypeScript | Tipado estático |
| Vite | Herramienta de desarrollo y build |
| Tailwind CSS | Sistema de estilos |
| Lucide React | Iconografía |
| Emojis | Refuerzo visual e inmersión |
| React Router | Enrutamiento |
| Vitest | Test runner |
| React Testing Library | Pruebas de componentes |
| MSW | Mocking de API |
| ESLint | Análisis estático |
| Prettier | Formateo |
| Git | Control de versiones |

## 3.2 Backend de integración

El frontend consumirá la API del backend:

- Python
- FastAPI
- SQLAlchemy
- Pydantic
- Alembic
- PostgreSQL

El frontend no deberá acceder directamente a PostgreSQL.

La comunicación deberá realizarse exclusivamente mediante la API HTTP definida por el backend.

---

# 4. Principios de desarrollo

## 4.1 TypeScript estricto

Se utilizará TypeScript con configuración estricta.

Reglas:

- No utilizar `any` salvo casos excepcionales y documentados.
- Definir tipos para entidades del dominio.
- Definir tipos para requests y responses.
- Tipar props de todos los componentes.
- Tipar hooks personalizados.
- Tipar respuestas de API.
- Utilizar discriminated unions cuando sean apropiadas.
- Evitar conversiones de tipo innecesarias.
- Mantener modelos de dominio separados de modelos visuales cuando sea necesario.

El proyecto deberá compilar sin errores antes de ser aceptado.

---

# 5. Desarrollo TDD

El desarrollo de funcionalidades seguirá el ciclo:

```text
RED
  ↓
Escribir prueba que falla
  ↓
GREEN
  ↓
Implementar la solución mínima
  ↓
REFACTOR
  ↓
Mejorar código sin romper pruebas
  ↓
VALIDATE
  ↓
Ejecutar suite completa
```

## 5.1 Regla de aceptación

Una funcionalidad **NO se considera terminada** hasta cumplir:

- Tests unitarios pasando.
- Tests de componentes pasando.
- TypeScript sin errores.
- ESLint sin errores críticos.
- Build de producción exitoso.
- Criterios de aceptación de la historia de usuario cumplidos.
- Estados de loading/error/empty contemplados cuando correspondan.
- Diseño responsivo validado.
- Modo claro y oscuro validado cuando aplique.

### Regla fundamental

> **Código sin tests no se considera código terminado.**

---

# 6. Estrategia de testing

## 6.1 Herramientas

### Vitest

Se utilizará como test runner principal.

### React Testing Library

Se utilizará para probar componentes desde la perspectiva del usuario.

### MSW

Se utilizará para simular respuestas de la API sin depender del backend durante las pruebas unitarias.

---

## 6.2 Qué probar

### Componentes

- Renderizado.
- Props.
- Eventos.
- Estados.
- Variantes.
- Accesibilidad básica.
- Comportamiento responsive cuando sea relevante.

### Hooks

- Estados iniciales.
- Transiciones de estado.
- Manejo de errores.
- Integración con servicios.

### Servicios

- Construcción correcta de requests.
- Manejo de respuestas.
- Manejo de errores HTTP.
- Transformación de datos.

### Formularios

- Campos obligatorios.
- Validaciones.
- Mensajes de error.
- Envío exitoso.
- Envío fallido.
- Estados de carga.

### Autenticación

- Login exitoso.
- Login inválido.
- Expiración de sesión.
- Logout.
- Protección de rutas.
- Permisos.

### Listados

- Carga.
- Datos disponibles.
- Sin resultados.
- Error.
- Búsqueda.
- Filtros.
- Paginación.

---

# 7. Arquitectura frontend

Se recomienda una arquitectura organizada por funcionalidades, evitando una estructura excesivamente dependiente del tipo técnico del archivo.

```text
src/
├── app/
│   ├── App.tsx
│   ├── router.tsx
│   ├── providers/
│   └── config/
│
├── assets/
│
├── components/
│   ├── ui/
│   ├── layout/
│   ├── forms/
│   ├── feedback/
│   └── data-display/
│
├── features/
│   ├── auth/
│   ├── dashboard/
│   ├── companies/
│   ├── equipment/
│   ├── maintenance/
│   ├── calendar/
│   ├── personnel/
│   ├── reports/
│   ├── alerts/
│   ├── audit/
│   ├── documentation/
│   ├── settings/
│   └── profile/
│
├── hooks/
│
├── lib/
│   ├── api/
│   ├── auth/
│   ├── validation/
│   └── utils/
│
├── pages/
│
├── routes/
│
├── types/
│
├── test/
│   ├── mocks/
│   ├── fixtures/
│   ├── setup.ts
│   └── utils/
│
└── main.tsx
```

---

# 8. Organización por feature

Cada funcionalidad importante deberá encapsular su propio código.

Ejemplo:

```text
features/equipment/
├── components/
├── hooks/
├── services/
├── schemas/
├── types/
├── pages/
└── tests/
```

Esto permitirá que el módulo de equipos evolucione sin generar dependencias innecesarias con otros módulos.

---

# 9. Sistema de diseño

## 9.1 Principios visuales

La interfaz deberá seguir:

- Diseño minimalista.
- Navegación intuitiva.
- Componentes reutilizables.
- Alta legibilidad.
- Diseño responsivo.
- Compatibilidad con modo claro.
- Compatibilidad con modo oscuro.
- Enfoque en productividad.
- Acceso rápido a información relevante.
- Jerarquía visual clara.
- Consistencia entre módulos.

---

# 10. Tipografía

La fuente principal será:

**Inter**

Uso:

- Títulos.
- Subtítulos.
- Texto.
- Formularios.
- Tablas.
- Botones.
- Indicadores.
- Dashboards.

La tipografía deberá mantener una jerarquía consistente.

Ejemplo:

```text
Dashboard
Título principal

Mantenimientos próximos
Subtítulo / sección

Equipo #EQ-001
Contenido

Estado: Programado
Información secundaria
```

---

# 11. Paleta institucional

## 11.1 Colores principales

| Elemento | Nombre | HEX |
|---|---|---|
| Primario | Azul Industrial | `#2563EB` |
| Secundario | Azul Oscuro | `#1E40AF` |
| Éxito | Verde | `#22C55E` |
| Advertencia | Naranja | `#F59E0B` |
| Error | Rojo | `#EF4444` |
| Información | Cian | `#06B6D4` |

---

# 12. Tema claro

| Elemento | HEX |
|---|---|
| Fondo | `#F8FAFC` |
| Tarjetas | `#FFFFFF` |
| Texto principal | `#0F172A` |
| Texto secundario | `#64748B` |
| Bordes | `#E2E8F0` |

---

# 13. Tema oscuro

| Elemento | HEX |
|---|---|
| Fondo | `#0F172A` |
| Panel lateral | `#111827` |
| Tarjetas | `#1E293B` |
| Texto principal | `#F8FAFC` |
| Texto secundario | `#CBD5E1` |
| Bordes | `#334155` |

---

# 14. Uso de Tailwind CSS

Tailwind será la base del sistema visual.

Se deberá evitar la creación indiscriminada de CSS aislado.

Los componentes reutilizables deberán encapsular los patrones visuales frecuentes.

Ejemplos:

```text
Button
Input
Select
Textarea
Modal
Dialog
Card
Badge
Alert
Toast
Dropdown
Table
Pagination
Tabs
Tooltip
Skeleton
EmptyState
LoadingState
ErrorState
```

---

# 15. Iconografía

Se utilizará **Lucide React** como biblioteca principal de iconos.

Ejemplos:

| Funcionalidad | Icono sugerido |
|---|---|
| Dashboard | `LayoutDashboard` |
| Equipos | `Wrench` |
| Mantenimiento | `Settings` |
| Calendario | `CalendarDays` |
| Usuarios | `Users` |
| Reportes | `BarChart3` |
| Alertas | `Bell` |
| Configuración | `Settings` |
| Auditoría | `ShieldCheck` |
| Documentación | `BookOpen` |
| Buscar | `Search` |
| Crear | `Plus` |
| Editar | `Pencil` |
| Eliminar | `Trash2` |
| Descargar | `Download` |

Los iconos deberán tener un significado consistente en toda la aplicación.

---

# 16. Uso de emojis

Los emojis podrán utilizarse como refuerzo visual y elemento de inmersión, especialmente en:

- Estados vacíos.
- Mensajes de bienvenida.
- Dashboard.
- Onboarding.
- Mensajes de éxito.
- Mensajes informativos.
- Ayudas contextuales.

Ejemplos:

```text
👋 ¡Bienvenido a SmartMaintenance!

🔧 Equipos activos

📅 Próximos mantenimientos

⚠️ Atención requerida

✅ Mantenimiento registrado

📊 Resumen operativo

🚀 Todo listo para comenzar
```

Los emojis **no sustituirán a los iconos funcionales** de Lucide React ni deberán utilizarse en exceso.

---

# 17. Layout principal

La aplicación privada deberá utilizar un layout SaaS consistente.

```text
┌──────────────────────────────────────────────────────────┐
│ Header                                                   │
│ Logo | búsqueda | notificaciones | perfil               │
├───────────────┬──────────────────────────────────────────┤
│               │                                          │
│ Sidebar       │ Main Content                             │
│               │                                          │
│ Dashboard     │ Breadcrumbs                              │
│ Equipos       │                                          │
│ Mantenimientos│ Título                                   │
│ Calendario    │                                          │
│ Personal      │ Contenido                                │
│ Reportes      │                                          │
│ Alertas       │                                          │
│ Auditoría     │                                          │
│ Configuración │                                          │
│               │                                          │
└───────────────┴──────────────────────────────────────────┘
```

En dispositivos pequeños:

```text
Header
   ↓
Contenido
   ↓
Navegación móvil / Sidebar colapsable
```

---

# 18. Arquitectura de navegación

## 18.1 Sitio público

```text
Landing
├── Features
├── Pricing
├── About Us
├── FAQ
├── Contacto
├── Registro
├── Login
├── Recuperar contraseña
└── Términos y Privacidad
```

## 18.2 Área privada

```text
Dashboard
├── Inicio
├── Notificaciones
├── Equipos
│   ├── Directorio
│   ├── Nuevo equipo
│   ├── Ficha técnica
│   ├── Historial
│   ├── Evidencias
│   └── Decomisionamiento
│
├── Órdenes de trabajo
│   ├── Directorio
│   ├── Nueva
│   ├── Detalle
│   ├── Editar
│   └── Cierre
│
├── Calendario
│
├── Personal
│   ├── Directorio
│   ├── Perfil
│   ├── Crear
│   ├── Editar
│   ├── Roles
│   └── Permisos
│
├── Reportes
│   ├── Analítica
│   ├── Operacionales
│   └── Ejecutivos
│
├── Alertas
├── Auditoría
├── Documentación
│
├── Configuración
│   ├── Empresa
│   ├── Seguridad
│   ├── Preferencias
│   └── Notificaciones
│
├── Mi Perfil
└── Ayuda
```

---

# 19. Rutas protegidas

Las rutas privadas deberán estar protegidas mediante autenticación.

Ejemplo conceptual:

```text
PublicRoute
├── /
├── /features
├── /pricing
├── /login
├── /register
└── /forgot-password

ProtectedRoute
├── /dashboard
├── /equipment
├── /maintenance
├── /calendar
├── /personnel
├── /reports
├── /alerts
├── /audit
├── /documentation
├── /settings
└── /profile
```

Los tests deberán comprobar que un usuario no autenticado no pueda acceder al área privada.

---

# 20. Autenticación

El frontend deberá integrar el sistema de autenticación proporcionado por FastAPI.

Debe contemplar:

- Login.
- Registro.
- Logout.
- Recuperación de contraseña.
- Persistencia controlada de sesión.
- Expiración de sesión.
- Manejo de errores.
- Redirección después del login.
- Protección de rutas.
- Control de permisos.

La implementación concreta de almacenamiento de tokens deberá seguir el contrato de seguridad definido para el backend.

---

# 21. Control de acceso

La interfaz deberá adaptar las acciones disponibles según:

- Usuario autenticado.
- Empresa.
- Rol.
- Permisos.

El frontend no será la única barrera de seguridad.

> La autorización real deberá validarse siempre en el backend.

El frontend únicamente controla la experiencia y visibilidad de las funcionalidades.

---

# 22. Integración con API

Se deberá centralizar la comunicación HTTP.

Ejemplo:

```text
lib/api/
├── client.ts
├── auth.ts
├── equipment.ts
├── maintenance.ts
├── users.ts
├── reports.ts
└── alerts.ts
```

No se deberán realizar llamadas HTTP directamente desde componentes visuales.

Incorrecto:

```tsx
function EquipmentPage() {
  // llamada HTTP directamente dentro de la vista
}
```

Preferido:

```text
Page
 ↓
Hook
 ↓
Service
 ↓
API Client
 ↓
FastAPI
```

---

# 23. Manejo de estados

Toda vista que dependa de información remota deberá contemplar como mínimo:

```text
Loading
   ↓
Success ──→ Empty
   │
   └──────→ Error
```

Ejemplo:

```text
⏳ Cargando equipos...

🔧 No hay equipos registrados todavía.

❌ No fue posible cargar los equipos.

✅ Equipos cargados correctamente.
```

---

# 24. Formularios

Los formularios deberán:

- Validar datos.
- Mostrar errores junto al campo correspondiente.
- Evitar envíos duplicados.
- Mostrar estado de carga.
- Mostrar resultado de la operación.
- Ser accesibles mediante teclado.
- Mantener valores introducidos cuando sea apropiado.
- Confirmar acciones destructivas.

Los esquemas de validación deberán mantenerse separados de los componentes cuando sea conveniente.

---

# 25. Tablas y directorios

Los módulos de directorio deberán proporcionar:

- Búsqueda.
- Filtros.
- Ordenamiento cuando aplique.
- Paginación.
- Estado vacío.
- Estado de carga.
- Estado de error.
- Acciones por registro.
- Vista responsiva.

Ejemplo:

```text
Equipos
────────────────────────────────────────────
🔎 Buscar equipo...

Filtros: Estado | Categoría | Marca

Código    Equipo       Estado       Acciones
EQ-001    Compresor    🟢 Activo     Ver | Editar
EQ-002    Bomba        🟠 Atención   Ver | Editar
EQ-003    Torno        🔴 Fuera      Ver | Editar
```

---

# 26. Dashboard

El dashboard deberá priorizar información operacional.

Elementos sugeridos:

```text
👋 Buenos días

Resumen operativo

┌────────────┐ ┌────────────┐ ┌────────────┐
│ 🔧 Equipos │ │ 📅 Próximos│ │ ⚠️ Alertas │
│     42     │ │     8      │ │     3      │
└────────────┘ └────────────┘ └────────────┘

Mantenimientos próximos

Actividad reciente

Indicadores principales
```

El dashboard deberá evitar sobrecarga visual.

---

# 27. Módulo de equipos

Debe permitir:

- Directorio.
- Registro.
- Edición.
- Consulta de ficha técnica.
- Historial.
- Evidencias.
- Estado operativo.
- Búsqueda.
- Clasificación.
- Decomisionamiento.

Debe alinearse con:

- RF-03 Registro de equipos.
- RF-04 Clasificación de equipos.
- RF-07 Historial.
- RF-11 Búsqueda.
- RF-12 Evidencias.

---

# 28. Módulo de mantenimiento

Debe permitir:

- Programar mantenimiento.
- Consultar mantenimientos.
- Registrar ejecución.
- Consultar detalle.
- Registrar observaciones.
- Consultar historial.
- Cerrar órdenes cuando corresponda.

Debe cubrir principalmente:

- RF-05.
- RF-06.
- RF-07.

---

# 29. Calendario

El calendario deberá permitir visualizar:

- Mantenimientos programados.
- Mantenimientos próximos.
- Mantenimientos vencidos.
- Eventos relevantes.

Deberá utilizar indicadores visuales claros para diferenciar estados.

---

# 30. Alertas y notificaciones

Se deberán distinguir:

- Alertas críticas.
- Advertencias.
- Información.
- Confirmaciones.

Estados visuales:

```text
🔴 Crítica
🟠 Advertencia
🔵 Información
🟢 Éxito
```

El sistema deberá soportar las notificaciones previstas por el backend, incluyendo alertas dentro de la aplicación y, cuando corresponda, correo electrónico.

---

# 31. Reportes

El frontend deberá proporcionar interfaces para:

- Reportes de mantenimiento.
- Indicadores.
- Analítica.
- Reportes operacionales.
- Reportes ejecutivos.
- Exportación.

Las exportaciones deberán integrarse con los endpoints correspondientes del backend.

Formatos requeridos:

- PDF.
- Excel.

---

# 32. Evidencias fotográficas

El módulo de evidencias deberá contemplar:

- Selección de imágenes.
- Vista previa.
- Validación de archivos.
- Estado de carga.
- Confirmación de carga.
- Manejo de errores.
- Eliminación cuando corresponda.
- Visualización de evidencias existentes.

---

# 33. Responsive Design

La aplicación deberá funcionar correctamente en:

- Desktop.
- Laptop.
- Tablet.
- Smartphone.

Prioridad:

```text
Desktop
   ↓
Tablet
   ↓
Mobile
```

No se deberá asumir que una tabla, formulario o dashboard diseñado para desktop funcionará automáticamente en mobile.

Cada vista deberá tener una estrategia responsive explícita.

---

# 34. Accesibilidad

El frontend deberá aplicar buenas prácticas de accesibilidad:

- HTML semántico.
- Labels asociados a inputs.
- Navegación mediante teclado.
- Estados de foco visibles.
- Contraste adecuado.
- `aria-label` cuando sea necesario.
- Mensajes de error comprensibles.
- Botones con nombres accesibles.
- No depender exclusivamente del color para comunicar estados.

---

# 35. Modo claro y oscuro

El sistema deberá soportar:

```text
Light Mode
Dark Mode
```

El cambio de tema deberá ser consistente en:

- Backgrounds.
- Cards.
- Sidebar.
- Formularios.
- Tablas.
- Modales.
- Alertas.
- Badges.
- Textos.
- Bordes.
- Estados hover/focus.

La preferencia del usuario deberá persistirse.

---

# 36. Componentes reutilizables

Antes de crear un componente visual nuevo se deberá comprobar si existe uno reutilizable.

Ejemplo:

```text
components/ui/
├── Button
├── Input
├── Select
├── Card
├── Badge
├── Modal
├── Table
├── Pagination
├── Spinner
├── Skeleton
├── EmptyState
├── ErrorState
├── Toast
└── ConfirmDialog
```

Los componentes deberán ser pequeños, predecibles y fáciles de probar.

---

# 37. Convenciones de código

## Componentes

PascalCase:

```text
EquipmentCard.tsx
MaintenanceForm.tsx
DashboardStats.tsx
```

## Hooks

camelCase con prefijo `use`:

```text
useAuth.ts
useEquipment.ts
useMaintenance.ts
```

## Servicios

camelCase:

```text
equipmentService.ts
maintenanceService.ts
reportService.ts
```

## Tests

El test deberá mantenerse cerca de la funcionalidad correspondiente cuando sea conveniente:

```text
EquipmentCard.test.tsx
MaintenanceForm.test.tsx
useEquipment.test.ts
```

---

# 38. Gestión de errores

No se deberán mostrar errores técnicos directamente al usuario.

Incorrecto:

```text
AxiosError: Request failed with status code 500
```

Correcto:

```text
❌ No fue posible cargar los equipos.

Intenta nuevamente. Si el problema persiste, contacta al administrador.
```

Los detalles técnicos deberán mantenerse disponibles para logging y diagnóstico.

---

# 39. Estados de confirmación

Las operaciones importantes deberán proporcionar feedback.

Ejemplos:

```text
✅ Equipo creado correctamente.

✅ Mantenimiento programado.

✅ Usuario actualizado.

⚠️ ¿Estás seguro de decomisionar este equipo?

❌ No fue posible guardar los cambios.
```

Las operaciones destructivas deberán requerir confirmación cuando exista riesgo de pérdida de información.

---

# 40. Performance

El frontend deberá buscar:

- Cargas rápidas.
- Code splitting.
- Lazy loading de rutas cuando sea apropiado.
- Evitar renders innecesarios.
- Optimización de imágenes.
- Paginación para grandes volúmenes.
- Debounce para búsquedas.
- Componentes pequeños.
- Carga diferida de funcionalidades pesadas.

El objetivo del sistema es cumplir el requisito de rendimiento de respuesta menor a 3 segundos, considerando especialmente la interacción entre frontend, backend e infraestructura.

---

# 41. Seguridad frontend

El frontend deberá:

- Evitar almacenar información sensible innecesariamente.
- No incluir secretos en variables públicas.
- Validar entradas antes de enviarlas.
- Escapar/renderizar contenido de forma segura.
- Manejar correctamente sesiones expiradas.
- Evitar exponer información sensible en logs.
- Utilizar HTTPS en producción.
- Respetar las políticas de autorización del backend.

---

# 42. Variables de entorno

Ejemplo:

```text
.env
.env.development
.env.production
```

Variables esperadas:

```text
VITE_API_URL=
```

Nunca almacenar:

```text
DATABASE_PASSWORD=
JWT_SECRET=
API_PRIVATE_KEY=
```

en variables accesibles desde el bundle del frontend.

---

# 43. Flujo de desarrollo de una funcionalidad

Cada historia de usuario deberá desarrollarse siguiendo este flujo:

```text
1. Leer historia de usuario
        ↓
2. Revisar criterios de aceptación
        ↓
3. Identificar componentes
        ↓
4. Definir tipos TypeScript
        ↓
5. Escribir tests
        ↓
6. Ejecutar tests → RED
        ↓
7. Implementar funcionalidad
        ↓
8. Ejecutar tests → GREEN
        ↓
9. Refactorizar
        ↓
10. Validar responsive
        ↓
11. Validar Light/Dark
        ↓
12. Ejecutar lint
        ↓
13. Ejecutar TypeScript
        ↓
14. Ejecutar build
        ↓
15. Validar historia de usuario
        ↓
16. Commit
```

---

# 44. Criterio de Definition of Done

Una historia de usuario solamente podrá marcarse como terminada cuando:

- [ ] La funcionalidad está implementada.
- [ ] Los criterios de aceptación están cumplidos.
- [ ] Existen tests unitarios.
- [ ] Los tests pasan.
- [ ] Los tests cubren los escenarios principales.
- [ ] TypeScript no presenta errores.
- [ ] ESLint no presenta errores críticos.
- [ ] El build de producción funciona.
- [ ] La funcionalidad funciona en desktop.
- [ ] La funcionalidad funciona en mobile.
- [ ] Light Mode está validado.
- [ ] Dark Mode está validado.
- [ ] Estados loading/empty/error están implementados cuando aplican.
- [ ] Los mensajes de usuario son comprensibles.
- [ ] Se revisó accesibilidad básica.
- [ ] No existen errores conocidos que bloqueen la funcionalidad.
- [ ] La integración con API está validada.
- [ ] El código fue refactorizado si fue necesario.

---

# 45. Fases de desarrollo

## Fase 1 — Inicialización

Objetivo: crear la base técnica.

Actividades:

- Crear proyecto Vite + React + TypeScript.
- Configurar TypeScript estricto.
- Configurar Tailwind CSS.
- Configurar ESLint.
- Configurar Prettier.
- Configurar Vitest.
- Configurar React Testing Library.
- Configurar MSW.
- Configurar estructura de carpetas.
- Configurar variables de entorno.
- Configurar Git.

### Entregable

Proyecto frontend ejecutándose y con suite de tests inicial.

---

# Fase 2 — Design System

Objetivo: establecer la identidad visual.

Actividades:

- Configurar colores institucionales.
- Configurar Light Mode.
- Configurar Dark Mode.
- Configurar tipografía Inter.
- Crear Button.
- Crear Input.
- Crear Select.
- Crear Card.
- Crear Badge.
- Crear Modal.
- Crear Alert.
- Crear Toast.
- Crear Skeleton.
- Crear EmptyState.
- Crear ErrorState.
- Crear componentes de navegación.

Cada componente deberá desarrollarse mediante TDD.

---

# Fase 3 — Layout y navegación

Objetivo: crear la estructura general de la aplicación.

Actividades:

- Landing.
- Header.
- Sidebar.
- Breadcrumbs.
- Layout público.
- Layout privado.
- Navegación móvil.
- Router.
- Rutas públicas.
- Rutas protegidas.
- Selector de tema.
- Perfil de usuario.
- Notificaciones.

---

# Fase 4 — Autenticación

Objetivo: integrar el acceso seguro a la plataforma.

Actividades:

- Login.
- Registro.
- Recuperación de contraseña.
- Logout.
- Sesión.
- Protección de rutas.
- Manejo de expiración.
- Manejo de errores.
- Tests de autenticación.

---

# Fase 5 — Dashboard

Objetivo: presentar el estado general de la operación.

Actividades:

- Indicadores.
- Equipos activos.
- Mantenimientos próximos.
- Mantenimientos pendientes.
- Alertas.
- Actividad reciente.
- Accesos rápidos.
- Responsive.
- Tests.

---

# Fase 6 — Equipos

Objetivo: implementar la gestión de activos.

Actividades:

- Directorio.
- Búsqueda.
- Filtros.
- Registro.
- Edición.
- Ficha técnica.
- Historial.
- Evidencias.
- Estado.
- Decomisionamiento.
- Tests.

---

# Fase 7 — Órdenes de trabajo y mantenimiento

Objetivo: implementar la gestión operacional.

Actividades:

- Directorio.
- Nueva orden.
- Detalle.
- Edición.
- Programación.
- Registro de ejecución.
- Cierre.
- Observaciones.
- Evidencias.
- Historial.
- Tests.

---

# Fase 8 — Calendario

Objetivo: visualizar la planificación.

Actividades:

- Vista mensual.
- Vista semanal cuando aplique.
- Mantenimientos.
- Estados.
- Navegación temporal.
- Acceso al detalle.
- Tests.

---

# Fase 9 — Personal y permisos

Objetivo: administrar usuarios.

Actividades:

- Directorio.
- Crear usuario.
- Editar usuario.
- Perfil.
- Roles.
- Permisos.
- Estados.
- Tests.

---

# Fase 10 — Alertas

Objetivo: proporcionar seguimiento oportuno.

Actividades:

- Centro de notificaciones.
- Alertas.
- Estados.
- Marcar como leída.
- Filtrado.
- Acceso al recurso relacionado.
- Tests.

---

# Fase 11 — Reportes

Objetivo: proporcionar información para toma de decisiones.

Actividades:

- Reportes operacionales.
- Reportes ejecutivos.
- Indicadores.
- Filtros.
- Visualizaciones.
- Exportación PDF.
- Exportación Excel.
- Tests.

---

# Fase 12 — Configuración y perfil

Objetivo: completar la administración del sistema.

Actividades:

- Empresa.
- Seguridad.
- Preferencias.
- Notificaciones.
- Mi perfil.
- Cambio de preferencias.
- Tema.
- Tests.

---

# Fase 13 — Integración

Objetivo: validar la aplicación completa contra FastAPI.

Actividades:

- Integrar endpoints.
- Validar autenticación.
- Validar autorización.
- Validar errores.
- Validar respuestas.
- Validar cargas.
- Validar paginación.
- Validar archivos.
- Validar exportaciones.
- Pruebas de integración.

---

# Fase 14 — Calidad y aceptación

Objetivo: preparar el frontend para entrega.

Actividades:

- Ejecutar suite completa.
- Ejecutar TypeScript.
- Ejecutar ESLint.
- Ejecutar build.
- Validar responsive.
- Validar Light/Dark.
- Validar accesibilidad.
- Revisar UX.
- Revisar errores.
- Validar historias de usuario.
- Validar requisitos funcionales.

---

# 46. Matriz inicial de funcionalidades

| Funcionalidad | Requisito | Prioridad | Test |
|---|---|---:|---|
| Login | RF-01 / CU-01 | Alta | Obligatorio |
| Registro | RF-01 / HU-001 | Alta | Obligatorio |
| Empresas | RF-02 | Alta | Obligatorio |
| Equipos | RF-03 / HU-003 | Alta | Obligatorio |
| Clasificación | RF-04 | Media | Obligatorio |
| Programación | RF-05 / HU-005 | Alta | Obligatorio |
| Registro mantenimiento | RF-06 / HU-006 | Alta | Obligatorio |
| Historial | RF-07 / HU-004 | Alta | Obligatorio |
| Alertas | RF-08 / HU-008 / HU-009 | Alta | Obligatorio |
| Reportes | RF-09 / HU-010 | Media | Obligatorio |
| Usuarios | RF-10 / HU-002 | Alta | Obligatorio |
| Búsqueda | RF-11 | Media | Obligatorio |
| Evidencias | RF-12 | Media | Obligatorio |
| Exportación | RF-13 / CU-09 | Media | Obligatorio |

---

# 47. Integración con historias de usuario

El desarrollo deberá tomar como referencia las historias de usuario existentes:

- HU-001 — Registro.
- HU-002 — Creación de usuarios técnicos.
- HU-003 — Registro de equipos.
- HU-004 — Consulta de historial.
- HU-005 — Programación de mantenimientos.
- HU-006 — Registro de actividades.
- HU-007 — Visualización de mantenimientos pendientes.
- HU-008 — Alertas por correo.
- HU-009 — Alertas dentro del sistema.
- HU-010 — Generación de reportes.

Cada historia deberá transformarse en:

```text
Historia
   ↓
Criterios de aceptación
   ↓
Casos de prueba
   ↓
Componentes
   ↓
Servicios
   ↓
Implementación
   ↓
Validación
```

---

# 48. Integración con casos de uso

El frontend deberá proporcionar las interfaces necesarias para:

| Caso de uso | Interfaz |
|---|---|
| CU-01 Iniciar sesión | Login |
| CU-02 Registrar usuario | Gestión de personal |
| CU-03 Registrar equipo | Formulario de equipos |
| CU-04 Programar mantenimiento | Orden/calendario |
| CU-05 Registrar mantenimiento | Orden de trabajo |
| CU-06 Consultar historial | Ficha del equipo |
| CU-07 Generar reportes | Reportes |
| CU-08 Gestionar alertas | Centro de alertas |
| CU-09 Exportar reportes | Reportes |
| CU-10 Administrar usuarios y roles | Personal / Permisos |

---

# 49. CI/CD y validación automática

El proyecto deberá prepararse para automatización mediante CI.

Pipeline mínimo:

```text
Push
 ↓
Install dependencies
 ↓
TypeScript check
 ↓
Lint
 ↓
Unit tests
 ↓
Build
 ↓
Deploy
```

Un Pull Request no deberá considerarse listo si falla:

- TypeScript.
- Lint.
- Tests.
- Build.

---

# 50. Convención de commits

Se recomienda Conventional Commits.

Ejemplos:

```text
feat(auth): add login page
feat(equipment): add equipment directory
feat(maintenance): add maintenance form
test(equipment): add equipment form tests
fix(auth): handle expired session
refactor(ui): extract reusable button
style(dashboard): improve responsive layout
docs(frontend): update development plan
```

---

# 51. Estrategia Git

Ramas sugeridas:

```text
main
develop
feature/*
fix/*
refactor/*
```

Ejemplo:

```text
feature/equipment-directory
feature/maintenance-form
fix/auth-expired-session
```

No se deberán mezclar cambios de funcionalidades diferentes en un mismo commit cuando pueda evitarse.

---

# 52. Criterios de calidad del código

El código frontend deberá ser:

- Legible.
- Modular.
- Reutilizable.
- Tipado.
- Testeable.
- Mantenible.
- Escalable.
- Consistente.
- Documentado cuando la complejidad lo requiera.

Se deberá evitar:

- Componentes gigantes.
- Lógica de negocio dentro de JSX.
- Duplicación excesiva.
- `any` innecesario.
- Llamadas HTTP desde componentes.
- Estados globales innecesarios.
- CSS duplicado.
- Dependencias sin justificación.

---

# 53. Regla para incorporación de dependencias

Antes de agregar una librería:

1. Verificar si React, TypeScript o una herramienta existente resuelve el problema.
2. Verificar si Tailwind permite resolverlo.
3. Evaluar tamaño y mantenimiento de la dependencia.
4. Evaluar impacto en seguridad.
5. Evaluar impacto en bundle.
6. Documentar la razón de incorporación.

No se deberán agregar dependencias simplemente por comodidad.

---

# 54. Resultado esperado

Al finalizar el desarrollo, SmartMaintenance Lite deberá contar con un frontend:

- React.
- TypeScript.
- Vite.
- Tailwind CSS.
- Lucide React.
- Emojis como refuerzo visual.
- Arquitectura modular.
- Componentes reutilizables.
- TDD.
- Tests unitarios.
- Integración con FastAPI.
- Autenticación.
- Autorización visual por roles.
- Diseño SaaS.
- Responsive.
- Light Mode.
- Dark Mode.
- Estados de carga, vacío, error y éxito.
- Accesibilidad básica.
- Manejo consistente de errores.
- CI preparado.
- Build de producción funcional.

---

# 55. Regla final de aceptación

El frontend de SmartMaintenance Lite solamente será considerado **aceptado** cuando:

```text
                    ┌───────────────────┐
                    │ Funcionalidad     │
                    │ implementada      │
                    └─────────┬─────────┘
                              ↓
                    ┌───────────────────┐
                    │ Tests unitarios   │
                    │       PASS        │
                    └─────────┬─────────┘
                              ↓
                    ┌───────────────────┐
                    │ TypeScript        │
                    │       PASS        │
                    └─────────┬─────────┘
                              ↓
                    ┌───────────────────┐
                    │ ESLint            │
                    │       PASS        │
                    └─────────┬─────────┘
                              ↓
                    ┌───────────────────┐
                    │ Build             │
                    │       PASS        │
                    └─────────┬─────────┘
                              ↓
                    ┌───────────────────┐
                    │ UX / Responsive   │
                    │       PASS        │
                    └─────────┬─────────┘
                              ↓
                    ┌───────────────────┐
                    │ Criterios de      │
                    │ aceptación PASS   │
                    └─────────┬─────────┘
                              ↓
                         ✅ ACEPTADO
```

> **Principio rector del frontend:** primero se demuestra mediante pruebas qué debe hacer la funcionalidad; después se implementa; finalmente se valida que el código, la interfaz y los criterios de aceptación cumplen lo definido.

---

## Documento de referencia

Este plan utiliza como base la definición del proyecto productivo SmartMaintenance Lite, cuyo objetivo es desarrollar un PMV web para gestionar activos, mantenimientos preventivos, alertas y reportes en PYMES, así como los requisitos funcionales, no funcionales, historias de usuario y casos de uso definidos para el proyecto.
