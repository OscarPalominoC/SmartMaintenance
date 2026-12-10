# Documentación de Endpoints - SmartMaintenance API

**Versión de la API:** `1.0.0`  
**Prefijo Base:** `/api/v1`  
**Formato de Intercambio:** `JSON` (`application/json`)

---

## 1. Convenciones Globales y Autenticación

### 1.1 Autenticación
Excepto en los endpoints públicos de autenticación (`/auth/register`, `/auth/login`, `/auth/refresh`) y el health check (`/health`), todas las solicitudes requieren el encabezado HTTP:

```http
Authorization: Bearer <jwt_access_token>
```

### 1.2 Multi-tenant
El aislamiento de datos se gestiona a nivel de sesión y token JWT mediante el campo `company_id`. Todos los recursos consultados o creados se asocian de forma transparente al tenant autenticado.

### 1.3 Códigos de Respuesta HTTP Comunes
- `200 OK`: Solicitud exitosa con respuesta.
- `201 Created`: Recurso creado exitosamente.
- `204 No Content`: Solicitud exitosa sin contenido retornado (ej. eliminaciones).
- `400 Bad Request`: Datos de entrada inválidos o error de validación de negocio.
- `401 Unauthorized`: Token ausente, inválido o expirado.
- `403 Forbidden`: Privilegios insuficientes para la acción.
- `404 Not Found`: Recurso no encontrado o no perteneciente al tenant.
- `422 Unprocessable Entity`: Error de validación de esquema Pydantic.

### 1.4 Cuerpo de los errores y contrato (C-10, C-11)
Toda respuesta 4xx/5xx es `application/problem+json` con el esquema `ProblemDetail`:

- `type`, `title`, `status`, `instance` y `request_id`;
- `detail`: un texto, o la lista de campos de un 422;
- `errors`: solo en un 422, con `loc`, `msg` y `type`, nunca el valor enviado.

El OpenAPI (`/openapi.json`) los documenta así.

El contrato está versionado en `backend/openapi-baseline.json`. `python scripts/export_openapi.py --check` (también en CI y en `tests/test_openapi_contract.py`) falla si la API cambia sin actualizar esa línea base. Si el cambio es intencional:

1. Ejecuta `--write`.
2. En el mismo commit, actualiza `frontend/src/types/domain.ts` y `services.ts`.

### 1.4 Enums del Sistema

| Enum | Valores Permitidos |
|---|---|
| **EquipmentStatus** | `ACTIVE`, `MAINTENANCE`, `OUT_OF_SERVICE`, `DECOMMISSIONED` |
| **Criticality** | `LOW`, `MEDIUM`, `HIGH` |
| **Priority** | `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` |
| **WorkOrderStatus** | `OPEN`, `ASSIGNED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED` |
| **CalendarStatus** | `PENDING`, `OVERDUE`, `COMPLETED`, `SKIPPED` |
| **IncidentStatus** | `OPEN`, `IN_PROGRESS`, `CLOSED` |
| **Urgency** | `LOW`, `MEDIUM`, `HIGH` |
| **SignatureType** | `TECHNICIAN`, `SUPERVISOR`, `CLIENT` |
| **AuditAction** | `INSERT`, `UPDATE`, `DELETE`, `LOGIN`, `LOGOUT` |

---

## 2. Health Check

### `GET /health`
- **Descripción:** Verificación básica de disponibilidad y liveness del servicio API.
- **Método HTTP:** `GET`
- **Autenticación:** No requerida.
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Estado del servicio.

```json
{
  "status": "ok"
}
```

---

## 3. Autenticación (`/api/v1/auth`)

### `POST /api/v1/auth/register`
- **Descripción:** Registra una nueva empresa tenant y su cuenta de usuario propietario inicial (Owner).
- **Método HTTP:** `POST`
- **Autenticación:** No requerida.
- **Parámetros de Entrada:**
  - **Body (JSON):**
    - `company` (*object*, requerido):
      - `name` (*string*, min: 2, max: 150, requerido): Nombre de la empresa.
      - `nit` (*string*, max: 30, opcional): Número de identificación tributaria.
      - `address` (*string*, opcional): Dirección física.
      - `phone` (*string*, max: 30, opcional): Teléfono corporativo.
      - `email` (*string/email*, opcional): Correo corporativo de la empresa.
    - `first_name` (*string*, min: 1, max: 100, requerido): Nombre del usuario propietario.
    - `last_name` (*string*, max: 100, opcional): Apellido del usuario propietario.
    - `email` (*string/email*, requerido): Correo electrónico del usuario.
    - `password` (*string*, min: 8, max: 128, requerido): Contraseña.

**Ejemplo de Solicitud:**
```json
{
  "company": {
    "name": "Industrias Metalmecánicas S.A.S.",
    "nit": "900123456-1",
    "address": "Calle 45 # 12-34",
    "phone": "+573001234567",
    "email": "contacto@indmetal.com"
  },
  "first_name": "Carlos",
  "last_name": "Gómez",
  "email": "carlos.gomez@indmetal.com",
  "password": "Password123*"
}
```

- **Salida:** `201 Created` - Par de tokens JWT para la sesión creada.

```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refresh_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "bearer"
}
```

---

### `POST /api/v1/auth/login`
- **Descripción:** Autentica a un usuario activo mediante correo y contraseña, emitiendo tokens JWT.
- **Método HTTP:** `POST`
- **Autenticación:** No requerida.
- **Parámetros de Entrada:**
  - **Body (JSON):**
    - `email` (*string/email*, requerido): Correo del usuario.
    - `password` (*string*, requerido): Contraseña.

**Ejemplo de Solicitud:**
```json
{
  "email": "carlos.gomez@indmetal.com",
  "password": "Password123*"
}
```

- **Salida:** `200 OK` - Par de tokens JWT.

```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refresh_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "bearer"
}
```

---

### `POST /api/v1/auth/refresh`
- **Descripción:** Renueva el access token y refresh token enviando un refresh token válido.
- **Método HTTP:** `POST`
- **Autenticación:** No requerida en headers (usa el payload).
- **Parámetros de Entrada:**
  - **Body (JSON):**
    - `refresh_token` (*string*, requerido): Token de refresco previo.

