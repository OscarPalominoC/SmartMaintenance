# Historias de Usuario
# SmartMaintenance Lite

**Proyecto:** SmartMaintenance Lite  
**Tipo:** Producto Mínimo Viable (PMV)  
**Arquitectura:** SaaS Multiempresa  
**Backend:** FastAPI  
**Base de datos:** PostgreSQL  

---

# 1. HU-001 — Registro e inicio de sesión

### Historia

> Como administrador, deseo registrarme en la plataforma para acceder al sistema.

### Prioridad

**Alta**

### Actor

- Administrador

### Requisitos relacionados

- RF-01 Registro e inicio de sesión
- CU-01 Iniciar sesión
- CU-02 Registrar usuario

### Criterios de aceptación

- El usuario puede registrarse correctamente.
- El sistema solicita los datos requeridos.
- El correo electrónico no puede estar duplicado.
- La contraseña debe almacenarse de forma segura.
- El usuario puede iniciar sesión con sus credenciales.
- El sistema genera un token de autenticación válido.
- Un usuario con credenciales incorrectas no puede acceder.
- Un usuario inactivo no puede iniciar sesión.
- El sistema registra el inicio de sesión en auditoría.

---

# 2. HU-002 — Crear usuarios técnicos

### Historia

> Como administrador, deseo crear usuarios técnicos para asignar actividades.

### Prioridad

**Alta**

### Actor

- Administrador
- Propietario

### Requisitos relacionados

- RF-10 Administración de usuarios
- CU-02 Registrar usuario
- CU-10 Administrar usuarios y roles

### Criterios de aceptación

- Un administrador autorizado puede crear usuarios.
- El usuario debe pertenecer a la empresa del administrador.
- El correo electrónico debe ser único.
- El administrador puede asignar roles disponibles.
- El sistema debe validar los permisos antes de crear el usuario.
- El usuario creado queda asociado a la empresa correspondiente.
- Un usuario sin permisos no puede crear usuarios.
- La creación queda registrada en auditoría.

---

# 3. HU-003 — Registrar equipos

### Historia

> Como administrador, deseo registrar equipos para mantener actualizado el inventario de activos.

### Prioridad

**Alta**

### Actor

- Administrador
- Usuario autorizado con permiso de escritura sobre Equipment

### Requisitos relacionados

- RF-03 Registro de equipos
- RF-04 Clasificación de equipos
- CU-03 Registrar equipo

### Criterios de aceptación

- El usuario autorizado puede registrar un equipo.
- El equipo debe pertenecer a una empresa.
- El equipo debe tener un código único dentro de la empresa.
- El equipo puede asociarse a una categoría.
- El equipo puede almacenar marca, modelo y número de serie.
- El equipo puede registrar su ubicación.
- El equipo debe tener una criticidad válida.
- El estado inicial debe ser `ACTIVE`.
- El sistema rechaza códigos duplicados dentro de la misma empresa.
- La creación queda registrada en auditoría.

### Estados del equipo

```text
ACTIVE
MAINTENANCE
OUT_OF_SERVICE
DECOMMISSIONED
```

### Regla especial

Un equipo `DECOMMISSIONED` permanece disponible para consultas e historial, pero no debe recibir nuevas actividades operativas de mantenimiento.

---

# 4. HU-004 — Consultar historial de equipos

### Historia

> Como administrador, deseo consultar el historial de los equipos para conocer las intervenciones realizadas.

### Prioridad

**Alta**

### Actor

- Administrador
- Usuario autorizado

### Requisitos relacionados

- RF-07 Historial de intervenciones
- RF-11 Búsqueda de equipos
- CU-06 Consultar historial

### Criterios de aceptación

- El usuario puede buscar equipos.
- El sistema permite consultar información del equipo.
- El sistema muestra las órdenes de trabajo relacionadas.
- El sistema permite consultar actividades realizadas.
- El sistema permite consultar evidencias.
- El sistema permite consultar incidencias relacionadas.
- Los equipos `DECOMMISSIONED` pueden consultarse.
- El usuario solo puede consultar información de su empresa.
- El acceso debe estar protegido mediante permisos.

---

# 5. HU-005 — Programar mantenimientos preventivos

### Historia

> Como administrador, deseo programar mantenimientos preventivos para reducir fallas operativas.

### Prioridad

**Alta**

### Actor

- Administrador
- Workshop Manager
- Usuario autorizado

### Requisitos relacionados

- RF-05 Programación de mantenimientos
- RF-08 Alertas automáticas
- CU-04 Programar mantenimiento

### Criterios de aceptación

- El usuario autorizado puede crear un plan de mantenimiento.
- El plan debe estar asociado a un equipo.
- El plan debe tener un tipo de mantenimiento.
- Puede establecerse una frecuencia en días.
- El plan puede contener una descripción.
- El sistema puede generar fechas programadas.
- Las fechas deben aparecer en el calendario.
- El sistema debe identificar mantenimientos pendientes.
- El sistema debe identificar mantenimientos vencidos.
- Un equipo `DECOMMISSIONED` no puede recibir nuevos planes de mantenimiento.
- La creación queda registrada en auditoría.