**Ejemplo de Solicitud:**
```json
{
  "refresh_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

- **Salida:** `200 OK` - Nuevo par de tokens JWT.

```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refresh_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "bearer"
}
```

---

### `POST /api/v1/auth/logout`
- **Descripción:** Finaliza la sesión actual del usuario autenticado.
- **Método HTTP:** `POST`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Mensaje de confirmación.

```json
{
  "message": "Successfully logged out"
}
```

---

### `POST /api/v1/auth/forgot-password`
- **Descripción:** Envía por correo un enlace para restablecer la contraseña (C-13). Responde siempre igual, exista o no la cuenta; solo un usuario activo recibe el correo, que sale después de responder (el tiempo de respuesta no revela nada).
- **Autenticación:** No requerida.
- **Entrada (JSON):** `email` (*string*, correo válido). Campos extra o un correo inválido → `422`.
- **Salida:** `202 Accepted` con `{"message": "..."}`.
- **Enlace:** `<PUBLIC_APP_URL>/reset-password?token=<token>`. El token es aleatorio (256 bits); la BD guarda solo su SHA-256 (`tokens_restablecimiento`). Vence en 30 minutos, sirve una vez y una nueva solicitud anula los enlaces anteriores. El correo va en el idioma del usuario.
- **Límites:** 10 solicitudes cada 15 min por IP y 3 por hora por correo → `429` con `Retry-After`. Los contadores son por proceso.

### `POST /api/v1/auth/reset-password`
- **Descripción:** Fija la nueva contraseña con el token del enlace y cierra todas las sesiones del usuario (mismo corte que el cambio de contraseña, C-04). Queda en la auditoría (`UPDATE` sobre `usuarios`, "password reset by email link").
- **Autenticación:** No requerida.
- **Entrada (JSON):** `token` (20–128 caracteres) y `new_password` (8–128). → `422` si no cumple.
- **Salida:** `200 OK` con `{"message": "..."}`. Enlace desconocido, usado, vencido o de un usuario inactivo → `400`.
- **Límite:** 10 intentos cada 15 min por IP → `429` con `Retry-After`.

### `GET /api/v1/auth/me`
- **Descripción:** Devuelve la información del perfil del usuario actualmente autenticado.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Datos del usuario en sesión.

```json
{
  "id": 1,
  "company_id": 1,
  "first_name": "Carlos",
  "last_name": "Gómez",
  "email": "carlos.gomez@indmetal.com",
  "phone": "+573001234567",
  "is_owner": true,
  "active": true,
  "last_login": "2026-08-16T18:30:00",
  "created_at": "2026-08-01T10:00:00",
  "email_alerts": true,
  "language": "es"
}
```

`email_alerts` y `language` (C-14) son las preferencias del correo diario de alertas.

### `PATCH /api/v1/auth/me/preferences`
- **Descripción:** Cambia las preferencias del propio usuario: recibir o no el correo diario de alertas y el idioma de los correos (C-14). Cada usuario solo cambia las suyas, así que no hay 403 ni 404.
- **Método HTTP:** `PATCH`
- **Autenticación:** Requerida (`Bearer Token`); sin token, `401`.
- **Entrada (JSON):** `email_alerts` (*boolean*, opcional) y `language` (`es` | `en`, opcional). Un campo omitido no cambia; `null`, otro idioma o un campo desconocido responden `422`.
- **Salida:** `200 OK` con el usuario actualizado (misma forma que `GET /auth/me`).

### Correo diario de alertas (C-14)
- Un correo al día por usuario activo con `email_alerts = true` y permiso `MAINTENANCE:read` (o propietario), con los mantenimientos vencidos y los de los próximos 7 días **de su empresa**, en su idioma. Si la empresa no tiene alertas, no se envía nada.
- La tabla `envios_alertas_correo` (único por usuario y día) evita duplicados aunque la tarea se ejecute varias veces o en varios procesos; si el envío falla, se reintenta en la siguiente ejecución.
- Se ejecuta con `python -m app.jobs.daily_alerts` (cron) o dentro de la app a la hora `ALERT_EMAIL_HOUR_UTC`. `ALERT_EMAIL_DAILY_LIMIT` (450 por defecto) limita los correos diarios de la cuenta SMTP.

---

## 4. Gestión de Empresas (`/api/v1/companies`)

### `GET /api/v1/companies/me`
- **Descripción:** Obtiene los detalles de la empresa/tenant a la que pertenece el usuario autenticado.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Información de la empresa.

```json
{
  "id": 1,
  "name": "Industrias Metalmecánicas S.A.S.",
  "nit": "900123456-1",
  "address": "Calle 45 # 12-34",
  "phone": "+573001234567",
  "email": "contacto@indmetal.com",
  "logo": "https://storage.empresa.com/logos/empresa1.png",
  "owner_id": 1,
  "active": true,
  "created_at": "2026-08-01T10:00:00"
}
```

---

### `PATCH /api/v1/companies/me`
- **Descripción:** Actualiza los datos o el logo de la empresa/tenant actual.
- **Método HTTP:** `PATCH`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Body (JSON):**
    - `name` (*string*, min: 2, max: 150, opcional)
    - `nit` (*string*, max: 30, opcional)
    - `address` (*string*, opcional)
    - `phone` (*string*, max: 30, opcional)
    - `email` (*string/email*, opcional)
    - `logo` (*string*, opcional): URL o ruta del logo.
    - `active` (*boolean*, opcional)

**Ejemplo de Solicitud:**
```json
{
  "phone": "+573119876543",
  "address": "Carrera 68D # 15-20",
  "logo": "https://storage.empresa.com/logos/logo-v2.png"
}
```

- **Salida:** `200 OK` - Información actualizada de la empresa.

```json
{
  "id": 1,
  "name": "Industrias Metalmecánicas S.A.S.",
  "nit": "900123456-1",
  "address": "Carrera 68D # 15-20",
  "phone": "+573119876543",
  "email": "contacto@indmetal.com",
  "logo": "https://storage.empresa.com/logos/logo-v2.png",
  "owner_id": 1,
  "active": true,
  "created_at": "2026-08-01T10:00:00"
}
```

---

## 5. Gestión de Usuarios (`/api/v1/users`)

### `POST /api/v1/users`
- **Descripción:** Registra un nuevo usuario perteneciente a la empresa tenant.
- **Método HTTP:** `POST`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Body (JSON):**
    - `first_name` (*string*, min: 1, max: 100, requerido): Nombre del usuario.
    - `last_name` (*string*, max: 100, opcional): Apellido del usuario.
    - `email` (*string/email*, requerido): Correo electrónico corporativo.
    - `password` (*string*, min: 8, max: 128, requerido): Contraseña inicial.
    - `phone` (*string*, max: 30, opcional): Teléfono de contacto.

**Ejemplo de Solicitud:**
```json
{
  "first_name": "Andrés",
  "last_name": "Martínez",
  "email": "andres.martinez@indmetal.com",
  "password": "TecnicoPass123*",
  "phone": "+573123456789"
}
```

- **Salida:** `201 Created` - Usuario creado.

```json
{
  "id": 2,
  "company_id": 1,
  "first_name": "Andrés",
  "last_name": "Martínez",
  "email": "andres.martinez@indmetal.com",
  "phone": "+573123456789",
  "is_owner": false,
  "active": true,
  "last_login": null,
  "created_at": "2026-08-16T19:00:00"
}
```

---

### `GET /api/v1/users`
- **Descripción:** Lista todos los usuarios registrados en el tenant.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Lista de usuarios.

```json
[
  {
    "id": 1,
    "company_id": 1,
    "first_name": "Carlos",
    "last_name": "Gómez",
    "email": "carlos.gomez@indmetal.com",
    "phone": "+573001234567",
    "is_owner": true,
    "active": true,
    "last_login": "2026-08-16T18:30:00",
    "created_at": "2026-08-01T10:00:00"
  },
  {
    "id": 2,
    "company_id": 1,
    "first_name": "Andrés",
    "last_name": "Martínez",
    "email": "andres.martinez@indmetal.com",
    "phone": "+573123456789",
    "is_owner": false,
    "active": true,
    "last_login": null,
    "created_at": "2026-08-16T19:00:00"
  }
]
```

---

### `GET /api/v1/users/{user_id}`
- **Descripción:** Obtiene los detalles de un usuario específico según su identificador.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `user_id` (*integer*, requerido): ID del usuario a consultar.
- **Salida:** `200 OK` - Detalles del usuario.

```json
{
  "id": 2,
  "company_id": 1,
  "first_name": "Andrés",
  "last_name": "Martínez",
  "email": "andres.martinez@indmetal.com",
  "phone": "+573123456789",
  "is_owner": false,
  "active": true,
  "last_login": null,
  "created_at": "2026-08-16T19:00:00"
}
```

---

### `PATCH /api/v1/users/{user_id}`
- **Descripción:** Actualiza los datos personales o el estado de activación de un usuario.
- **Método HTTP:** `PATCH`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `user_id` (*integer*, requerido): ID del usuario.
  - **Body (JSON):**
    - `first_name` (*string*, min: 1, max: 100, opcional)
    - `last_name` (*string*, max: 100, opcional)
    - `phone` (*string*, max: 30, opcional)
    - `active` (*boolean*, opcional)

**Ejemplo de Solicitud:**
```json
{
  "phone": "+573159998877",
  "active": true
}
```

- **Salida:** `200 OK` - Datos actualizados del usuario.

```json
{
  "id": 2,
  "company_id": 1,
  "first_name": "Andrés",
  "last_name": "Martínez",
  "email": "andres.martinez@indmetal.com",
  "phone": "+573159998877",
  "is_owner": false,
  "active": true,
  "last_login": null,
  "created_at": "2026-08-16T19:00:00"
}
```

---

### `DELETE /api/v1/users/{user_id}`
- **Descripción:** Elimina o desactiva a un usuario del tenant.
- **Método HTTP:** `DELETE`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `user_id` (*integer*, requerido): ID del usuario a eliminar.
- **Salida:** `204 No Content` - Sin cuerpo de respuesta.

---

### `POST /api/v1/users/me/password`
- **Descripción:** Permite al usuario en sesión cambiar su contraseña actual.
- **Método HTTP:** `POST`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Body (JSON):**
    - `current_password` (*string*, requerido): Contraseña actual.
    - `new_password` (*string*, min: 8, max: 128, requerido): Nueva contraseña.

**Ejemplo de Solicitud:**
```json
{
  "current_password": "Password123*",
  "new_password": "NewSecretPassword2026*"
}
```

- **Salida:** `200 OK` - Mensaje de confirmación.

```json
{
  "message": "Password updated successfully"
}
```

---

## 6. Roles y Permisos (`/api/v1/roles` & `/api/v1/permissions`)

### `POST /api/v1/roles`
- **Descripción:** Crea un nuevo rol personalizado dentro del tenant.
- **Método HTTP:** `POST`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Body (JSON):**
    - `code` (*string*, patrón regex `^[A-Z0-9_]+$`, max: 50, requerido): Código identificador único del rol.
    - `name` (*string*, min: 1, max: 100, requerido): Nombre legible del rol.
    - `description` (*string*, opcional): Descripción de funciones.

**Ejemplo de Solicitud:**
```json
{
  "code": "TECH_SPECIALIST",
  "name": "Técnico Especialista",
  "description": "Técnico con permisos para ejecutar y cerrar órdenes de alta prioridad"
}
```

- **Salida:** `201 Created` - Rol creado.

```json
{
  "id": 4,
  "company_id": 1,
  "code": "TECH_SPECIALIST",
  "name": "Técnico Especialista",
  "description": "Técnico con permisos para ejecutar y cerrar órdenes de alta prioridad",
  "system": false,
  "active": true
}
```

---

### `GET /api/v1/roles`
- **Descripción:** Lista los roles disponibles para el tenant (roles del sistema y personalizados).
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Lista de roles.

```json
[
  {
    "id": 1,
    "company_id": 1,
    "code": "ADMIN",
    "name": "Administrador",
    "description": "Control total sobre la organización",
    "system": true,
    "active": true
  },
  {
    "id": 2,
    "company_id": 1,
    "code": "SUPERVISOR",
    "name": "Supervisor de Mantenimiento",
    "description": "Gestión y aprobación de mantenimientos",
    "system": true,
    "active": true
  }
]
```

---

### `GET /api/v1/roles/{role_id}`
- **Descripción:** Obtiene los detalles de un rol por su identificador.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `role_id` (*integer*, requerido): ID del rol.
- **Salida:** `200 OK` - Datos del rol.

```json
{
  "id": 4,
  "company_id": 1,
  "code": "TECH_SPECIALIST",
  "name": "Técnico Especialista",
  "description": "Técnico con permisos para ejecutar y cerrar órdenes de alta prioridad",
  "system": false,
  "active": true
}
```

---

### `PATCH /api/v1/roles/{role_id}`
- **Descripción:** Actualiza el nombre, descripción o estado de un rol personalizado.
- **Método HTTP:** `PATCH`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `role_id` (*integer*, requerido): ID del rol.
  - **Body (JSON):**
    - `name` (*string*, min: 1, max: 100, opcional)
    - `description` (*string*, opcional)
    - `active` (*boolean*, opcional)

**Ejemplo de Solicitud:**
```json
{
  "name": "Técnico Especialista Senior",
  "description": "Líder de cuadrilla técnica"
}
```

- **Salida:** `200 OK` - Rol actualizado.

```json
{
  "id": 4,
  "company_id": 1,
  "code": "TECH_SPECIALIST",
  "name": "Técnico Especialista Senior",
  "description": "Líder de cuadrilla técnica",
  "system": false,
  "active": true
}
```

---

### `DELETE /api/v1/roles/{role_id}`
- **Descripción:** Elimina un rol personalizado. Los roles marcados como `system: true` están protegidos y no pueden eliminarse.
- **Método HTTP:** `DELETE`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `role_id` (*integer*, requerido): ID del rol.
- **Salida:** `204 No Content` - Sin cuerpo de respuesta.

---

### `GET /api/v1/roles/{role_id}/permissions`
- **Descripción:** Lista los permisos asignados a un rol determinado.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `role_id` (*integer*, requerido): ID del rol.
- **Salida:** `200 OK` - Lista de permisos asignados.

```json
[
  {
    "id": 1,
    "module_id": 1,
    "code": "EQUIPMENT_VIEW",
    "read": true,
    "write": false,
    "delete": false,
    "approve": false
  },
  {
    "id": 2,
    "module_id": 1,
    "code": "EQUIPMENT_MANAGE",
    "read": true,
    "write": true,
    "delete": true,
    "approve": false
  }
]
```

---

### `POST /api/v1/roles/{role_id}/permissions`
- **Descripción:** Asigna una lista de identificadores de permisos a un rol.
- **Método HTTP:** `POST`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `role_id` (*integer*, requerido): ID del rol.
  - **Body (JSON):**
    - `permission_ids` (*list[integer]*, requerido): Lista de IDs de permisos a asociar.

**Ejemplo de Solicitud:**
```json
{
  "permission_ids": [1, 2, 5, 8]
}
```

- **Salida:** `200 OK` - Lista actualizada de permisos asociados al rol.

```json
[
  {
    "id": 1,
    "module_id": 1,
    "code": "EQUIPMENT_VIEW",
    "read": true,
    "write": false,
    "delete": false,
    "approve": false
  },
  {
    "id": 2,
    "module_id": 1,
    "code": "EQUIPMENT_MANAGE",
    "read": true,
    "write": true,
    "delete": true,
    "approve": false
  }
]
```

---

### `GET /api/v1/permissions/modules`
- **Descripción:** Lista el catálogo de módulos funcionales del sistema.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Lista de módulos.

```json
[
  {
    "id": 1,
    "code": "EQUIPMENT",
    "name": "Gestión de Equipos"
  },
  {
    "id": 2,
    "code": "WORK_ORDERS",
    "name": "Órdenes de Trabajo"
  },
  {
    "id": 3,
    "code": "MAINTENANCE_PLANS",
    "name": "Planes y Calendario"
  }
]
```

---

### `GET /api/v1/permissions`
- **Descripción:** Lista el catálogo completo de permisos disponibles en el sistema.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Catálogo de permisos.

```json
[
  {
    "id": 1,
    "module_id": 1,
    "code": "EQUIPMENT_READ",
    "read": true,
    "write": false,
    "delete": false,
    "approve": false
  },
  {
    "id": 2,
    "module_id": 1,
    "code": "EQUIPMENT_ALL",
    "read": true,
    "write": true,
    "delete": true,
    "approve": true
  }
]
```

---

## 7. Categorías de Equipos (`/api/v1/categories`)

### `POST /api/v1/categories`
- **Descripción:** Crea una categoría para clasificación de activos/equipos.
- **Método HTTP:** `POST`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Body (JSON):**
    - `code` (*string*, min: 1, max: 50, requerido): Código único dentro del tenant.
    - `name` (*string*, min: 1, max: 100, requerido): Nombre de la categoría.
    - `description` (*string*, opcional): Descripción.

**Ejemplo de Solicitud:**
```json
{
  "code": "PUMPS",
  "name": "Bombas Hidráulicas y Centrífugas",
  "description": "Equipos de bombeo y recirculación de fluidos"
}
```

- **Salida:** `201 Created` - Categoría creada.

```json
{
  "id": 1,
  "company_id": 1,
  "code": "PUMPS",
  "name": "Bombas Hidráulicas y Centrífugas",
  "description": "Equipos de bombeo y recirculación de fluidos"
}
```

---

### `GET /api/v1/categories`
- **Descripción:** Lista las categorías de equipos registradas para el tenant.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Lista de categorías.

```json
[
  {
    "id": 1,
    "company_id": 1,
    "code": "PUMPS",
    "name": "Bombas Hidráulicas y Centrífugas",
    "description": "Equipos de bombeo y recirculación de fluidos"
  }
]
```

---

### `GET /api/v1/categories/{category_id}`
- **Descripción:** Obtiene los datos de una categoría por su ID.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `category_id` (*integer*, requerido): ID de la categoría.
- **Salida:** `200 OK` - Datos de la categoría.

```json
{
  "id": 1,
  "company_id": 1,
  "code": "PUMPS",
  "name": "Bombas Hidráulicas y Centrífugas",
  "description": "Equipos de bombeo y recirculación de fluidos"
}
```

---

### `PATCH /api/v1/categories/{category_id}`
- **Descripción:** Actualiza el nombre o descripción de una categoría.
- **Método HTTP:** `PATCH`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `category_id` (*integer*, requerido): ID de la categoría.
  - **Body (JSON):**
    - `name` (*string*, min: 1, max: 100, opcional)
    - `description` (*string*, opcional)

**Ejemplo de Solicitud:**
```json
{
  "name": "Bombas y Sistemas de Presión"
}
```

- **Salida:** `200 OK` - Categoría actualizada.

```json
{
  "id": 1,
  "company_id": 1,
  "code": "PUMPS",
  "name": "Bombas y Sistemas de Presión",
  "description": "Equipos de bombeo y recirculación de fluidos"
}
```

---

### `DELETE /api/v1/categories/{category_id}`
- **Descripción:** Elimina una categoría de equipos del tenant.
- **Método HTTP:** `DELETE`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `category_id` (*integer*, requerido): ID de la categoría.
- **Salida:** `204 No Content` - Sin cuerpo de respuesta.

---

## 8. Equipos y Fichas Técnicas (`/api/v1/equipment`)

### `POST /api/v1/equipment`
- **Descripción:** Registra un nuevo equipo/activo dentro de la empresa.
- **Método HTTP:** `POST`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Body (JSON):**
    - `code` (*string*, min: 1, max: 50, requerido): Código de inventario o placa del equipo.
    - `name` (*string*, min: 1, max: 150, requerido): Nombre del equipo.
    - `category_id` (*integer*, opcional): ID de la categoría.
    - `brand` (*string*, opcional): Marca.
    - `model` (*string*, opcional): Modelo.
    - `serial_number` (*string*, opcional): Número de serie.
    - `location` (*string*, opcional): Ubicación física dentro de la planta.
    - `acquisition_date` (*date*, formato `YYYY-MM-DD`, opcional): Fecha de adquisición.
    - `status` (*EquipmentStatus*, default: `ACTIVE`): `ACTIVE`, `MAINTENANCE`, `OUT_OF_SERVICE`, `DECOMMISSIONED`.
    - `criticality` (*Criticality*, default: `MEDIUM`): `LOW`, `MEDIUM`, `HIGH`.

**Ejemplo de Solicitud:**
```json
{
  "code": "BMB-001",
  "name": "Bomba Centrífuga Principal",
  "category_id": 1,
  "brand": "Grundfos",
  "model": "CR 15-3",
  "serial_number": "SN-98234710",
  "location": "Planta 1 - Cuarto de Bombas",
  "acquisition_date": "2024-03-15",
  "status": "ACTIVE",
  "criticality": "HIGH"
}
```

- **Salida:** `201 Created` - Equipo registrado.

```json
{
  "id": 1,
  "company_id": 1,
  "category_id": 1,
  "code": "BMB-001",
  "name": "Bomba Centrífuga Principal",
  "brand": "Grundfos",
  "model": "CR 15-3",
  "serial_number": "SN-98234710",
  "location": "Planta 1 - Cuarto de Bombas",
  "acquisition_date": "2024-03-15",
  "status": "ACTIVE",
  "criticality": "HIGH",
  "created_at": "2026-08-16T19:10:00"
}
```

---

### `GET /api/v1/equipment`
- **Descripción:** Lista todos los equipos/activos registrados en el tenant.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Lista de equipos.

```json
[
  {
    "id": 1,
    "company_id": 1,
    "category_id": 1,
    "code": "BMB-001",
    "name": "Bomba Centrífuga Principal",
    "brand": "Grundfos",
    "model": "CR 15-3",
    "serial_number": "SN-98234710",
    "location": "Planta 1 - Cuarto de Bombas",
    "acquisition_date": "2024-03-15",
    "status": "ACTIVE",
    "criticality": "HIGH",
    "created_at": "2026-08-16T19:10:00"
  }
]
```

---

### `GET /api/v1/equipment/{equipment_id}`
- **Descripción:** Obtiene los datos detallados de un equipo específico.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `equipment_id` (*integer*, requerido): ID del equipo.
- **Salida:** `200 OK` - Datos del equipo.

```json
{
  "id": 1,
  "company_id": 1,
  "category_id": 1,
  "code": "BMB-001",
  "name": "Bomba Centrífuga Principal",
  "brand": "Grundfos",
  "model": "CR 15-3",
  "serial_number": "SN-98234710",
  "location": "Planta 1 - Cuarto de Bombas",
  "acquisition_date": "2024-03-15",
  "status": "ACTIVE",
  "criticality": "HIGH",
  "created_at": "2026-08-16T19:10:00"
}
```

---

### `PATCH /api/v1/equipment/{equipment_id}`
- **Descripción:** Actualiza campos descriptivos, estado operativo o criticidad de un equipo.
- **Método HTTP:** `PATCH`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `equipment_id` (*integer*, requerido): ID del equipo.
  - **Body (JSON):**
    - `category_id` (*integer*, opcional)
    - `name` (*string*, min: 1, max: 150, opcional)
    - `brand` (*string*, opcional)
    - `model` (*string*, opcional)
    - `serial_number` (*string*, opcional)
    - `location` (*string*, opcional)
    - `acquisition_date` (*date*, formato `YYYY-MM-DD`, opcional)
    - `status` (*EquipmentStatus*, opcional)
    - `criticality` (*Criticality*, opcional)

**Ejemplo de Solicitud:**
```json
{
  "status": "MAINTENANCE",
  "location": "Taller de Mantenimiento"
}
```

- **Salida:** `200 OK` - Equipo actualizado.

```json
{
  "id": 1,
  "company_id": 1,
  "category_id": 1,
  "code": "BMB-001",
  "name": "Bomba Centrífuga Principal",
  "brand": "Grundfos",
  "model": "CR 15-3",
  "serial_number": "SN-98234710",
  "location": "Taller de Mantenimiento",
  "acquisition_date": "2024-03-15",
  "status": "MAINTENANCE",
  "criticality": "HIGH",
  "created_at": "2026-08-16T19:10:00"
}
```

---

### `DELETE /api/v1/equipment/{equipment_id}`
- **Descripción:** Elimina un equipo del inventario del tenant.
- **Método HTTP:** `DELETE`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `equipment_id` (*integer*, requerido): ID del equipo.
- **Salida:** `204 No Content` - Sin cuerpo de respuesta.

---

### `GET /api/v1/equipment/{equipment_id}/spec`
- **Descripción:** Consulta la ficha técnica (datos de ingeniería/fabricación) asociada a un equipo.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `equipment_id` (*integer*, requerido): ID del equipo.
- **Salida:** `200 OK` - Ficha técnica.

```json
{
  "id": 1,
  "equipment_id": 1,
  "manufacturer": "Grundfos Pumps Corp",
  "power": "7.5 kW",
  "voltage": "440V / 3F",
  "current": "14.2 A",
  "capacity": "15 m3/h @ 80m",
  "weight": "85 kg",
  "manual_url": "https://storage.empresa.com/manuals/cr15-3-manual.pdf",
  "notes": "Requiere lubricación de sellos cada 500 horas de operación"
}
```

---

### `PUT /api/v1/equipment/{equipment_id}/spec`
- **Descripción:** Crea o actualiza completamente la ficha técnica de un equipo (Upsert).
- **Método HTTP:** `PUT`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `equipment_id` (*integer*, requerido): ID del equipo.
  - **Body (JSON):**
    - `manufacturer` (*string*, max: 150, opcional)
    - `power` (*string*, max: 50, opcional)
    - `voltage` (*string*, max: 50, opcional)
    - `current` (*string*, max: 50, opcional)
    - `capacity` (*string*, max: 50, opcional)
    - `weight` (*string*, max: 50, opcional)
    - `manual_url` (*string*, opcional)
    - `notes` (*string*, opcional)

**Ejemplo de Solicitud:**
```json
{
  "manufacturer": "Grundfos Pumps Corp",
  "power": "7.5 kW",
  "voltage": "440V / 3F",
  "current": "14.2 A",
  "capacity": "15 m3/h @ 80m",
  "weight": "85 kg",
  "manual_url": "https://storage.empresa.com/manuals/cr15-3-manual.pdf",
  "notes": "Requiere lubricación de sellos cada 500 horas de operación"
}
```

- **Salida:** `200 OK` - Ficha técnica guardada.

```json
{
  "id": 1,
  "equipment_id": 1,
  "manufacturer": "Grundfos Pumps Corp",
  "power": "7.5 kW",
  "voltage": "440V / 3F",
  "current": "14.2 A",
  "capacity": "15 m3/h @ 80m",
  "weight": "85 kg",
  "manual_url": "https://storage.empresa.com/manuals/cr15-3-manual.pdf",
  "notes": "Requiere lubricación de sellos cada 500 horas de operación"
}
```

---

### `GET /api/v1/equipment/{equipment_id}/history`
- **Descripción:** Obtiene la hoja de vida / historial consolidado del equipo, integrando sus datos generales, ficha técnica, historial de órdenes de trabajo e historial de incidencias. Las listas y la línea de tiempo van de la más reciente a la más antigua (C-12).
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`), permiso `EQUIPMENT:read`.
- **Parámetros de Entrada:**
  - **Path:** `equipment_id` (*integer*, requerido): ID del equipo. Un equipo de otra empresa responde `404`.
  - **Query (opcionales):**
    - `date_from` (*date*, `AAAA-MM-DD`): primer día incluido (UTC). Filtra las OT por `created_at` y los incidentes por `reported_at`.
    - `date_to` (*date*): último día incluido (UTC). Si es anterior a `date_from`, responde `422`.
    - `type` (`WORK_ORDER` | `INCIDENT`): solo OT o solo incidentes; la otra lista llega vacía. Otro valor responde `422`.