### Tipos de mantenimiento

```text
PREVENTIVE
CORRECTIVE
SCHEDULED
```

---

# 6. HU-006 — Registrar actividades de mantenimiento

### Historia

> Como técnico, deseo registrar las actividades realizadas durante un mantenimiento.

### Prioridad

**Alta**

### Actor

- Field Technician
- Supervisor
- Usuario autorizado

### Requisitos relacionados

- RF-06 Registro de mantenimientos
- RF-12 Evidencias fotográficas
- CU-05 Registrar mantenimiento

### Criterios de aceptación

- El técnico puede consultar las órdenes asignadas.
- El técnico puede iniciar una orden.
- El técnico puede registrar actividades.
- Cada actividad puede marcarse como completada.
- El técnico puede registrar observaciones.
- El técnico puede adjuntar evidencias.
- El sistema registra la fecha de ejecución.
- El sistema registra el usuario responsable.
- El técnico no puede modificar órdenes que no tenga autorizadas.
- El cierre de la orden debe respetar los permisos correspondientes.

### Estados de orden

```text
OPEN
ASSIGNED
IN_PROGRESS
COMPLETED
CANCELLED
```

---

# 7. HU-007 — Visualizar mantenimientos pendientes

### Historia

> Como administrador, deseo visualizar los mantenimientos pendientes para realizar seguimiento a las actividades programadas.

### Prioridad

**Alta**

### Actor

- Administrador
- Workshop Manager
- Supervisor
- Usuario autorizado

### Requisitos relacionados

- RF-05 Programación de mantenimientos
- RF-08 Alertas automáticas
- CU-04 Programar mantenimiento
- CU-08 Gestionar alertas

### Criterios de aceptación

- El usuario puede consultar mantenimientos pendientes.
- El sistema muestra la fecha programada.
- El sistema muestra el equipo asociado.
- El sistema muestra el tipo de mantenimiento.
- El sistema identifica mantenimientos vencidos.
- El sistema permite consultar mantenimientos completados.
- La información se limita a la empresa del usuario.

### Estados del calendario

```text
PENDING
OVERDUE
COMPLETED
```

---

# 8. HU-008 — Recibir alertas por correo

### Historia

> Como usuario, deseo recibir alertas por correo sobre mantenimientos próximos para evitar retrasos en su ejecución.

### Prioridad

**Alta**

### Actor

- Usuario
- Sistema

### Requisitos relacionados

- RF-08 Alertas automáticas
- CU-08 Gestionar alertas

### Criterios de aceptación

- El sistema identifica mantenimientos próximos.
- El sistema identifica mantenimientos vencidos.
- El sistema genera la alerta correspondiente.
- La alerta puede enviarse al usuario correspondiente.
- El sistema registra el evento.
- Un mantenimiento ya completado no debe generar nuevas alertas.
- Un equipo `DECOMMISSIONED` no debe generar alertas de mantenimiento nuevas.

---

# 9. HU-009 — Recibir alertas dentro del sistema

### Historia

> Como usuario, deseo recibir alertas dentro de la plataforma para conocer oportunamente las actividades de mantenimiento.

### Prioridad

**Alta**

### Actor

- Usuario
- Sistema

### Requisitos relacionados

- RF-08 Alertas automáticas
- CU-08 Gestionar alertas

### Criterios de aceptación

- El sistema genera alertas de mantenimiento.
- Las alertas pueden asociarse a un mantenimiento.
- El usuario puede consultar sus alertas.
- Las alertas deben mostrar información relevante.
- El sistema diferencia mantenimientos próximos y vencidos.
- El usuario no puede consultar alertas pertenecientes a otra empresa.

---

# 10. HU-010 — Generar reportes de mantenimiento

### Historia

> Como administrador, deseo generar reportes de mantenimiento para tomar decisiones basadas en información actualizada.

### Prioridad

**Media**

### Actor

- Administrador
- Usuario autorizado

### Requisitos relacionados

- RF-09 Reportes básicos
- RF-13 Exportación de reportes
- CU-07 Generar reportes
- CU-09 Exportar reportes

### Criterios de aceptación

- El usuario autorizado puede generar reportes.
- Los reportes pueden consultar información de la empresa.
- El usuario puede seleccionar un rango de fechas.
- El sistema puede generar información sobre equipos.
- El sistema puede generar información sobre mantenimientos.
- El sistema puede consultar mantenimientos pendientes.
- El sistema puede consultar mantenimientos realizados.
- El sistema puede generar archivos de reporte.
- El sistema permite exportar reportes en PDF.
- El sistema permite exportar reportes en Excel.
- La generación del reporte queda registrada.

---

# 11. HU-011 — Gestionar roles y permisos

### Historia

> Como propietario o administrador autorizado, deseo gestionar roles y permisos para controlar el acceso de los usuarios a las funcionalidades del sistema.

### Prioridad

**Alta**

### Actor

- Owner
- Admin

### Funcionalidad

El sistema maneja los siguientes roles:

```text
OWNER
ADMIN
WORKSHOP_MANAGER
SUPERVISOR
FIELD_TECHNICIAN
EXTERNAL_CLIENT
```

### Criterios de aceptación

- El propietario puede gestionar usuarios.
- El propietario puede crear administradores.
- El propietario puede crear roles personalizados.
- Los roles pueden tener permisos asociados.
- Los permisos pueden definir:
  - lectura
  - escritura
  - eliminación
  - aprobación
- El sistema valida los permisos antes de ejecutar una operación.
- Un usuario no puede ejecutar acciones para las cuales no tiene autorización.
- Los roles del sistema no deben eliminarse accidentalmente.

---

# 12. HU-012 — Gestionar categorías de equipos

### Historia

> Como administrador, deseo crear categorías de equipos para organizar y clasificar los activos de la empresa.

### Prioridad

**Media**

### Actor

- Administrador
- Usuario autorizado

### Criterios de aceptación

- Se pueden crear categorías.
- Cada categoría pertenece a una empresa.
- El código de categoría debe ser único dentro de la empresa.
- Se puede modificar una categoría.
- Se puede consultar una categoría.
- Se puede eliminar una categoría cuando las reglas de integridad lo permitan.

---

# 13. HU-013 — Gestionar órdenes de trabajo

### Historia

> Como responsable de mantenimiento, deseo crear y asignar órdenes de trabajo para controlar las actividades de mantenimiento.

### Prioridad

**Alta**

### Actor

- Admin
- Workshop Manager
- Supervisor

### Criterios de aceptación

- Se puede crear una orden de trabajo.
- La orden debe estar asociada a un equipo.
- Puede asignarse un técnico.
- Puede establecerse prioridad.
- Puede establecerse fecha programada.
- Puede registrar descripción y observaciones.
- La orden debe seguir estados válidos.
- El sistema registra las fechas de creación, inicio y cierre.
- El sistema conserva el historial de la orden.

### Prioridades

```text
LOW
MEDIUM
HIGH
CRITICAL
```

---

# 14. HU-014 — Gestionar incidencias

### Historia

> Como usuario autorizado, deseo registrar incidencias relacionadas con los equipos para realizar seguimiento a las fallas reportadas.

### Prioridad

**Alta**

### Actor

- Usuario autorizado
- Técnico
- Supervisor

### Criterios de aceptación

- Se puede registrar una incidencia.
- La incidencia debe asociarse a una empresa.
- La incidencia debe asociarse a un equipo.
- Puede registrarse la persona que reporta.
- Puede establecerse una urgencia.
- Puede agregarse una descripción.
- Puede adjuntarse una fotografía.
- La incidencia puede cambiar de estado.
- Las incidencias cerradas permanecen en el historial.

### Estados

```text
OPEN
IN_PROGRESS
CLOSED
```

### Urgencia

```text
LOW
MEDIUM
HIGH
```

---

# 15. HU-015 — Registrar evidencias

### Historia

> Como técnico, deseo registrar evidencias de las actividades realizadas para demostrar el trabajo ejecutado.

### Prioridad

**Media**

### Actor

- Field Technician
- Supervisor

### Criterios de aceptación

- El usuario autorizado puede cargar una evidencia.
- La evidencia debe asociarse a una orden de trabajo.
- El sistema registra el usuario que realizó la carga.
- El sistema registra la fecha de carga.
- La evidencia puede tener una descripción.
- El usuario no puede asociar evidencias a órdenes que no puede consultar.

---

# 16. HU-016 — Registrar firmas digitales

### Historia

> Como usuario autorizado, deseo registrar una firma digital en una orden de trabajo para validar la ejecución del mantenimiento.

### Prioridad

**Media**

### Actor

- Field Technician
- Supervisor
- External Client

### Tipos de firma

```text
TECHNICIAN
SUPERVISOR
CLIENT
```

### Criterios de aceptación

- Una firma debe estar asociada a una orden.
- Una firma debe estar asociada a un usuario.
- El sistema registra el tipo de firma.
- El sistema registra la fecha de firma.
- El usuario debe tener autorización para firmar.
- La firma debe conservarse como parte del historial de la orden.

---

# 17. HU-017 — Consultar información de la empresa

### Historia

> Como administrador, deseo consultar y actualizar la información de mi empresa para mantener configurados correctamente los datos del sistema.

### Prioridad

**Alta**

### Actor

- Owner
- Admin

### Criterios de aceptación

- El usuario autorizado puede consultar la información de la empresa.
- Puede modificar los datos permitidos.
- Puede actualizar información de contacto.
- Puede actualizar dirección.
- Puede actualizar el logo.
- Los cambios pertenecen exclusivamente a la empresa correspondiente.
- Las modificaciones quedan registradas en auditoría.

---

# 18. HU-018 — Auditar operaciones del sistema

### Historia

> Como propietario o administrador autorizado, deseo consultar las operaciones relevantes realizadas en el sistema para mantener trazabilidad de las acciones.

### Prioridad

**Alta**

### Actor