- **Salida:** `200 OK` - Historial consolidado. Además de `work_orders` e `incidents`, incluye `timeline`: cada entrada tiene `kind` (`WORK_ORDER`/`INCIDENT`), `id`, `occurred_at`, `status`, `description`, `priority` (prioridad de la OT o urgencia del incidente), `activities_total`, `activities_completed` y `evidence_count` (los tres en 0 para incidentes).

```json
{
  "equipment": {
    "id": 1,
    "company_id": 1,
    "category_id": 1,
    "code": "BMB-001",
    "name": "Bomba Centrífuga Principal",
    "brand": "Grundfos",
    "model": "CR 15-3",
    "serial_number": "SN-98234710",
    "location": "Planta 1 - Cuarto de Bombas",
    "acquisition_date": "2024-03-15",
    "status": "ACTIVE",
    "criticality": "HIGH",
    "created_at": "2026-08-16T19:10:00"
  },
  "spec": {
    "id": 1,
    "equipment_id": 1,
    "manufacturer": "Grundfos Pumps Corp",
    "power": "7.5 kW",
    "voltage": "440V / 3F",
    "current": "14.2 A",
    "capacity": "15 m3/h @ 80m",
    "weight": "85 kg",
    "manual_url": "https://storage.empresa.com/manuals/cr15-3-manual.pdf",
    "notes": "Requiere lubricación de sellos cada 500 horas"
  },
  "work_orders": [
    {
      "id": 10,
      "company_id": 1,
      "equipment_id": 1,
      "maintenance_type_id": 1,
      "technician_id": 2,
      "requester_id": 1,
      "priority": "MEDIUM",
      "status": "COMPLETED",
      "description": "Mantenimiento preventivo bimensual",
      "notes": "Cambio de rodamientos ejecutado sin novedad",
      "created_at": "2026-07-01T08:00:00",
      "scheduled_date": "2026-07-05T08:00:00",
      "start_date": "2026-07-05T08:30:00",
      "completion_date": "2026-07-05T12:00:00"
    }
  ],
  "incidents": [
    {
      "id": 3,
      "company_id": 1,
      "equipment_id": 1,
      "reporter_id": 2,
      "urgency": "MEDIUM",
      "status": "CLOSED",
      "description": "Vibración inusual en acople de motor",
      "photo": "https://storage.empresa.com/incidents/inc-3.jpg",
      "reported_at": "2026-06-20T14:15:00"
    }
  ]
}
```

---

## 9. Mantenimiento: Catálogo, Planes y Calendario (`/api/v1/maintenance`)

### `POST /api/v1/maintenance/types`
- **Descripción:** Crea un tipo de mantenimiento en el catálogo general (ej. Preventivo, Correctivo, Predictivo).
- **Método HTTP:** `POST`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Body (JSON):**
    - `code` (*string*, min: 1, max: 50, requerido): Código del tipo.
    - `name` (*string*, min: 1, max: 100, requerido): Nombre del tipo.

**Ejemplo de Solicitud:**
```json
{
  "code": "PREV",
  "name": "Mantenimiento Preventivo"
}
```

- **Salida:** `201 Created` - Tipo de mantenimiento creado.

```json
{
  "id": 1,
  "code": "PREV",
  "name": "Mantenimiento Preventivo"
}
```

---

### `GET /api/v1/maintenance/types`
- **Descripción:** Lista los tipos de mantenimiento registrados en el catálogo.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Lista de tipos de mantenimiento.

```json
[
  {
    "id": 1,
    "code": "PREV",
    "name": "Mantenimiento Preventivo"
  },
  {
    "id": 2,
    "code": "CORR",
    "name": "Mantenimiento Correctivo"
  },
  {
    "id": 3,
    "code": "PRED",
    "name": "Mantenimiento Predictivo"
  }
]
```