- Owner
- Admin

### Acciones auditables

```text
INSERT
UPDATE
DELETE
LOGIN
LOGOUT
```

### Criterios de aceptación

- El sistema registra operaciones relevantes.
- Se registra el usuario responsable cuando corresponde.
- Se registra la tabla afectada.
- Se registra el identificador del registro.
- Se registra la acción.
- Se puede registrar la dirección IP.
- Se registra la fecha de la operación.
- Los registros de auditoría no deben ser modificados por usuarios comunes.
- La auditoría debe respetar el aislamiento entre empresas.

---

# 19. Matriz general de historias de usuario

| ID | Historia | Prioridad | Módulo |
|---|---|---|---|
| HU-001 | Registro e inicio de sesión | Alta | Authentication |
| HU-002 | Crear usuarios técnicos | Alta | Users |
| HU-003 | Registrar equipos | Alta | Equipment |
| HU-004 | Consultar historial de equipos | Alta | Equipment |
| HU-005 | Programar mantenimientos | Alta | Maintenance |
| HU-006 | Registrar actividades | Alta | Work Orders |
| HU-007 | Visualizar mantenimientos pendientes | Alta | Calendar |
| HU-008 | Alertas por correo | Alta | Alerts |
| HU-009 | Alertas dentro del sistema | Alta | Alerts |
| HU-010 | Generar reportes | Media | Reports |
| HU-011 | Gestionar roles y permisos | Alta | Roles |
| HU-012 | Gestionar categorías | Media | Equipment |
| HU-013 | Gestionar órdenes de trabajo | Alta | Work Orders |
| HU-014 | Gestionar incidencias | Alta | Incidents |
| HU-015 | Registrar evidencias | Media | Evidence |
| HU-016 | Registrar firmas digitales | Media | Signatures |
| HU-017 | Gestionar empresa | Alta | Companies |
| HU-018 | Auditar operaciones | Alta | Audit |

---

# 20. Relación con los módulos del backend

```text
Authentication
│
├── HU-001
│
Users
│
├── HU-002
│
Roles & Permissions
│
├── HU-011
│
Companies
│
├── HU-017
│
Equipment
│
├── HU-003
├── HU-004
└── HU-012
│
Maintenance
│
└── HU-005
│
Calendar & Alerts
│
├── HU-007
├── HU-008
└── HU-009
│
Work Orders
│
├── HU-006
└── HU-013
│
Evidence
│
└── HU-015
│
Signatures
│
└── HU-016
│
Incidents
│
└── HU-014
│
Reports
│
└── HU-010
│
Audit
│
└── HU-018
```

---

# 21. Regla de implementación

Cada historia de usuario deberá convertirse en una o más tareas técnicas.

Ejemplo:

```text
HU-003
Registrar equipos
        │
        ├── Modelo Equipment
        ├── EquipmentCreate
        ├── EquipmentResponse
        ├── EquipmentRepository
        ├── EquipmentService
        ├── POST /equipments
        ├── GET /equipments
        ├── GET /equipments/{id}
        ├── PATCH /equipments/{id}
        ├── DELETE /equipments/{id}
        │
        └── Tests
              ├── test_create_equipment
              ├── test_duplicate_code
              ├── test_invalid_status
              ├── test_unauthorized_access
              ├── test_decommissioned_equipment
              └── test_company_isolation
```

---

# 22. Criterio de aceptación global

Una historia de usuario solamente podrá marcarse como **COMPLETADA** cuando:

- [ ] La funcionalidad está implementada.
- [ ] Los modelos están correctamente tipados.
- [ ] Los schemas Pydantic están implementados.
- [ ] La lógica de negocio está implementada.
- [ ] La autorización está implementada.
- [ ] La validación multiempresa está implementada.
- [ ] Las funciones tienen documentación.
- [ ] Existen pruebas unitarias.
- [ ] Todas las pruebas pasan.
- [ ] Se corrigieron todos los errores detectados.
- [ ] La cobertura cumple el mínimo establecido.
- [ ] No existen errores de linting.
- [ ] No existen errores de tipado.
- [ ] El endpoint está documentado en Swagger/OpenAPI.

---

# 23. Regla TDD para cada historia

```text
HISTORIA DE USUARIO
        ↓
CRITERIOS DE ACEPTACIÓN
        ↓
TESTS
        ↓
IMPLEMENTACIÓN
        ↓
EJECUTAR TESTS
        ↓
¿FALLA?
   ┌────┴────┐
   │         │
   SÍ        NO
   │         │
   ▼         ▼
CORREGIR   REVISAR
CÓDIGO     CALIDAD
   │         │
   └────┬────┘
        ▼
   SIGUIENTE TEST
        │
        ▼
TODOS LOS TESTS OK
        │
        ▼
DOCUMENTACIÓN
        │
        ▼
HISTORIA COMPLETADA
```

**Regla fundamental:** si un test falla, no se continúa con la siguiente funcionalidad. Primero se analiza el fallo, se modifica el código y se vuelven a ejecutar las pruebas hasta obtener una ejecución completamente satisfactoria.# Historias de Usuario
# SmartMaintenance Lite