---

### `POST /api/v1/maintenance/plans`
- **Descripción:** Crea un plan de mantenimiento periódico para un equipo.
- **Método HTTP:** `POST`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Body (JSON):**
    - `equipment_id` (*integer*, requerido): ID del equipo.
    - `maintenance_type_id` (*integer*, requerido): ID del tipo de mantenimiento.
    - `frequency_days` (*integer*, > 0, requerido): Frecuencia en días entre intervenciones.
    - `description` (*string*, opcional): Instrucciones y alcance del plan.

**Ejemplo de Solicitud:**
```json
{
  "equipment_id": 1,
  "maintenance_type_id": 1,
  "frequency_days": 60,
  "description": "Inspección de rodamientos, alineación y lubricación"
}
```

- **Salida:** `201 Created` - Plan de mantenimiento creado.

```json
{
  "id": 1,
  "equipment_id": 1,
  "maintenance_type_id": 1,
  "frequency_days": 60,
  "description": "Inspección de rodamientos, alineación y lubricación",
  "active": true
}
```

---

### `GET /api/v1/maintenance/plans`
- **Descripción:** Lista todos los planes de mantenimiento registrados para el tenant.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Lista de planes de mantenimiento.

```json
[
  {
    "id": 1,
    "equipment_id": 1,
    "maintenance_type_id": 1,
    "frequency_days": 60,
    "description": "Inspección de rodamientos, alineación y lubricación",
    "active": true
  }
]
```

---

### `GET /api/v1/maintenance/plans/{plan_id}`
- **Descripción:** Consulta un plan de mantenimiento por su identificador.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `plan_id` (*integer*, requerido): ID del plan.
- **Salida:** `200 OK` - Detalles del plan.

```json
{
  "id": 1,
  "equipment_id": 1,
  "maintenance_type_id": 1,
  "frequency_days": 60,
  "description": "Inspección de rodamientos, alineación y lubricación",
  "active": true
}
```

---

### `PATCH /api/v1/maintenance/plans/{plan_id}`
- **Descripción:** Actualiza la frecuencia, descripción o estado activo de un plan.
- **Método HTTP:** `PATCH`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `plan_id` (*integer*, requerido): ID del plan.
  - **Body (JSON):**
    - `frequency_days` (*integer*, > 0, opcional)
    - `description` (*string*, opcional)
    - `active` (*boolean*, opcional)

**Ejemplo de Solicitud:**
```json
{
  "frequency_days": 45,
  "active": true
}
```

- **Salida:** `200 OK` - Plan actualizado.

```json
{
  "id": 1,
  "equipment_id": 1,
  "maintenance_type_id": 1,
  "frequency_days": 45,
  "description": "Inspección de rodamientos, alineación y lubricación",
  "active": true
}
```

---

### `POST /api/v1/maintenance/calendar`
- **Descripción:** Agenda una ocurrencia o evento programado en el calendario derivado de un plan.
- **Método HTTP:** `POST`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Body (JSON):**
    - `plan_id` (*integer*, requerido): ID del plan de mantenimiento.
    - `scheduled_date` (*date*, formato `YYYY-MM-DD`, requerido): Fecha agendada.

**Ejemplo de Solicitud:**
```json
{
  "plan_id": 1,
  "scheduled_date": "2026-09-01"
}
```

- **Errores:** `409` si el plan ya tiene una ocurrencia ese día (par único `plan_id` + `scheduled_date`, C-28).
- **Salida:** `201 Created` - Evento agendado en calendario.

```json
{
  "id": 1,
  "plan_id": 1,
  "scheduled_date": "2026-09-01",
  "status": "PENDING"
}
```

---

### `GET /api/v1/maintenance/calendar`
- **Descripción:** Lista los eventos programados en el calendario de mantenimiento del tenant.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Lista de eventos del calendario.

```json
[
  {
    "id": 1,
    "plan_id": 1,
    "scheduled_date": "2026-09-01",
    "status": "PENDING"
  }
]
```

---

### `PATCH /api/v1/maintenance/calendar/{calendar_id}`
- **Descripción:** Omite o reprograma una ocurrencia del calendario (C-44, C-45). `COMPLETED` ya no se asigna a mano: la ocurrencia se completa al aprobar su OT.
- **Método HTTP:** `PATCH`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `calendar_id` (*integer*, requerido): ID del evento de calendario.
  - **Body (JSON):**
    - `status` (*opcional*): `PENDING`, `OVERDUE` o `SKIPPED`. `COMPLETED` → 422.
    - `scheduled_date` (*date*, opcional): nueva fecha. Solo ocurrencias `PENDING`/`OVERDUE` sin OT abierta; si el plan ya tiene una ocurrencia en esa fecha → 409. Una `OVERDUE` reprogramada a futuro vuelve a `PENDING`. Se audita.
    - `reason` (*string*, 10 a 500 caracteres): obligatorio con `status: SKIPPED` (422 si falta). La ocurrencia `SKIPPED` no cuenta como cumplida ni vencida en el KPI de cumplimiento preventivo, no genera alertas y no admite crear una OT (409). Se audita.

**Ejemplo de Solicitud:**
```json
{
  "status": "SKIPPED",
  "reason": "El equipo estuvo fuera de servicio todo el mes"
}
```

- **Salida:** `200 OK` - Evento de calendario actualizado.

```json
{
  "id": 1,
  "plan_id": 1,
  "scheduled_date": "2026-09-01",
  "status": "COMPLETED"
}
```

---

## 10. Órdenes de Trabajo, Checklist, Evidencias y Firmas (`/api/v1/work-orders`)

### `POST /api/v1/work-orders`
- **Descripción:** Crea una nueva orden de trabajo de mantenimiento.
- **Método HTTP:** `POST`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Body (JSON):**
    - `equipment_id` (*integer*, requerido): ID del equipo objeto de la orden.
    - `maintenance_type_id` (*integer*, opcional): ID del tipo de mantenimiento.
    - `technician_id` (*integer*, opcional): ID del usuario técnico asignado.
    - `priority` (*Priority*, default: `MEDIUM`): `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`.
    - `description` (*string*, opcional): Descripción de los trabajos requeridos.
    - `scheduled_date` (*datetime*, formato ISO-8601, opcional): Fecha y hora programada.
    - `calendar_id` (*integer*, opcional, C-28): ocurrencia del calendario preventivo que ejecuta la OT. Debe ser de la empresa (si no, 404) y de un plan del mismo equipo (si no, 400). Si la ocurrencia está `COMPLETED` o ya tiene otra OT no cancelada → 409. Al aprobar la OT se programa la siguiente.

**Ejemplo de Solicitud:**
```json
{
  "equipment_id": 1,
  "maintenance_type_id": 1,
  "technician_id": 2,
  "priority": "HIGH",
  "description": "Reparación urgente de fuga en sello mecánico",
  "scheduled_date": "2026-08-17T09:00:00"
}
```

- **Salida:** `201 Created` - Orden de trabajo creada.

```json
{
  "id": 10,
  "company_id": 1,
  "equipment_id": 1,
  "maintenance_type_id": 1,
  "technician_id": 2,
  "requester_id": 1,
  "priority": "HIGH",
  "status": "OPEN",
  "description": "Reparación urgente de fuga en sello mecánico",
  "notes": null,
  "created_at": "2026-08-16T19:20:00",
  "scheduled_date": "2026-08-17T09:00:00",
  "start_date": null,
  "completion_date": null
}
```

---

### `GET /api/v1/work-orders`
- **Descripción:** Lista las órdenes de trabajo pertenecientes al tenant.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Lista de órdenes de trabajo.

```json
[
  {
    "id": 10,
    "company_id": 1,
    "equipment_id": 1,
    "maintenance_type_id": 1,
    "technician_id": 2,
    "requester_id": 1,
    "priority": "HIGH",
    "status": "OPEN",
    "description": "Reparación urgente de fuga en sello mecánico",
    "notes": null,
    "created_at": "2026-08-16T19:20:00",
    "scheduled_date": "2026-08-17T09:00:00",
    "start_date": null,
    "completion_date": null
  }
]
```

---

### `GET /api/v1/work-orders/{order_id}`
- **Descripción:** Obtiene los detalles de una orden de trabajo por su ID.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `order_id` (*integer*, requerido): ID de la orden de trabajo.
- **Salida:** `200 OK` - Datos de la orden de trabajo.

```json
{
  "id": 10,
  "company_id": 1,
  "equipment_id": 1,
  "maintenance_type_id": 1,
  "technician_id": 2,
  "requester_id": 1,
  "priority": "HIGH",
  "status": "OPEN",
  "description": "Reparación urgente de fuga en sello mecánico",
  "notes": null,
  "created_at": "2026-08-16T19:20:00",
  "scheduled_date": "2026-08-17T09:00:00",
  "start_date": null,
  "completion_date": null
}
```

---

### `PATCH /api/v1/work-orders/{order_id}`
- **Descripción:** Actualiza datos, reasigna técnico o cambia el estado de ciclo de vida de la orden (`OPEN`, `ASSIGNED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`). Alcance del técnico (C-33): el técnico asignado solo puede iniciar su OT (`ASSIGNED → IN_PROGRESS`) y escribir notas; reasignar, cancelar o cambiar prioridad o fechas es de `SUPERVISOR`, `WORKSHOP_MANAGER`, `ADMIN` o el propietario (403 si no).
- **Método HTTP:** `PATCH`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `order_id` (*integer*, requerido): ID de la orden.
  - **Body (JSON):**
    - `technician_id` (*integer*, opcional)
    - `priority` (*Priority*, opcional)
    - `status` (*WorkOrderStatus*, opcional)
    - `description` (*string*, opcional)
    - `notes` (*string*, opcional)
    - `scheduled_date` (*datetime*, formato ISO-8601, opcional)
    - `start_date` (*datetime*, formato ISO-8601, opcional)
    - `completion_date` (*datetime*, formato ISO-8601, opcional)

**Ejemplo de Solicitud:**
```json
{
  "status": "IN_PROGRESS",
  "start_date": "2026-08-17T09:15:00",
  "notes": "Se inicia desmontaje de acople y tapa delantera"
}
```

- **Salida:** `200 OK` - Orden de trabajo actualizada.

```json
{
  "id": 10,
  "company_id": 1,
  "equipment_id": 1,
  "maintenance_type_id": 1,
  "technician_id": 2,
  "requester_id": 1,
  "priority": "HIGH",
  "status": "IN_PROGRESS",
  "description": "Reparación urgente de fuga en sello mecánico",
  "notes": "Se inicia desmontaje de acople y tapa delantera",
  "created_at": "2026-08-16T19:20:00",
  "scheduled_date": "2026-08-17T09:00:00",
  "start_date": "2026-08-17T09:15:00",
  "completion_date": null
}
```

---

### `POST /api/v1/work-orders/{order_id}/activities`
- **Descripción:** Agrega una actividad o tarea del checklist a la orden de trabajo.
- **Método HTTP:** `POST`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `order_id` (*integer*, requerido): ID de la orden.
  - **Body (JSON):**
    - `description` (*string*, min: 1, requerido): Descripción de la actividad a realizar.

**Ejemplo de Solicitud:**
```json
{
  "description": "Desmontar y reemplazar o-rings y sello mecánico de carburo de silicio"
}
```

- **Salida:** `201 Created` - Actividad de checklist creada.

```json
{
  "id": 1,
  "order_id": 10,
  "description": "Desmontar y reemplazar o-rings y sello mecánico de carburo de silicio",
  "completed": false,
  "date": null
}
```

---

### `GET /api/v1/work-orders/{order_id}/activities`
- **Descripción:** Lista las actividades del checklist vinculadas a una orden de trabajo.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `order_id` (*integer*, requerido): ID de la orden.
- **Salida:** `200 OK` - Lista de actividades.

```json
[
  {
    "id": 1,
    "order_id": 10,
    "description": "Desmontar y reemplazar o-rings y sello mecánico de carburo de silicio",
    "completed": false,
    "date": null
  }
]
```

---

### `PATCH /api/v1/work-orders/{order_id}/activities/{activity_id}`
- **Descripción:** Actualiza la descripción de una actividad o la marca como completada.
- **Método HTTP:** `PATCH`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:**
    - `order_id` (*integer*, requerido): ID de la orden.
    - `activity_id` (*integer*, requerido): ID de la actividad.
  - **Body (JSON):**
    - `description` (*string*, opcional)
    - `completed` (*boolean*, opcional)

**Ejemplo de Solicitud:**
```json
{
  "completed": true
}
```

- **Salida:** `200 OK` - Actividad actualizada.

```json
{
  "id": 1,
  "order_id": 10,
  "description": "Desmontar y reemplazar o-rings y sello mecánico de carburo de silicio",
  "completed": true,
  "date": "2026-08-17T10:45:00"
}
```

---

### `POST /api/v1/work-orders/{order_id}/evidences`
- **Descripción:** Sube fotos de inicio (`BEFORE`) o de fin (`AFTER`) de la orden (C-15). Cada foto se guarda como WebP sin metadatos (EXIF, GPS, XMP); lado mayor de 1600 px (`IMAGE_MAX_SIDE`) y calidad 75 (`WEBP_QUALITY`).
- **Método HTTP:** `POST` (`multipart/form-data`)
- **Autenticación:** Requerida (`Bearer Token`), permiso `SIGNATURES:write`.
- **Reglas:**
  - Solo el técnico asignado (403 a cualquier otro) y con la orden `IN_PROGRESS` (409 en otro estado).
  - De 1 a 10 fotos por etapa contando las ya subidas (422 si se supera).
  - Todo o nada: una foto inválida (no es JPEG, PNG ni WebP por sus *magic bytes*, está corrupta o supera 40 MP) rechaza la subida completa (422) y no se guarda ninguna.
  - Cada original pesa como máximo `EVIDENCE_MAX_BYTES` (10 MB; 413 si se supera).
  - Ya no se aceptan rutas, URLs externas ni JSON (422).
- **Parámetros de Entrada:**
  - **Path:** `order_id` (*integer*, requerido): ID de la orden.
  - **Form:**
    - `stage` (`BEFORE` | `AFTER`, requerido).
    - `files` (archivo, repetible, requerido): las fotos tal como se tomaron.
    - `source` (`LIVE` | `FALLBACK`, opcional, C-36/C-40): `LIVE` si la app usó la cámara trasera en vivo; `FALLBACK` si usó el selector del sistema.
- **Auditoría:** subir y borrar evidencias se registra (C-35).
- **Salida:** `201 Created` - Las evidencias creadas, en orden. `EvidenceRead` incluye `source` y `exif_age_minutes` (minutos entre la fecha EXIF y la subida; `null` si no hay EXIF); el revisor ve un aviso si alguna foto es `FALLBACK` o tiene más de 24 h.

```json
[
  {
    "id": 1,
    "order_id": 10,
    "user_id": 2,
    "stage": "BEFORE",
    "description": null,
    "mime": "image/webp",
    "size_bytes": 184233,
    "width": 1600,
    "height": 1200,
    "uploaded_at": "2026-12-08T11:00:00Z",
    "source": "LIVE",
    "exif_age_minutes": 2,
    "url": "/evidences/1/file"
  }
]
```

---

### `GET /api/v1/work-orders/{order_id}/evidences`
- **Descripción:** Lista las evidencias de una orden (sin el contenido de las fotos).
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`), permiso `SIGNATURES:read`.
- **Parámetros de Entrada:**
  - **Path:** `order_id` (*integer*, requerido): ID de la orden.
- **Salida:** `200 OK` - Lista de evidencias con la forma de la respuesta anterior.

---

### `GET /api/v1/evidences/{evidence_id}/file`
- **Descripción:** Devuelve la foto de una evidencia de la empresa del usuario (C-15). La `url` de cada evidencia apunta aquí; el frontend la descarga con la sesión y la muestra como *blob URL*.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`), permiso `SIGNATURES:read`.
- **Salida:** `200 OK` con `image/webp` (las evidencias anteriores a C-15 guardadas como *data URI* conservan su formato), `Cache-Control: private` y `X-Content-Type-Options: nosniff`. Evidencia de otra empresa o inexistente: `404`.

---

### `DELETE /api/v1/work-orders/{order_id}/evidences/{evidence_id}`
- **Descripción:** Elimina una evidencia y su archivo, solo mientras la orden está `IN_PROGRESS` (409 después: las fotos de inicio y fin son el registro del trabajo).
- **Método HTTP:** `DELETE`
- **Autenticación:** Requerida (`Bearer Token`), permiso `SIGNATURES:delete`.
- **Parámetros de Entrada:**
  - **Path:**
    - `order_id` (*integer*, requerido): ID de la orden.
    - `evidence_id` (*integer*, requerido): ID de la evidencia.