**Proyecto:** SmartMaintenance Lite  
**Tipo:** Producto Mínimo Viable (PMV)  
**Arquitectura:** SaaS Multiempresa  
**Backend:** FastAPI  
**Base de datos:** PostgreSQL  

---

# 1. HU-001 — Registro e inicio de sesión

### Historia

> Como administrador, deseo registrarme en la plataforma para acceder al sistema.

### Prioridad

**Alta**

### Actor

- Administrador

### Requisitos relacionados

- RF-01 Registro e inicio de sesión
- CU-01 Iniciar sesión
- CU-02 Registrar usuario

### Criterios de aceptación

- El usuario puede registrarse correctamente.
- El sistema solicita los datos requeridos.
- El correo electrónico no puede estar duplicado.
- La contraseña debe almacenarse de forma segura.
- El usuario puede iniciar sesión con sus credenciales.
- El sistema genera un token de autenticación válido.
- Un usuario con credenciales incorrectas no puede acceder.
- Un usuario inactivo no puede iniciar sesión.
- El sistema registra el inicio de sesión en auditoría.

---

# 2. HU-002 — Crear usuarios técnicos

### Historia

> Como administrador, deseo crear usuarios técnicos para asignar actividades.

### Prioridad

**Alta**

### Actor

- Administrador
- Propietario

### Requisitos relacionados

- RF-10 Administración de usuarios
- CU-02 Registrar usuario
- CU-10 Administrar usuarios y roles

### Criterios de aceptación

- Un administrador autorizado puede crear usuarios.
- El usuario debe pertenecer a la empresa del administrador.
- El correo electrónico debe ser único.
- El administrador puede asignar roles disponibles.
- El sistema debe validar los permisos antes de crear el usuario.
- El usuario creado queda asociado a la empresa correspondiente.
- Un usuario sin permisos no puede crear usuarios.
- La creación queda registrada en auditoría.

---

# 3. HU-003 — Registrar equipos

### Historia

> Como administrador, deseo registrar equipos para mantener actualizado el inventario de activos.

### Prioridad

**Alta**

### Actor

- Administrador
- Usuario autorizado con permiso de escritura sobre Equipment

### Requisitos relacionados

- RF-03 Registro de equipos
- RF-04 Clasificación de equipos
- CU-03 Registrar equipo

### Criterios de aceptación

- El usuario autorizado puede registrar un equipo.
- El equipo debe pertenecer a una empresa.
- El equipo debe tener un código único dentro de la empresa.
- El equipo puede asociarse a una categoría.
- El equipo puede almacenar marca, modelo y número de serie.
- El equipo puede registrar su ubicación.
- El equipo debe tener una criticidad válida.
- El estado inicial debe ser `ACTIVE`.
- El sistema rechaza códigos duplicados dentro de la misma empresa.
- La creación queda registrada en auditoría.

### Estados del equipo

```text
ACTIVE
MAINTENANCE
OUT_OF_SERVICE
DECOMMISSIONED
```

### Regla especial

Un equipo `DECOMMISSIONED` permanece disponible para consultas e historial, pero no debe recibir nuevas actividades operativas de mantenimiento.

---

# 4. HU-004 — Consultar historial de equipos

### Historia

> Como administrador, deseo consultar el historial de los equipos para conocer las intervenciones realizadas.

### Prioridad

**Alta**

### Actor

- Administrador
- Usuario autorizado

### Requisitos relacionados

- RF-07 Historial de intervenciones
- RF-11 Búsqueda de equipos
- CU-06 Consultar historial

### Criterios de aceptación

- El usuario puede buscar equipos.
- El sistema permite consultar información del equipo.
- El sistema muestra las órdenes de trabajo relacionadas.
- El sistema permite consultar actividades realizadas.
- El sistema permite consultar evidencias.
- El sistema permite consultar incidencias relacionadas.
- Los equipos `DECOMMISSIONED` pueden consultarse.
- El usuario solo puede consultar información de su empresa.
- El acceso debe estar protegido mediante permisos.

---

# 5. HU-005 — Programar mantenimientos preventivos

### Historia

> Como administrador, deseo programar mantenimientos preventivos para reducir fallas operativas.

### Prioridad

**Alta**

### Actor

- Administrador
- Workshop Manager
- Usuario autorizado

### Requisitos relacionados

- RF-05 Programación de mantenimientos
- RF-08 Alertas automáticas
- CU-04 Programar mantenimiento

### Criterios de aceptación

- El usuario autorizado puede crear un plan de mantenimiento.
- El plan debe estar asociado a un equipo.
- El plan debe tener un tipo de mantenimiento.
- Puede establecerse una frecuencia en días.
- El plan puede contener una descripción.
- El sistema puede generar fechas programadas.
- Las fechas deben aparecer en el calendario.
- El sistema debe identificar mantenimientos pendientes.
- El sistema debe identificar mantenimientos vencidos.
- Un equipo `DECOMMISSIONED` no puede recibir nuevos planes de mantenimiento.
- La creación queda registrada en auditoría.