- **Salida:** `204 No Content` - Sin cuerpo de respuesta.

---

### Revisión del cierre (C-27)

Estados: `OPEN → ASSIGNED → IN_PROGRESS → IN_REVIEW → COMPLETED`, y `CANCELLED` desde cualquier estado salvo `COMPLETED`. `PATCH /work-orders/{id}` solo hace `OPEN ↔ ASSIGNED`, `→ IN_PROGRESS`, `IN_PROGRESS → ASSIGNED` y `→ CANCELLED`; pedir `IN_REVIEW` o `COMPLETED` por `PATCH` responde 409 indicando el endpoint correcto. Una OT `COMPLETED` es de solo lectura (409 al editarla, al tocar sus actividades, firmas o evidencias). Las OT no se eliminan: se cancelan.

#### `POST /api/v1/work-orders/{order_id}/submit`
- **Quién:** quien está asignado, técnico de campo u operario (`WORK_ORDERS:write`); cualquier otro → 403.
- **Entrada (JSON):** `{"signature": "data:image/png;base64,..."}`: la firma de quien ejecutó, de que terminó el trabajo. Debe ser un PNG real y no vacío; falta o no es válida → 422 sin cambiar nada.
- **Regla:** `IN_PROGRESS → IN_REVIEW` con al menos una foto de inicio y una de fin; en otro estado o sin fotos → 409.
  - En la misma transacción guarda la firma como `TECHNICIAN` y la audita. Si la petición se rechaza, no queda firma.
  - Tras un rechazo, cada nuevo envío lleva una firma nueva.
  - Notifica a los `SUPERVISOR` y `WORKSHOP_MANAGER` activos de la empresa.
- **Salida:** `200 OK` con la OT.

#### `POST /api/v1/work-orders/{order_id}/approve`
- **Quién:** un `SUPERVISOR` o `WORKSHOP_MANAGER` activo (`SIGNATURES:approve`) distinto del técnico asignado; cualquier otro (incluidos el propietario y ADMIN) → 403.
- **Entrada (`multipart/form-data`):** `signature` (PNG del pad, máx. 512 KB), `selfie` (foto tomada en el momento, JPEG/PNG/WebP) y `notes` opcional (≤ 1000). Falta alguna o no es válida → 422 sin cambiar nada.
- **Regla:** la OT debe estar `IN_REVIEW` (bloqueada durante la operación; otra aprobación simultánea → 409). En una transacción: firma `SUPERVISOR` con IP y user-agent, selfie WebP sin metadatos en `EVIDENCE_DIR/<company_id>/selfies/`, `COMPLETED` con `completion_date` y `closed_by`, fila en el historial de revisiones, auditoría y notificación al técnico.
- **Recurrencia preventiva (C-28):** si la OT tiene `calendar_id`, en la misma transacción la ocurrencia pasa a `COMPLETED`. Si el plan está activo, se programa la siguiente en la fecha de cierre (UTC) + `frequency_days`, o se reutiliza la que ya exista ese día. Un plan inactivo o una OT correctiva no programan nada.
- **Salida:** `200 OK` con la OT (`status`, `closed_by`, `exceptional_close`, `calendar_id`) y `next_maintenance`: la siguiente ocurrencia (`id`, `plan_id`, `scheduled_date`, `status`) o `null`.

#### `POST /api/v1/work-orders/{order_id}/reject`
- **Quién:** como en `approve`.
- **Entrada (JSON):** `{"reason": "..."}` de 10 a 500 caracteres (422 si no).
- **Regla:** `IN_REVIEW → IN_PROGRESS`; guarda el motivo en el historial, audita y notifica al técnico con el motivo. Quien ejecuta lo ve en `GET /work-orders/{id}/reviews` y vuelve a firmar al enviar de nuevo.

#### `POST /api/v1/work-orders/{order_id}/approve-exception`
- **Quién:** el propietario o un rol `ADMIN` activo; otro → 403.
- **Entrada (`multipart/form-data`):** `signature` (PNG) y `justification` (20 a 1000 caracteres). Sin selfie: para cuando no hay cámara.
- **Regla:** como `approve`, pero la firma se guarda con tipo `EXCEPTION` (C-32; antes `SUPERVISOR`), marca `exceptional_close = true` y registra la auditoría `EXCEPTIONAL_CLOSE` con la justificación. También programa la siguiente ocurrencia preventiva y responde con `next_maintenance`.

#### `GET /api/v1/work-orders/{order_id}/reviews`
- **Salida:** historial de decisiones (`decision` `APPROVED`/`REJECTED`, `reason`, `reviewer_id`, `created_at`), del más antiguo al más reciente.

#### `GET /api/v1/signatures/{signature_id}/selfie`
- **Quién:** propietario, `ADMIN`, `SUPERVISOR` o `WORKSHOP_MANAGER` de la misma empresa; otro rol → 403; otra empresa → 404.
- **Salida:** `image/webp` con `Cache-Control: private, no-store`. Las selfies se conservan indefinidamente. `SignatureRead` expone `has_selfie`, nunca la ruta.

---

### `POST /api/v1/work-orders/{order_id}/signatures`
- **Descripción:** Registra una firma de conformidad (C-30, C-31): `TECHNICIAN` o `CLIENT`. Solo el técnico asignado (otro → 403) y solo con la OT `IN_PROGRESS` (otro estado → 409). La firma del cliente se toma en el dispositivo del técnico: una sola por OT (la segunda → 409) y no es obligatoria para cerrar. La firma `SUPERVISOR` solo nace de `approve`, y `EXCEPTION` de `approve-exception` (enviarlas aquí → 422). Toda firma debe ser un PNG real y no vacío (422 si no). Se audita, sin la imagen.
- **Método HTTP:** `POST`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `order_id` (*integer*, requerido): ID de la orden.
  - **Body (JSON):**
    - `type` (requerido): `TECHNICIAN` o `CLIENT`.
    - `signature` (*string*, min: 1, requerido): PNG en Base64 (`data:image/png;base64,...`).
    - `signer_name`, `signer_document` (*string*): nombre y documento de quien firma; requeridos con `CLIENT`.

**Ejemplo de Solicitud:**
```json
{
  "type": "CLIENT",
  "signature": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...",
  "signer_name": "María Pérez",
  "signer_document": "1020304050"
}
```

- **Salida:** `201 Created` - Firma registrada.

```json
{
  "id": 1,
  "order_id": 10,
  "user_id": 2,
  "type": "CLIENT",
  "signature": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...",
  "signer_name": "María Pérez",
  "signer_document": "1020304050",
  "signed_at": "2026-08-17T11:30:00"
}
```

---

### `GET /api/v1/work-orders/{order_id}/signatures`
- **Descripción:** Lista las firmas digitales capturadas en una orden de trabajo.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `order_id` (*integer*, requerido): ID de la orden.
- **Salida:** `200 OK` - Lista de firmas digitales. `SignatureRead` incluye `signer_name` y `signer_document`; `user_id` es quien la registró (la interfaz muestra «Firmado por X (doc) — registrado por Y»).

```json
[
  {
    "id": 1,
    "order_id": 10,
    "user_id": 2,
    "type": "TECHNICIAN",
    "signature": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...",
    "signed_at": "2026-08-17T11:30:00"
  }
]
```

---

## 11. Incidencias (`/api/v1/incidents`)

### `POST /api/v1/incidents`
- **Descripción:** Reporta una falla, avería o novedad sobre un equipo.
- **Método HTTP:** `POST`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Body (JSON):**
    - `equipment_id` (*integer*, requerido): ID del equipo con falla.
    - `urgency` (*Urgency*, default: `MEDIUM`): `LOW`, `MEDIUM`, `HIGH`.
    - `description` (*string*, opcional): Descripción de la falla observada.
    - `photo` (*string*, opcional): URL o ruta de la fotografía del problema.

**Ejemplo de Solicitud:**
```json
{
  "equipment_id": 1,
  "urgency": "HIGH",
  "description": "Sobrecalentamiento excesivo del motor con disparo de protección térmica",
  "photo": "https://storage.empresa.com/incidents/inc-4-termica.jpg"
}
```

- **Salida:** `201 Created` - Incidencia reportada.

```json
{
  "id": 4,
  "company_id": 1,
  "equipment_id": 1,
  "reporter_id": 2,
  "urgency": "HIGH",
  "status": "OPEN",
  "description": "Sobrecalentamiento excesivo del motor con disparo de protección térmica",
  "photo": "https://storage.empresa.com/incidents/inc-4-termica.jpg",
  "reported_at": "2026-08-16T19:30:00"
}
```

---

### `GET /api/v1/incidents`
- **Descripción:** Lista todas las incidencias reportadas en el tenant.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Lista de incidencias.

```json
[
  {
    "id": 4,
    "company_id": 1,
    "equipment_id": 1,
    "reporter_id": 2,
    "urgency": "HIGH",
    "status": "OPEN",
    "description": "Sobrecalentamiento excesivo del motor con disparo de protección térmica",
    "photo": "https://storage.empresa.com/incidents/inc-4-termica.jpg",
    "reported_at": "2026-08-16T19:30:00"
  }
]
```

---