### Tipos de mantenimiento

```text
PREVENTIVE
CORRECTIVE
SCHEDULED
```

---

# 6. HU-006 — Registrar actividades de mantenimiento

### Historia

> Como técnico, deseo registrar las actividades realizadas durante un mantenimiento.

### Prioridad

**Alta**

### Actor

- Field Technician
- Supervisor
- Usuario autorizado

### Requisitos relacionados

- RF-06 Registro de mantenimientos
- RF-12 Evidencias fotográficas
- CU-05 Registrar mantenimiento

### Criterios de aceptación

- El técnico puede consultar las órdenes asignadas.
- El técnico puede iniciar una orden.
- El técnico puede registrar actividades.
- Cada actividad puede marcarse como completada.
- El técnico puede registrar observaciones.
- El técnico puede adjuntar evidencias.
- El sistema registra la fecha de ejecución.
- El sistema registra el usuario responsable.
- El técnico no puede modificar órdenes que no tenga autorizadas.
- El cierre de la orden debe respetar los permisos correspondientes.

### Estados de orden

```text
OPEN
ASSIGNED
IN_PROGRESS
COMPLETED
CANCELLED
```

---

# 7. HU-007 — Visualizar mantenimientos pendientes

### Historia

> Como administrador, deseo visualizar los mantenimientos pendientes para realizar seguimiento a las actividades programadas.

### Prioridad

**Alta**

### Actor

- Administrador
- Workshop Manager
- Supervisor
- Usuario autorizado

### Requisitos relacionados

- RF-05 Programación de mantenimientos
- RF-08 Alertas automáticas
- CU-04 Programar mantenimiento
- CU-08 Gestionar alertas

### Criterios de aceptación

- El usuario puede consultar mantenimientos pendientes.
- El sistema muestra la fecha programada.
- El sistema muestra el equipo asociado.
- El sistema muestra el tipo de mantenimiento.
- El sistema identifica mantenimientos vencidos.
- El sistema permite consultar mantenimientos completados.
- La información se limita a la empresa del usuario.

### Estados del calendario

```text
PENDING
OVERDUE
COMPLETED
```

---

# 8. HU-008 — Recibir alertas por correo

### Historia

> Como usuario, deseo recibir alertas por correo sobre mantenimientos próximos para evitar retrasos en su ejecución.

### Prioridad

**Alta**

### Actor

- Usuario
- Sistema

### Requisitos relacionados

- RF-08 Alertas automáticas
- CU-08 Gestionar alertas

### Criterios de aceptación

- El sistema identifica mantenimientos próximos.
- El sistema identifica mantenimientos vencidos.
- El sistema genera la alerta correspondiente.
- La alerta puede enviarse al usuario correspondiente.
- El sistema registra el evento.
- Un mantenimiento ya completado no debe generar nuevas alertas.
- Un equipo `DECOMMISSIONED` no debe generar alertas de mantenimiento nuevas.

---

# 9. HU-009 — Recibir alertas dentro del sistema

### Historia

> Como usuario, deseo recibir alertas dentro de la plataforma para conocer oportunamente las actividades de mantenimiento.

### Prioridad

**Alta**

### Actor

- Usuario
- Sistema

### Requisitos relacionados

- RF-08 Alertas automáticas
- CU-08 Gestionar alertas

### Criterios de aceptación

- El sistema genera alertas de mantenimiento.
- Las alertas pueden asociarse a un mantenimiento.
- El usuario puede consultar sus alertas.
- Las alertas deben mostrar información relevante.
- El sistema diferencia mantenimientos próximos y vencidos.
- El usuario no puede consultar alertas pertenecientes a otra empresa.

---

# 10. HU-010 — Generar reportes de mantenimiento

### Historia

> Como administrador, deseo generar reportes de mantenimiento para tomar decisiones basadas en información actualizada.

### Prioridad

**Media**

### Actor

- Administrador
- Usuario autorizado

### Requisitos relacionados

- RF-09 Reportes básicos
- RF-13 Exportación de reportes
- CU-07 Generar reportes
- CU-09 Exportar reportes

### Criterios de aceptación

- El usuario autorizado puede generar reportes.
- Los reportes pueden consultar información de la empresa.
- El usuario puede seleccionar un rango de fechas.
- El sistema puede generar información sobre equipos.
- El sistema puede generar información sobre mantenimientos.
- El sistema puede consultar mantenimientos pendientes.
- El sistema puede consultar mantenimientos realizados.
- El sistema puede generar archivos de reporte.
- El sistema permite exportar reportes en PDF.
- El sistema permite exportar reportes en Excel.
- La generación del reporte queda registrada.

---

# 11. HU-011 — Gestionar roles y permisos

### Historia

> Como propietario o administrador autorizado, deseo gestionar roles y permisos para controlar el acceso de los usuarios a las funcionalidades del sistema.

### Prioridad

**Alta**

### Actor

- Owner
- Admin

### Funcionalidad

El sistema maneja los siguientes roles:

```text
OWNER
ADMIN
WORKSHOP_MANAGER
SUPERVISOR
FIELD_TECHNICIAN
EXTERNAL_CLIENT
```

### Criterios de aceptación

- El propietario puede gestionar usuarios.
- El propietario puede crear administradores.
- El propietario puede crear roles personalizados.
- Los roles pueden tener permisos asociados.
- Los permisos pueden definir:
  - lectura
  - escritura
  - eliminación
  - aprobación
- El sistema valida los permisos antes de ejecutar una operación.
- Un usuario no puede ejecutar acciones para las cuales no tiene autorización.
- Los roles del sistema no deben eliminarse accidentalmente.

---

# 12. HU-012 — Gestionar categorías de equipos

### Historia

> Como administrador, deseo crear categorías de equipos para organizar y clasificar los activos de la empresa.

### Prioridad

**Media**

### Actor

- Administrador
- Usuario autorizado

### Criterios de aceptación

- Se pueden crear categorías.
- Cada categoría pertenece a una empresa.
- El código de categoría debe ser único dentro de la empresa.
- Se puede modificar una categoría.
- Se puede consultar una categoría.
- Se puede eliminar una categoría cuando las reglas de integridad lo permitan.

---

# 13. HU-013 — Gestionar órdenes de trabajo

### Historia

> Como responsable de mantenimiento, deseo crear y asignar órdenes de trabajo para controlar las actividades de mantenimiento.

### Prioridad

**Alta**

### Actor

- Admin
- Workshop Manager
- Supervisor

### Criterios de aceptación

- Se puede crear una orden de trabajo.
- La orden debe estar asociada a un equipo.
- Puede asignarse un técnico.
- Puede establecerse prioridad.
- Puede establecerse fecha programada.
- Puede registrar descripción y observaciones.
- La orden debe seguir estados válidos.
- El sistema registra las fechas de creación, inicio y cierre.
- El sistema conserva el historial de la orden.

### Prioridades

```text
LOW
MEDIUM
HIGH
CRITICAL
```

---

# 14. HU-014 — Gestionar incidencias

### Historia

> Como usuario autorizado, deseo registrar incidencias relacionadas con los equipos para realizar seguimiento a las fallas reportadas.

### Prioridad

**Alta**

### Actor

- Usuario autorizado
- Técnico
- Supervisor

### Criterios de aceptación

- Se puede registrar una incidencia.
- La incidencia debe asociarse a una empresa.
- La incidencia debe asociarse a un equipo.
- Puede registrarse la persona que reporta.
- Puede establecerse una urgencia.
- Puede agregarse una descripción.
- Puede adjuntarse una fotografía.
- La incidencia puede cambiar de estado.
- Las incidencias cerradas permanecen en el historial.

### Estados

```text
OPEN
IN_PROGRESS
CLOSED
```

### Urgencia

```text
LOW
MEDIUM
HIGH
```

---

# 15. HU-015 — Registrar evidencias

### Historia

> Como técnico, deseo registrar evidencias de las actividades realizadas para demostrar el trabajo ejecutado.

### Prioridad

**Media**

### Actor

- Field Technician
- Supervisor

### Criterios de aceptación

- El usuario autorizado puede cargar una evidencia.
- La evidencia debe asociarse a una orden de trabajo.
- El sistema registra el usuario que realizó la carga.
- El sistema registra la fecha de carga.
- La evidencia puede tener una descripción.
- El usuario no puede asociar evidencias a órdenes que no puede consultar.

---

# 16. HU-016 — Registrar firmas digitales

### Historia

> Como usuario autorizado, deseo registrar una firma digital en una orden de trabajo para validar la ejecución del mantenimiento.

### Prioridad

**Media**

### Actor

- Field Technician
- Supervisor
- External Client

### Tipos de firma

```text
TECHNICIAN
SUPERVISOR
CLIENT
```

### Criterios de aceptación

- Una firma debe estar asociada a una orden.
- Una firma debe estar asociada a un usuario.
- El sistema registra el tipo de firma.
- El sistema registra la fecha de firma.
- El usuario debe tener autorización para firmar.
- La firma debe conservarse como parte del historial de la orden.

---

# 17. HU-017 — Consultar información de la empresa

### Historia

> Como administrador, deseo consultar y actualizar la información de mi empresa para mantener configurados correctamente los datos del sistema.

### Prioridad

**Alta**

### Actor

- Owner
- Admin

### Criterios de aceptación

- El usuario autorizado puede consultar la información de la empresa.
- Puede modificar los datos permitidos.
- Puede actualizar información de contacto.
- Puede actualizar dirección.
- Puede actualizar el logo.
- Los cambios pertenecen exclusivamente a la empresa correspondiente.
- Las modificaciones quedan registradas en auditoría.

---

# 18. HU-018 — Auditar operaciones del sistema

### Historia

> Como propietario o administrador autorizado, deseo consultar las operaciones relevantes realizadas en el sistema para mantener trazabilidad de las acciones.

### Prioridad

**Alta**

### Actor

- Owner
- Admin