### `GET /api/v1/incidents/{incident_id}`
- **Descripción:** Obtiene el detalle de una incidencia por su ID.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `incident_id` (*integer*, requerido): ID de la incidencia.
- **Salida:** `200 OK` - Datos de la incidencia.

```json
{
  "id": 4,
  "company_id": 1,
  "equipment_id": 1,
  "reporter_id": 2,
  "urgency": "HIGH",
  "status": "OPEN",
  "description": "Sobrecalentamiento excesivo del motor con disparo de protección térmica",
  "photo": "https://storage.empresa.com/incidents/inc-4-termica.jpg",
  "reported_at": "2026-08-16T19:30:00"
}
```

---

### `PATCH /api/v1/incidents/{incident_id}`
- **Descripción:** Actualiza la urgencia, descripción, foto o estado (`OPEN`, `IN_PROGRESS`, `CLOSED`) de una incidencia.
- **Método HTTP:** `PATCH`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Path:** `incident_id` (*integer*, requerido): ID de la incidencia.
  - **Body (JSON):**
    - `urgency` (*Urgency*, opcional)
    - `status` (*IncidentStatus*, opcional)
    - `description` (*string*, opcional)
    - `photo` (*string*, opcional)

**Ejemplo de Solicitud:**
```json
{
  "status": "IN_PROGRESS",
  "description": "Sobrecalentamiento excesivo - Cuadrilla revisa devanados y ventilación"
}
```

- **Salida:** `200 OK` - Incidencia actualizada.

```json
{
  "id": 4,
  "company_id": 1,
  "equipment_id": 1,
  "reporter_id": 2,
  "urgency": "HIGH",
  "status": "IN_PROGRESS",
  "description": "Sobrecalentamiento excesivo - Cuadrilla revisa devanados y ventilación",
  "photo": "https://storage.empresa.com/incidents/inc-4-termica.jpg",
  "reported_at": "2026-08-16T19:30:00"
}
```

### `POST /api/v1/incidents/{incident_id}/convert`
- **Descripción (C-29):** crea la orden de trabajo de un incidente y cierra el incidente en **una sola transacción**, con la fila del incidente bloqueada (`with_for_update`). Así nunca salen dos OT del mismo incidente.
- **Permisos:** `WORK_ORDERS:write` **y** `INCIDENTS:write` (un `OPERATOR` o un `EXTERNAL_CLIENT` → 403).
- **Body (JSON, opcional):** `technician_id` y `maintenance_type_id`, ambos opcionales. Cualquier otro campo → 422.
- **Regla:**
  - La OT toma el equipo del incidente y la prioridad de su urgencia, con la descripción `[Incidente #N] …`.
  - Queda `ASSIGNED` si hay técnico y `OPEN` si no. Las validaciones son las de `POST /work-orders`: por ejemplo, un técnico no asignable → 400, y en ese caso no se crea nada ni se cierra el incidente.
  - El incidente pasa a `CLOSED` con `work_order_id`.
- **Errores:**
  - `409` si el incidente ya tiene OT: `detail` nombra la OT (`#N`) y `Location` apunta a `/api/v1/work-orders/N`.
  - `409` si el incidente ya estaba cerrado sin OT.
  - `404` si es de otra empresa o no existe.
- **Salida:** `201 Created` con `{"incident": IncidentRead, "work_order": WorkOrderRead}`. `IncidentRead` incluye `work_order_id` (nulo hasta la conversión).

---

## 12. Reportes y Dashboard Ejecutivo (`/api/v1/reports`)

### `POST /api/v1/reports`
- **Descripción:** Genera un reporte analítico en formato PDF o Excel sobre las operaciones de mantenimiento. Generar un reporte se registra en la auditoría (C-35). El paquete de auditoría (`AUDIT_PACKAGE`) solo lo genera el propietario o un `ADMIN` activo; cualquier otro → 403 (C-34; antes generaba un archivo vacío).
- **Método HTTP:** `POST`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Body (JSON):**
    - `type` (*string*, min: 1, max: 50, requerido): Tipo o plantilla de reporte (ej. `WORK_ORDERS_SUMMARY`, `EQUIPMENT_STATUS`, `FAILURES_ANALYSIS`).
    - `start_date` (*date*, formato `YYYY-MM-DD`, opcional): Fecha inicial del periodo.
    - `end_date` (*date*, formato `YYYY-MM-DD`, opcional): Fecha final del periodo.

**Ejemplo de Solicitud:**
```json
{
  "type": "WORK_ORDERS_SUMMARY",
  "start_date": "2026-08-01",
  "end_date": "2026-08-31"
}
```

- **Salida:** `201 Created` - Metadatos del reporte generado.

```json
{
  "id": 1,
  "company_id": 1,
  "user_id": 1,
  "type": "WORK_ORDERS_SUMMARY",
  "start_date": "2026-08-01",
  "end_date": "2026-08-31",
  "file_path": "reports/report_WORK_ORDERS_SUMMARY_1_20260816193000.pdf",
  "generated_at": "2026-08-16T19:30:00"
}
```

---

### `GET /api/v1/reports`
- **Descripción:** Lista el historial de reportes generados para el tenant.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Lista de reportes generados.

```json
[
  {
    "id": 1,
    "company_id": 1,
    "user_id": 1,
    "type": "WORK_ORDERS_SUMMARY",
    "start_date": "2026-08-01",
    "end_date": "2026-08-31",
    "file_path": "reports/report_WORK_ORDERS_SUMMARY_1_20260816193000.pdf",
    "generated_at": "2026-08-16T19:30:00"
  }
]
```

---

### `GET /api/v1/reports/dashboard`
- **Descripción:** Devuelve métricas e indicadores clave de rendimiento (KPIs) para el panel principal de control gerencial.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Métricas resumidas de operación.

```json
{
  "total_equipment": 45,
  "active_equipment": 42,
  "open_work_orders": 5,
  "in_progress_work_orders": 2,
  "completed_work_orders": 38,
  "open_incidents": 1,
  "overdue_maintenances": 0
}
```

---

## 13. Bitácora de Auditoría (`/api/v1/audit`)

### `GET /api/v1/audit`
- **Descripción:** Consulta los registros inmutables de auditoría de acciones críticas realizadas en el sistema (solo lectura).
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:**
  - **Query:**
    - `limit` (*integer*, opcional, default: `100`): Cantidad máxima de registros a retornar.
- **Salida:** `200 OK` - Lista de eventos de auditoría.

```json
[
  {
    "id": 105,
    "user_id": 1,
    "table_name": "usuarios",
    "record_id": 2,
    "action": "INSERT",
    "ip": "192.168.1.100",
    "created_at": "2026-08-16T19:00:00"
  },
  {
    "id": 106,
    "user_id": 2,
    "table_name": "ordenes_trabajo",
    "record_id": 10,
    "action": "UPDATE",
    "ip": "192.168.1.102",
    "created_at": "2026-08-16T19:25:00"
  }
]
```

---

## 14. Alertas y Notificaciones (`/api/v1/alerts`)

### `GET /api/v1/alerts`
- **Descripción:** Obtiene las notificaciones activas generadas por el sistema sobre mantenimientos preventivos próximos a vencer y mantenimientos vencidos.
- **Método HTTP:** `GET`
- **Autenticación:** Requerida (`Bearer Token`).
- **Parámetros de Entrada:** Ninguno.
- **Salida:** `200 OK` - Lista de alertas generadas.

```json
[
  {
    "id": 1,
    "title": "Mantenimiento Preventivo Próximo",
    "message": "El mantenimiento para el equipo Bomba Centrífuga Principal está programado para el 2026-09-01",
    "type": "UPCOMING",
    "scheduled_date": "2026-09-01",
    "equipment_code": "BMB-001",
    "equipment_name": "Bomba Centrífuga Principal"
  }
]
```

---

## 15. Búsqueda Global (`/api/v1/search`)

### `GET /api/v1/search`
- **Descripción:** Busca en equipos (código, nombre, ubicación, marca), órdenes de trabajo (descripción, notas), incidencias (descripción) y personas (nombre, apellido, correo) de la empresa del usuario (C-16). Solo consulta los módulos que el usuario puede leer (`EQUIPMENT`, `WORK_ORDERS`, `INCIDENTS`, `USERS`); el propietario los ve todos.
- **Autenticación:** Requerida (`Bearer Token`); sin token, `401`.
- **Query:** `q` (*string*, 1–100 caracteres, requerido). Se recorta; vacío o solo espacios → `422`. La coincidencia es por subcadena sin distinguir mayúsculas; `%` y `_` se buscan literalmente. `12` o `#12` también encuentran la OT y la incidencia número 12.
- **Salida:** `200 OK` con `equipments`, `work_orders`, `incidents` y `users`, hasta 10 por grupo, cada uno con `id`, `title`, `type`, `url` y los campos bilingües de C-46 `status`, `priority`, `urgency` y `location` (según el tipo; la interfaz los traduce al idioma activo). `subtitle` queda obsoleto (deprecated) y se conserva por compatibilidad:
  - equipo → `/equipment/{id}/history`
  - OT → `/work-orders?id={id}` (la pantalla abre esa OT)
  - incidencia → `/incidents?id={id}`
  - persona → `/personnel?id={id}`