### Acciones auditables

```text
INSERT
UPDATE
DELETE
LOGIN
LOGOUT
```

### Criterios de aceptación

- El sistema registra operaciones relevantes.
- Se registra el usuario responsable cuando corresponde.
- Se registra la tabla afectada.
- Se registra el identificador del registro.
- Se registra la acción.
- Se puede registrar la dirección IP.
- Se registra la fecha de la operación.
- Los registros de auditoría no deben ser modificados por usuarios comunes.
- La auditoría debe respetar el aislamiento entre empresas.

---

# 19. Matriz general de historias de usuario

| ID | Historia | Prioridad | Módulo |
|---|---|---|---|
| HU-001 | Registro e inicio de sesión | Alta | Authentication |
| HU-002 | Crear usuarios técnicos | Alta | Users |
| HU-003 | Registrar equipos | Alta | Equipment |
| HU-004 | Consultar historial de equipos | Alta | Equipment |
| HU-005 | Programar mantenimientos | Alta | Maintenance |
| HU-006 | Registrar actividades | Alta | Work Orders |
| HU-007 | Visualizar mantenimientos pendientes | Alta | Calendar |
| HU-008 | Alertas por correo | Alta | Alerts |
| HU-009 | Alertas dentro del sistema | Alta | Alerts |
| HU-010 | Generar reportes | Media | Reports |
| HU-011 | Gestionar roles y permisos | Alta | Roles |
| HU-012 | Gestionar categorías | Media | Equipment |
| HU-013 | Gestionar órdenes de trabajo | Alta | Work Orders |
| HU-014 | Gestionar incidencias | Alta | Incidents |
| HU-015 | Registrar evidencias | Media | Evidence |
| HU-016 | Registrar firmas digitales | Media | Signatures |
| HU-017 | Gestionar empresa | Alta | Companies |
| HU-018 | Auditar operaciones | Alta | Audit |

---

# 20. Relación con los módulos del backend

```text
Authentication
│
├── HU-001
│
Users
│
├── HU-002
│
Roles & Permissions
│
├── HU-011
│
Companies
│
├── HU-017
│
Equipment
│
├── HU-003
├── HU-004
└── HU-012
│
Maintenance
│
└── HU-005
│
Calendar & Alerts
│
├── HU-007
├── HU-008
└── HU-009
│
Work Orders
│
├── HU-006
└── HU-013
│
Evidence
│
└── HU-015
│
Signatures
│
└── HU-016
│
Incidents
│
└── HU-014
│
Reports
│
└── HU-010
│
Audit
│
└── HU-018
```

---

# 21. Regla de implementación

Cada historia de usuario deberá convertirse en una o más tareas técnicas.

Ejemplo:

```text
HU-003
Registrar equipos
        │
        ├── Modelo Equipment
        ├── EquipmentCreate
        ├── EquipmentResponse
        ├── EquipmentRepository
        ├── EquipmentService
        ├── POST /equipments
        ├── GET /equipments
        ├── GET /equipments/{id}
        ├── PATCH /equipments/{id}
        ├── DELETE /equipments/{id}
        │
        └── Tests
              ├── test_create_equipment
              ├── test_duplicate_code
              ├── test_invalid_status
              ├── test_unauthorized_access
              ├── test_decommissioned_equipment
              └── test_company_isolation
```

---

# 22. Criterio de aceptación global

Una historia de usuario solamente podrá marcarse como **COMPLETADA** cuando:

- [ ] La funcionalidad está implementada.
- [ ] Los modelos están correctamente tipados.
- [ ] Los schemas Pydantic están implementados.
- [ ] La lógica de negocio está implementada.
- [ ] La autorización está implementada.
- [ ] La validación multiempresa está implementada.
- [ ] Las funciones tienen documentación.
- [ ] Existen pruebas unitarias.
- [ ] Todas las pruebas pasan.
- [ ] Se corrigieron todos los errores detectados.
- [ ] La cobertura cumple el mínimo establecido.
- [ ] No existen errores de linting.
- [ ] No existen errores de tipado.
- [ ] El endpoint está documentado en Swagger/OpenAPI.

---

# 23. Regla TDD para cada historia

```text
HISTORIA DE USUARIO
        ↓
CRITERIOS DE ACEPTACIÓN
        ↓
TESTS
        ↓
IMPLEMENTACIÓN
        ↓
EJECUTAR TESTS
        ↓
¿FALLA?
   ┌────┴────┐
   │         │
   SÍ        NO
   │         │
   ▼         ▼
CORREGIR   REVISAR
CÓDIGO     CALIDAD
   │         │
   └────┬────┘
        ▼
   SIGUIENTE TEST
        │
        ▼
TODOS LOS TESTS OK
        │
        ▼
DOCUMENTACIÓN
        │
        ▼
HISTORIA COMPLETADA
```

**Regla fundamental:** si un test falla, no se continúa con la siguiente funcionalidad. Primero se analiza el fallo, se modifica el código y se vuelven a ejecutar las pruebas hasta obtener una ejecución completamente satisfactoria.