# Informe de pruebas por perfiles — SmartMaintenance Lite

| Campo | Valor |
|---|---|
| Fecha | 9 de diciembre de 2026 |
| Versión probada | `main` @ `30523e7` |
| Datos | Empresa demo *Metalmecánica Demo S.A.S.* sembrada con `python -m app.jobs.demo` |
| Entorno | API local aislada (uvicorn en `127.0.0.1:8121`, SQLite temporal). No se tocaron los contenedores ni la base PostgreSQL en uso |
| Método | 182 verificaciones automáticas contra la API real (`backend/scripts/qa_perfiles.py`), revisión del código del frontend y contraste punto por punto con [`docs/manual-usuario.md`](../manual-usuario.md) (sección 6) |
| Resultado | **174 de 182 como se esperaba; 8 diferencias**, que se convierten en 7 hallazgos (más 4 de la revisión de código y 5 discrepancias del manual) |

## 1. Resumen ejecutivo

El flujo central de la OT funciona y está bien protegido en el servidor. Ese flujo cubre las fotos de inicio y fin, la solicitud de cierre, el rechazo y la aprobación con firma y selfie.

- **Fotos y evidencias: correcto.** Solo el técnico asignado a la OT puede subir fotos, y solo con la OT en `IN_PROGRESS`. El sistema rechazó con 403 a todos los demás perfiles: supervisor, jefe de taller, propietario, operario, cliente y un segundo técnico de otra OT. Las fotos se guardan como WebP sin EXIF; la ubicación GPS de prueba se eliminó. Una OT no se puede enviar a revisión sin fotos de inicio y de fin.
- **Firma de aprobación: correcto.** Solo un supervisor o jefe de taller distinto del técnico puede aprobar. Aprobar exige una firma PNG real, una selfie y la aceptación del aviso de privacidad. Todo queda en la auditoría, y la OT cerrada es de solo lectura.
- **Firmas fuera del cierre: hay problemas.**
  - La firma de tipo **CLIENTE** la puede registrar cualquier usuario interno a su propio nombre; en la prueba, el técnico "firmó como cliente".
  - El usuario con rol de cliente externo, en cambio, **no puede firmar**.
  - El endpoint de firmas acepta cualquier texto como firma.

  La firma del cliente no sirve hoy como prueba de conformidad.
- **Permisos del técnico: demasiado amplios.** Un técnico puede reasignarse una OT de otro técnico y puede cancelar OT.
- **Preventivos: se pueden dar por cumplidos sin trabajo.** El supervisor marcó una ocurrencia `COMPLETED` a mano, sin OT, fotos ni firma. Cuenta para "Cumplimiento preventivo" y no programa la siguiente.
- **Contraste con el manual (sección 6):** de 52 afirmaciones del manual, **44 se cumplen**; 2 se cumplen en el servidor, aunque su parte visual queda pendiente de prueba en navegador, y 1 solo se puede verificar en la interfaz (las dos cosas, en C-37). En **4 la aplicación no cumple** el manual del todo (búsqueda en un solo idioma, ocurrencias, técnico que reasigna o cancela, indicadores inflables: H-04, H-09, H-10 y H-11). 1 afirmación (fotos desde la galería) cambiará si se adopta D-4. Además, al manual le faltan o tiene desactualizadas 5 cosas (M-01 a M-05); entre ellas, no menciona la firma del técnico ni la del cliente.

## 2. Perfiles probados

| Perfil | Cuenta demo | Qué puede hacer (matriz por defecto) |
|---|---|---|
| Propietario (`OWNER`) | propietario@demo.example.com | Todo; auditoría; cierre por excepción; editar empresa |
| Jefe de taller (`WORKSHOP_MANAGER`) | jefe.taller@demo.example.com | Aprobar OT, firmas, mantenimiento e incidentes; generar reportes |
| Supervisor (`SUPERVISOR`) | supervisor@demo.example.com | Aprobar OT, firmas e incidentes; leer reportes |
| Técnico de campo (`FIELD_TECHNICIAN`) | tecnico@demo.example.com | Escribir OT, firmas (evidencias) e incidentes; leer reportes |
| Operario (`OPERATOR`) | operario@demo.example.com | Reportar incidentes; leer OT, equipos y evidencias |
| Cliente externo (`EXTERNAL_CLIENT`) | cliente@demo.example.com | Solo lectura (OT, equipos, incidentes, reportes, evidencias) |
| Segundo técnico (creado en la prueba) | tecnico2.qa@demo.example.com | Igual que el técnico, sin OT asignadas |
| Otra empresa (registrada en la prueba) | intruso…@qa.example.com | Propietario de un tenant distinto |

## 3. ¿Quién toma las fotos y quién firma?

### 3.1 Evidencias fotográficas

| Perfil | Subir foto a la OT en curso | Ver las fotos | Borrar foto |
|---|---|---|---|
| **Técnico asignado** | ✅ 201 (inicio y fin) | ✅ | ❌ (requiere `SIGNATURES:delete`) |
| Otro técnico | ❌ 403 | ✅ | ❌ |
| Supervisor / Jefe de taller | ❌ 403 | ✅ | ❌ |
| Propietario | ❌ 403 | ✅ | Solo con la OT en curso; con la OT cerrada, 409 |
| Operario / Cliente | ❌ 403 | ✅ | ❌ |
| Otra empresa | ❌ 404 | ❌ 404 | ❌ |

Comprobado también:

- Las fotos se rechazan con la OT en `ASSIGNED`, `IN_REVIEW` o `COMPLETED` (409).
- Se rechazan un archivo que no es imagen, más de 10 fotos por etapa y una etapa inválida (422).
- Las cuatro fotos de la OT #1 quedaron con `user_id = 4` (el técnico Mateo), en `image/webp`, sin EXIF.

**Conclusión:** el servidor ya hace cumplir la regla. En la pantalla de OT (`WorkOrdersPage.tsx:1024`), la cámara solo aparece para el técnico asignado.

### 3.2 Firmas

| Firma | Quién la registra hoy | ¿Correcto? |
|---|---|---|
| **Aprobación del cierre** (`/approve`): firma PNG + selfie + consentimiento | Supervisor o jefe de taller distinto del técnico | ✅ Valida PNG, selfie y consentimiento, y lo audita |
| **Cierre por excepción** (`/approve-exception`): firma + justificación ≥ 20 caracteres | Propietario o ADMIN | ✅ Queda `exceptional_close=true` y se audita |
| **Firma del técnico** (`POST /signatures`, `TECHNICIAN`) | Solo el técnico asignado (otros → 403) | ✅ Autoría correcta · ⚠️ contenido sin validar |
| **Firma del cliente** (`POST /signatures`, `CLIENT`) | Cualquier usuario interno con `SIGNATURES:write`, a su nombre | ❌ Ver H-01 |

Las selfies las ven el supervisor, el jefe de taller y el propietario (200). Al técnico, al operario y al cliente se les niega (403), y a otra empresa también (404).

## 4. Hallazgos

| ID | Severidad | Hallazgo | Evidencia | Recomendación |
|---|---|---|---|---|
| H-01 | **Alta** | La firma de tipo **CLIENTE** la registra cualquier usuario interno a su nombre. En la API, el técnico guardó una firma `CLIENT` con su `user_id` (T062 → 201). En la interfaz, cualquiera con permiso de firmas que no sea el técnico asignado ve el panel "Firma del cliente" (`WorkOrdersPage.tsx:388`): supervisor, jefe o propietario firmarían "como cliente". | T062; firma #3 de la OT #2 con `type=CLIENT, user_id=4` | Decidir quién firma la conformidad (ver H-02). Si es el cliente en sitio sobre el dispositivo del técnico, guardar su nombre y documento con la firma, y exigir que la registre el técnico asignado. Si es el usuario cliente, permitir `CLIENT` solo a ese rol. |
| H-02 | Media | El **cliente externo no puede firmar** la conformidad: solo tiene `SIGNATURES_READ` (T061 → 403). | T061 | Va ligado a H-01. Si el cliente debe firmar desde su cuenta, darle un permiso acotado para `type=CLIENT`, no `SIGNATURES:write` completo, que le permitiría subir evidencias. |
| H-03 | Media | `POST /work-orders/{id}/signatures` **no valida el contenido** de la firma: acepta `"hola"` (T063 → 201). El cierre (`/approve`) sí exige un PNG real. | T063; firma #4 = `'hola'` | Validar un data-URL PNG con un tamaño máximo, igual que en `/approve`. |
| H-04 | Media | Un **técnico puede reasignarse una OT de otro técnico** (T077 → 200) y **cancelar OT** (T078 → 200). `WORK_ORDERS_WRITE` no distingue entre la OT propia y la ajena. | T077, T078 | Para `FIELD_TECHNICIAN`, permitir el `PATCH` solo en sus OT y solo `ASSIGNED → IN_PROGRESS`. Reservar `technician_id`, `priority` y `CANCELLED` a supervisor y jefe. |
| H-05 | Baja | El jefe de taller "genera" un `AUDIT_PACKAGE` (T107 → 201), aunque la regla lo reserva a propietario y ADMIN. **No hay fuga de datos:** el PDF sale sin filas de auditoría y el jefe no lo ve en su listado ni lo descarga (404). Pero queda un registro de reporte que su autor no puede ver. | T107; reporte #3 | Responder 403 al pedir `AUDIT_PACKAGE` sin `can_view_audit`, como hace `GET /audit`. |
| H-06 | Baja | No hay registro de auditoría para la subida o el borrado de evidencias, las firmas fuera del cierre ni la generación de reportes. Solo se audita su descarga. | Auditoría tras la prueba: solo `LOGIN`, `STATUS_CHANGE`, `EXCEPTIONAL_CLOSE`, `INSERT` y `UPDATE` de usuarios y empresa, y `DOWNLOAD` | Auditar al menos el borrado de evidencias y las firmas, que son prueba del trabajo. |
| H-07 | Baja | En el cierre por excepción, la firma del propietario se guarda con `type=SUPERVISOR` (firma #5, `user_id=1`). | Firmas de la OT #2 | Usar un tipo propio (p. ej. `EXCEPTION`) o documentarlo, para que el PDF no muestre "Supervisor" a quien es el propietario. |
| H-09 | **Media** | Una ocurrencia preventiva se marca **`COMPLETED` a mano** con `PATCH /maintenance/calendar/{id}`, sin OT, fotos ni firma (T161 → 200). No programa la siguiente ocurrencia y cuenta para "Cumplimiento preventivo" (manual §9). Esto contradice el manual §4.2 y §4.5: el preventivo se ejecuta con una OT y la siguiente ocurrencia se programa al aprobarla. | T161 | Que `COMPLETED` solo lo ponga la aprobación de la OT ligada (C-28); por `PATCH` solo `PENDING`/`OVERDUE`, o un estado nuevo `SKIPPED` con motivo y auditado. |
| H-10 | Baja | El manual (§5) dice que el supervisor "crea y edita ocurrencias", pero una ocurrencia **no se puede reprogramar**: `MaintenanceCalendarUpdate` solo admite `status` (T160 → 422). La interfaz tampoco ofrece cambiar la fecha. | T160 | Permitir `scheduled_date` en ocurrencias `PENDING`/`OVERDUE` (respetando el par único `plan_id` + fecha), o corregir el manual. |
| H-11 | Baja | La **búsqueda global** muestra subtítulos generados por el servidor en español y con códigos en inglés: "Prioridad: HIGH \| Estado: ASSIGNED" (`services/search.py:43-63`), y `GlobalSearchModal.tsx:216` los pinta tal cual. En inglés sale en español; en español salen los códigos sin traducir. Incumple la regla de i18n total. | T123 | Devolver campos estructurados (`priority`, `status`, `location`) y componer el texto en el frontend con i18n. Ajuste de contrato (C-11). |
| H-08 | Baja | Los **tableros por rol** (`TechnicianDashboard`, `SupervisorDashboard`, `WorkshopLeadDashboard`, `MachineOperatorDashboard`, `ExecutiveAuditDashboard`) no están conectados al router: solo los usan las pruebas. Todos los perfiles ven `DashboardPage`. Además, `TechnicianDashboard` no filtra por técnico (`const myOrders = workOrders; // In real usage filtered by currentUserId`): si se conecta así, mostraría y dejaría abrir OT ajenas. | `TechnicianDashboard.tsx:69`; sin imports fuera de `test/` | Conectarlos por rol en `/dashboard` y filtrar por `technician_id === currentUserId` antes de hacerlo, o retirarlos. |

## 5. Resultados por flujo

| Flujo | Verificaciones | OK | Qué cubre |
|---|---|---|---|
| Acceso | 3 | 3 | Cuentas demo públicas, 401 sin token, contraseña errónea |
| Usuarios | 2 | 2 | Alta de técnico por el propietario; el jefe no crea usuarios |
| Evidencias | 16 | 16 | Quién sube, formato WebP sin EXIF, límites, etapa, cierre sin fotos |
| Revisión OT | 21 | 21 | Solicitud de cierre, rechazo con motivo, reenvío, aprobación con firma, selfie y consentimiento, doble aprobación |
| Firmas | 17 | 14 | Selfie por rol, firmas técnico y cliente, historial de revisiones (H-01, H-02, H-03) |
| OT cerrada | 3 | 3 | `PATCH`, firma y borrado de evidencia sobre una OT `COMPLETED` → 409 |
| Ciclo OT | 2 | 2 | Inicio por el técnico y `start_date` automática |
| Cierre excepción | 5 | 5 | Solo propietario o ADMIN, justificación mínima, `exceptional_close` |
| Asignación | 11 | 9 | No se asigna a propietario, operario ni cliente; `OPEN → ASSIGNED`; operario y cliente no editan (H-04) |
| Preventivo | 4 | 4 | Al aprobar la OT de la ocurrencia vencida: ocurrencia `COMPLETED` y siguiente programada a +30 días |
| Incidentes | 9 | 9 | Reporte por operario y técnico, cliente sin escritura, conversión a OT una sola vez (409) |
| Reportes | 14 | 13 | Dashboard por rol, PDF por jefe, descarga por cliente, operario sin acceso (H-05) |
| Auditoría | 5 | 5 | Solo el propietario la ve; registra aprobaciones con consentimiento y cierres por excepción |
| Empresa | 3 | 3 | Solo el propietario edita la empresa; usuario con historial → 409 |
| Multi-tenant | 6 | 6 | Otra empresa recibe 404 en OT, evidencias, selfies y subidas; su listado no incluye OT ajenas |
| Manual §1 Primeros pasos | 11 | 11 | Renovación de sesión (con reuso de gracia de 60 s), recuperación de contraseña sin revelar si el correo existe, búsqueda `#id`, notificaciones, preferencias |
| Manual §2 Propietario | 3 | 3 | Edita roles; desactiva usuarios; el desactivado no inicia sesión |
| Manual §3 Administrador | 8 | 8 | Auditoría, ver roles sin editarlos, sin editar la empresa, crear personal, selfies, cierre excepcional |
| Manual §4 Jefe de taller | 11 | 11 | Categorías, equipos, historial, asignar a supervisor o jefe, reprogramar OT, reportes XLSX y CSV, PDF del historial |
| Manual §5 Supervisor | 8 | 6 | Planes, ocurrencias, OT, incidentes, panel (H-09, H-10) |
| Manual §6 Técnico | 9 | 9 | En ejecución, checklist, varias fotos a la vez (JPEG y PNG), "Indicar que terminé", consultas, motivo del rechazo |
| Manual §7 Operario | 6 | 6 | Sin Personal, Auditoría ni Reportes; lectura de calendario, equipos y OT |
| Manual §8 Cliente | 5 | 5 | Historial, calendario, evidencias y firmas; sin auditoría |

El detalle de las 182 verificaciones está en el anexo A.

## 6. Conformidad con el manual de usuario

Contraste de cada afirmación verificable de [`docs/manual-usuario.md`](../manual-usuario.md) (versión del 09/12/2026) con la aplicación. ✅ = se cumple · ❌ = la aplicación no cumple el manual · 📝 = el manual no describe bien la aplicación · 🔎 = solo verificable en la interfaz (pendiente de C-37).

### 6.1 Afirmaciones del manual

| § | Afirmación del manual | Resultado | Evidencia |
|---|---|---|---|
| 1 | Quien registra la empresa queda como Propietario | ✅ | T177 (empresa nueva) y cuenta demo `is_owner=true` |
| 1 | La sesión se renueva sola | ✅ | T116–T118: refresh 200; un reuso de gracia (60 s, para dos pestañas) y luego 401 |
| 1 | Recuperación: enlace por correo, 30 min, un solo uso, cierra todas las sesiones, no confirma si el correo existe | ✅ | T119–T121 (misma respuesta 202 con cuerpos idénticos; token inválido 400) y `tests/test_password_reset.py`: 17 pruebas en verde (expiración, un uso, fin de sesiones, sin enumeración) |
| 1 | Buscar con Ctrl + K; `#12` busca la OT 12 | ✅ / ❌ | T122–T123 la búsqueda encuentra la OT; atajo en `AppLayout.tsx:63`. Pero el subtítulo no respeta el idioma (H-11) |
| 1 | Notificaciones en la campana | ✅ | T124 |
| 1 | Mi perfil: idioma y correo diario de alertas | ✅ | T125 |
| 1 | El menú solo muestra lo permitido; los permisos los decide el servidor | ✅ | Todas las pruebas 403 de la matriz |
| 1 | Flujo `Abierta → Asignada → En ejecución → En revisión → Completada` (o Cancelada) | ✅ | T055, T073–T074, T025, T040 |
| 1 | Solo el técnico asignado pasa a En revisión, y solo con fotos de inicio y fin | ✅ | T020, T022–T023, T025 |
| 1 | Solo un supervisor o jefe distinto del técnico aprueba o rechaza | ✅ | T028–T030, T032, T040; el ADMIN también recibe 403 (T145) |
| 1 | Una OT completada es de solo lectura; las OT no se borran, se cancelan | ✅ | T051–T053, T080 (`DELETE` → 405) |
| 2 | Solo el propietario edita el perfil de la empresa | ✅ | T113, T114; el ADMIN recibe 403 (T133) |
| 2 | El propietario gestiona Roles y Permisos | ✅ | T126 |
| 2 | Un usuario con historial no se borra: se desactiva | ✅ | T115 (409), T127–T128 (desactivado y sin acceso) |
| 2 | Auditoría con inicios de sesión, permisos, descargas y cambios de estado; Exportar Bitácora | ✅ | T108–T109 (acciones `LOGIN`, `PERMISSION_CHANGE`, `DOWNLOAD`, `STATUS_CHANGE`), T106 (`AUDIT_PACKAGE`) |
| 2 | Cierre excepcional con justificación, auditado | ✅ | T066–T069 y la auditoría `EXCEPTIONAL_CLOSE` |
| 2 | El propietario ve las selfies | ✅ | T046 |
| 3 | El ADMIN gestiona personal y ve la auditoría | ✅ | T130, T134 |
| 3 | El ADMIN ve los roles pero no los edita, y no edita la empresa | ✅ | T131–T133 |
| 3 | El ADMIN hace el cierre excepcional y ve las selfies | ✅ | T135, T146 |
| 4 | Crear y editar equipos y categorías | ✅ | T147–T148 |
| 4 | Historial del equipo con filtros y exportación a PDF | ✅ | T149, T157 |
| 4 | Crear OT desde una ocurrencia; queda ligada | ✅ | T082 |
| 4 | Asignar solo a técnicos, supervisores o jefes; nunca al propietario ni a operarios | ✅ | T070–T073, T150–T151 |
| 4 | Reprogramar OT | ✅ | T152 |
| 4 | Crear OT desde un incidente cierra el incidente; no se repite | ✅ | T091–T093 |
| 4 | Aprobar: firma, selfie sin galería y casilla de privacidad, auditada | ✅ | T036–T041 y el detalle de auditoría "selfie consent accepted (privacy notice 2026-12-09)". "Sin galería": `SelfieCapture.tsx` usa `getUserMedia` o `capture="user"` 🔎 |
| 4 | Rechazar con motivo que el técnico ve | ✅ | T031–T033, T144 |
| 4 | Preventivo: al aprobar se programa la siguiente (cierre + frecuencia) | ✅ | T083–T084 |
| 4 | Reportes PDF, Excel o CSV y descarga | ✅ | T100, T104, T153–T156 |
| 5 | Supervisor: Panel con equipos, disponibilidad, atrasados y OT abiertas | ✅ / 🔎 | T164–T165: el endpoint devuelve `availability`, `overdue_maintenances`, `open_work_orders`… La pantalla es la general (H-08) |
| 5 | Supervisor: crear, asignar y aprobar OT e incidentes | ✅ | T162–T163 (crear), T073 (asignar), T040 (aprobar), T091 (convertir) |
| 5 | Supervisor: **crear y editar** planes y ocurrencias | ❌ | Crear ✅ (T158–T159). Editar la fecha ❌ (T160, H-10). Además, editar el estado permite marcarla cumplida sin OT ❌ (T161, H-09) |
| 5 | Supervisor: consultar y descargar reportes; no genera | ✅ | T101, T104 |
| 6 | Técnico: abre su OT y la pasa a En ejecución | ✅ | T055, T136 |
| 6 | Técnico: marca las actividades del checklist | ✅ | T137–T138 |
| 6 | Técnico: 1 a 10 fotos de inicio y de fin, varias a la vez; WebP sin metadatos | ✅ | T013–T018, T139 (JPEG y PNG juntos) |
| 6 | Técnico: fotos "con la cámara **o desde la galería**" | 📝 | Coincide con la aplicación (`capture="environment"`), pero choca con la recomendación D-4 del plan (solo captura en vivo). Ver M-01 |
| 6 | "Indicar que terminé" exige fotos de ambas etapas | ✅ | T020, T140 |
| 6 | Si la OT vuelve rechazada, el detalle muestra el motivo | ✅ / 🔎 | T144 (`GET /reviews`); la pantalla, en C-37 |
| 6 | El técnico reporta incidentes y consulta equipos, calendario y reportes | ✅ | T086, T141–T143 |
| 6 | (Implícito) El técnico "ejecuta las OT asignadas" | ❌ | Puede reasignarse OT ajenas y cancelar (T077–T078, H-04) |
| 6 | El técnico abre su OT "en el Panel" | 🔎 | El tablero del técnico no está conectado (H-08) |
| 7 | Operario: reporta incidentes (equipo, urgencia, descripción) | ✅ | T085 |
| 7 | Operario: lee equipos, calendario y OT | ✅ | T169–T171, T075 (no edita) |
| 7 | Operario: sin Reportes, Personal ni Auditoría | ✅ | T166–T168, T098, T103, T105 |
| 8 | Cliente: solo lectura de equipos, historial, calendario, OT con evidencias y firmas, incidentes y reportes | ✅ | T016, T050, T088, T104, T172–T176, T076, T087 |
| 8 | Cliente: no ve selfies ni auditoría | ✅ | T049, T174 |
| 9 | Indicadores: disponibilidad, MTBF, MTTR, cumplimiento preventivo; «—» sin datos | ✅ / ❌ | El panel devuelve `availability`, `mtbf_hours` y `mttr_hours` (T165). Las fórmulas están en `backend/docs/kpis.md` y su suite. El cumplimiento preventivo se puede inflar a mano (H-09) |
| 10 | La foto número 11 se rechaza | ✅ | T018 |
| 10 | «Aprobar y cerrar» exige firma, selfie y casilla | ✅ | T036–T038 (servidor); el botón deshabilitado 🔎 |
| 10 | Sin cámara: cierre excepcional del propietario o ADMIN | ✅ | T068, T146 |

### 6.2 Lo que el manual no dice o dice mal

| ID | Sección | Problema del manual | Corrección propuesta |
|---|---|---|---|
| M-01 | §6.3 | Dice "con la cámara o desde la galería". Si se adopta D-4 (solo captura en vivo), quedará falso. | Actualizarlo junto con C-40, según la decisión D-4. |
| M-02 | §6 y §4 | **No documenta las firmas del técnico ni del cliente**, que la interfaz sí ofrece (panel de firmas del detalle de la OT). Solo describe la firma del aprobador. | Añadir "Firmas en la OT" (quién firma, cuándo y qué datos del cliente), tras cerrar C-30. |
| M-03 | §5 | "Crear y editar planes y ocurrencias": de una ocurrencia solo se edita el estado (H-10). | Corregir el texto o implementar la reprogramación (C-45). |
| M-04 | Encabezado | "Describe la aplicación tal como está en la rama `fix/plan-correcciones`": esa rama ya se fusionó en `main`. Tampoco menciona el tema oscuro con texto blanco hueso (`30523e7`). | Actualizar la versión y la rama. |
| M-05 | §4.6, §5 y §8 | No aclara que exportar el historial de un equipo a PDF genera un reporte: requiere escribir en Reportes. El supervisor y el cliente "consultan el historial", pero no pueden exportarlo. | Indicarlo en §4.1 y en §10 (problemas frecuentes). |

## 7. Lo que este informe no cubre

- **La interfaz no se recorrió en un navegador.** La parte visual se revisó en el código; la conducta del frontend la cubren sus 438 pruebas (Vitest).
- **Se usó SQLite, no PostgreSQL.** La lógica de permisos es la misma. Los bloqueos de fila (`SELECT … FOR UPDATE`) y la concurrencia real solo se ejercitan en PostgreSQL; la CI lo prueba.
- **No se probaron** el envío real de correos de alerta ni de recuperación (la lógica de recuperación la cubren las 17 pruebas de `test_password_reset.py` con un buzón en memoria), la carga (ver `backend/docs/load-test.md`) ni la cámara real de un dispositivo. Las fotos fueron JPEG generados con EXIF y GPS de prueba.

## 8. Cómo repetir la prueba

Usa siempre una base desechable: el script crea OT, fotos, firmas, usuarios y una segunda empresa.

```powershell
# desde backend/, con una BD vacía y desechable
$env:DATABASE_URL="sqlite+aiosqlite:///C:/temp/qa.db"
$env:DEMO_PASSWORD="<contraseña-demo>"
$env:EVIDENCE_DIR="C:/temp/qa-evidence"; $env:EXPORTS_DIR="C:/temp/qa-exports"
uvicorn app.main:app --port 8121          # en otra terminal, con las mismas variables
python -m app.jobs.demo
python scripts/qa_perfiles.py --base http://127.0.0.1:8121 --password "<contraseña-demo>" --out ../docs/informe/resultados-qa.json
```

Los resultados en bruto de esta ejecución están en [`resultados-qa.json`](resultados-qa.json).

## Anexo A. Detalle de las verificaciones

| ID | Flujo | Perfil | Acción | Esperado | Obtenido | Resultado | Nota / detalle |
|---|---|---|---|---|---|---|---|
| T001 | Acceso | público | GET /auth/demo-accounts lista 6 cuentas | 200 | 200 | ✅ |  |
| T002 | Acceso | sin token | GET /work-orders sin token | 401 | 401 | ✅ | Not authenticated |
| T003 | Acceso | OPERATOR | login con contraseña errónea | 401 | 401 | ✅ | Invalid email or password |
| T004 | Usuarios | OWNER | crear un segundo técnico | 201 | 201 | ✅ |  |
| T005 | Usuarios | WORKSHOP_MANAGER | crear usuarios (solo USERS_READ) | 403 | 403 | ✅ | Permission denied: Requires USERS.write |
| T006 | Evidencias | - | OT #1 en IN_PROGRESS asignada al técnico | 200 | 200 | ✅ | status=IN_PROGRESS technician_id=4 |
| T007 | Evidencias | OPERATOR | subir foto de inicio (BEFORE) | 403 | 403 | ✅ | sin SIGNATURES:write; Permission denied: Requires SIGNATURES.write |
| T008 | Evidencias | EXTERNAL_CLIENT | subir foto de inicio (BEFORE) | 403 | 403 | ✅ | sin SIGNATURES:write; Permission denied: Requires SIGNATURES.write |
| T009 | Evidencias | SUPERVISOR | subir foto de inicio (BEFORE) | 403 | 403 | ✅ | tiene el permiso, pero no es el técnico asignado; Only the assigned technician can upload evidences |
| T010 | Evidencias | WORKSHOP_MANAGER | subir foto de inicio (BEFORE) | 403 | 403 | ✅ | tiene el permiso, pero no es el técnico asignado; Only the assigned technician can upload evidences |
| T011 | Evidencias | OWNER | subir foto de inicio (BEFORE) | 403 | 403 | ✅ | tiene el permiso, pero no es el técnico asignado; Only the assigned technician can upload evidences |
| T012 | Evidencias | TECH2 | subir foto de inicio (BEFORE) | 403 | 403 | ✅ | técnico, pero de otra OT; Only the assigned technician can upload evidences |
| T013 | Evidencias | FIELD_TECHNICIAN | subir 2 fotos de inicio (JPEG con EXIF/GPS) | 201 | 201 | ✅ |  |
| T014 | Evidencias | OPERATOR | ver el archivo de la evidencia (SIGNATURES:read) | 200 | 200 | ✅ |  |
| T015 | Evidencias | servidor | la foto se guarda como WebP sin EXIF | cumple | sí | ✅ | formato=WEBP, 1600x1200, exif=0 etiquetas |
| T016 | Evidencias | EXTERNAL_CLIENT | ver el archivo de la evidencia | 200 | 200 | ✅ |  |
| T017 | Evidencias | FIELD_TECHNICIAN | subir un archivo que no es imagen | 422 | 422 | ✅ | Photo 1: Only JPEG, PNG or WebP photos are accepted |
| T018 | Evidencias | FIELD_TECHNICIAN | subir 11 fotos de fin en un envío | 422 | 422 | ✅ | At most 10 photos per stage |
| T019 | Evidencias | FIELD_TECHNICIAN | subir con etapa inválida | 422 | 422 | ✅ | stage must be BEFORE or AFTER |
| T020 | Evidencias | FIELD_TECHNICIAN | solicitar cierre sin fotos de fin | 409/422 | 409 | ✅ | Upload at least one start photo and one end photo before requesting review |
| T021 | Evidencias | FIELD_TECHNICIAN | subir 1 foto de fin (AFTER) | 201 | 201 | ✅ |  |
| T022 | Revisión OT | SUPERVISOR | solicitar cierre (no es el técnico) | 403 | 403 | ✅ | Only the assigned technician can request review |
| T023 | Revisión OT | TECH2 | solicitar cierre de OT ajena | 403 | 403 | ✅ | Only the assigned technician can request review |
| T024 | Revisión OT | FIELD_TECHNICIAN | PATCH status=COMPLETED (atajo prohibido) | 409 | 409 | ✅ | Only a reviewer closes a work order, with POST /work-orders/1/approve |
| T025 | Revisión OT | FIELD_TECHNICIAN | solicitar cierre con fotos de inicio y fin | 200 | 200 | ✅ |  |
| T026 | Revisión OT | - | estado tras solicitar cierre = IN_REVIEW | 200 | 200 | ✅ | status=IN_REVIEW |
| T027 | Revisión OT | FIELD_TECHNICIAN | subir fotos con la OT en revisión | 409 | 409 | ✅ | Evidences can only be uploaded while the work order is in progress |
| T028 | Revisión OT | FIELD_TECHNICIAN | aprobar su propia OT | 403 | 403 | ✅ | Permission denied: Requires SIGNATURES.approve |
| T029 | Revisión OT | OWNER | aprobar con firma y selfie (no es SUPERVISOR/JEFE) | 403 | 403 | ✅ | Only a supervisor or workshop manager other than the technician reviews this work order |
| T030 | Revisión OT | OPERATOR | aprobar | 403 | 403 | ✅ | Permission denied: Requires SIGNATURES.approve |
| T031 | Revisión OT | SUPERVISOR | rechazar con motivo de < 10 caracteres | 422 | 422 | ✅ | [{'loc': ['body', 'reason'], 'msg': 'String should have at least 10 characters', 'type': 'string_too_short'}] |
| T032 | Revisión OT | SUPERVISOR | rechazar con motivo | 200 | 200 | ✅ |  |
| T033 | Revisión OT | - | tras rechazo la OT vuelve a IN_PROGRESS | 200 | 200 | ✅ | status=IN_PROGRESS |
| T034 | Revisión OT | FIELD_TECHNICIAN | subir otra foto de fin tras el rechazo | 201 | 201 | ✅ |  |
| T035 | Revisión OT | FIELD_TECHNICIAN | volver a solicitar cierre | 200 | 200 | ✅ |  |
| T036 | Revisión OT | SUPERVISOR | aprobar sin aceptar el aviso de selfie (consent) | 400/422 | 422 | ✅ | Accept the selfie processing notice (consent=true) to approve with a selfie |
| T037 | Revisión OT | SUPERVISOR | aprobar sin selfie | 400/422 | 422 | ✅ | selfie is required |
| T038 | Revisión OT | SUPERVISOR | aprobar sin firma | 400/422 | 422 | ✅ | signature is required |
| T039 | Revisión OT | SUPERVISOR | aprobar con una 'firma' que no es PNG | 400/422 | 422 | ✅ | The signature must be a PNG image |
| T040 | Revisión OT | SUPERVISOR | aprobar con firma en pantalla + selfie + consentimiento | 200 | 200 | ✅ |  |
| T041 | Revisión OT | - | OT COMPLETED, closed_by = supervisor | 200 | 200 | ✅ | status=COMPLETED closed_by=3 (supervisor id=3) |
| T042 | Revisión OT | WORKSHOP_MANAGER | aprobar otra vez (ya cerrada) | 409 | 409 | ✅ | The work order is not awaiting review |
| T043 | Firmas | OPERATOR | listar firmas de la OT cerrada | 200 | 200 | ✅ |  |
| T044 | Firmas | SUPERVISOR | ver la selfie del aprobador | 200 | 200 | ✅ |  |
| T045 | Firmas | WORKSHOP_MANAGER | ver la selfie del aprobador | 200 | 200 | ✅ |  |
| T046 | Firmas | OWNER | ver la selfie del aprobador | 200 | 200 | ✅ |  |
| T047 | Firmas | FIELD_TECHNICIAN | ver la selfie del aprobador | 403 | 403 | ✅ | Not allowed to view selfies |
| T048 | Firmas | OPERATOR | ver la selfie del aprobador | 403 | 403 | ✅ | Not allowed to view selfies |
| T049 | Firmas | EXTERNAL_CLIENT | ver la selfie del aprobador | 403 | 403 | ✅ | Not allowed to view selfies |
| T050 | Firmas | EXTERNAL_CLIENT | ver historial de revisiones | 200 | 200 | ✅ |  |
| T051 | OT cerrada | OWNER | PATCH a una OT COMPLETED | 409 | 409 | ✅ | A completed work order is read-only |
| T052 | OT cerrada | FIELD_TECHNICIAN | firmar una OT COMPLETED | 409 | 409 | ✅ | A completed work order is read-only |
| T053 | OT cerrada | OWNER | borrar una evidencia de una OT COMPLETED | 409 | 409 | ✅ | la evidencia es parte del registro de cierre; Evidences can only be deleted while the work order is in progress |
| T054 | Firmas | FIELD_TECHNICIAN | subir fotos con la OT aún ASSIGNED | 409 | 409 | ✅ | Evidences can only be uploaded while the work order is in progress |
| T055 | Ciclo OT | FIELD_TECHNICIAN | iniciar la OT #2 (ASSIGNED -> IN_PROGRESS) | 200 | 200 | ✅ |  |
| T056 | Ciclo OT | - | start_date se fija al iniciar | 200 | 200 | ✅ | start_date=2026-12-09T22:12:03.947465 |
| T057 | Firmas | FIELD_TECHNICIAN | firma de técnico en su OT | 201 | 201 | ✅ |  |
| T058 | Firmas | SUPERVISOR | firma de TÉCNICO en nombre de otro | 403 | 403 | ✅ | A technician signature belongs to the assigned technician |
| T059 | Firmas | TECH2 | firma de técnico en OT ajena | 403 | 403 | ✅ | A technician signature belongs to the assigned technician |
| T060 | Firmas | SUPERVISOR | firma tipo SUPERVISOR por el endpoint genérico | 422 | 422 | ✅ | [{'loc': ['body', 'type'], 'msg': "Input should be <SignatureType.TECHNICIAN: 'TECHNICIAN'> or <SignatureType.CLIENT: 'CLIENT'>", 'type': 'literal_error'}] |
| T061 | Firmas | EXTERNAL_CLIENT | firma de CLIENTE (recibido a satisfacción) | 201 | 403 | ❌ | el cliente externo es quien debería firmar la conformidad; Permission denied: Requires SIGNATURES.write |
| T062 | Firmas | FIELD_TECHNICIAN | el técnico registra una firma tipo CLIENTE | 403 | 201 | ❌ | la firma de cliente no debería poder registrarla el técnico a su nombre |
| T063 | Firmas | FIELD_TECHNICIAN | firma con contenido arbitrario (no es imagen) | 422 | 201 | ❌ |  |
| T064 | Firmas | OPERATOR | listar firmas | 200 | 200 | ✅ |  |
| T065 | Cierre excepción | FIELD_TECHNICIAN | solicitar cierre | 200 | 200 | ✅ |  |
| T066 | Cierre excepción | WORKSHOP_MANAGER | cierre por excepción (solo OWNER/ADMIN) | 403 | 403 | ✅ | Only the owner or an administrator closes a work order without a selfie |
| T067 | Cierre excepción | OWNER | cierre por excepción con justificación corta | 422 | 422 | ✅ | justification must have between 20 and 1000 characters |
| T068 | Cierre excepción | OWNER | cierre por excepción con firma y justificación | 200 | 200 | ✅ |  |
| T069 | Cierre excepción | - | OT COMPLETED con exceptional_close=true | 200 | 200 | ✅ | status=COMPLETED exceptional_close=True |
| T070 | Asignación | SUPERVISOR | asignar la OT a OWNER | 400/422 | 400 | ✅ | El propietario/owner no puede ser asignado como técnico de mantenimiento |
| T071 | Asignación | SUPERVISOR | asignar la OT a OPERATOR | 400/422 | 400 | ✅ | The selected user does not have a maintenance technician role |
| T072 | Asignación | SUPERVISOR | asignar la OT a EXTERNAL_CLIENT | 400/422 | 400 | ✅ | The selected user does not have a maintenance technician role |
| T073 | Asignación | SUPERVISOR | asignar la OT al técnico | 200 | 200 | ✅ |  |
| T074 | Asignación | - | OPEN pasa a ASSIGNED al asignar | 200 | 200 | ✅ | status=ASSIGNED |
| T075 | Asignación | OPERATOR | editar la OT | 403 | 403 | ✅ | Permission denied: Requires WORK_ORDERS.write |
| T076 | Asignación | EXTERNAL_CLIENT | editar la OT | 403 | 403 | ✅ | Permission denied: Requires WORK_ORDERS.write |
| T077 | Asignación | TECH2 | reasignarse una OT de otro técnico | 403 | 200 | ❌ | un técnico no debería tomar ni reasignar OT ajenas |
| T078 | Asignación | FIELD_TECHNICIAN | cancelar la OT | 403 | 200 | ❌ | cancelar debería ser decisión del supervisor/jefe |
| T079 | Asignación | OPERATOR | crear una OT | 403 | 403 | ✅ | Permission denied: Requires WORK_ORDERS.write |
| T080 | Asignación | OWNER | OT de solo-lectura: DELETE no existe | 404/405 | 405 | ✅ | Method Not Allowed |
| T081 | Preventivo | WORKSHOP_MANAGER | ver calendario | 200 | 200 | ✅ |  |
| T082 | Preventivo | WORKSHOP_MANAGER | crear OT para la ocurrencia vencida | 201 | 201 | ✅ |  |
| T083 | Preventivo | WORKSHOP_MANAGER | aprobar la OT preventiva | 200 | 200 | ✅ |  |
| T084 | Preventivo | servidor | la ocurrencia queda COMPLETED y se programa la siguiente (cierre + frecuencia) | cumple | sí | ✅ | ocurrencia=COMPLETED; siguiente 2027-01-08: sí |
| T085 | Incidentes | OPERATOR | reportar incidente | 201 | 201 | ✅ |  |
| T086 | Incidentes | FIELD_TECHNICIAN | reportar incidente | 201 | 201 | ✅ |  |
| T087 | Incidentes | EXTERNAL_CLIENT | reportar incidente | 403 | 403 | ✅ | Permission denied: Requires INCIDENTS.write |
| T088 | Incidentes | EXTERNAL_CLIENT | listar incidentes | 200 | 200 | ✅ |  |
| T089 | Incidentes | OPERATOR | convertir incidente en OT | 403 | 403 | ✅ | Permission denied: Requires WORK_ORDERS.write |
| T090 | Incidentes | SUPERVISOR | convertir con un operario como técnico | 400/422 | 400 | ✅ | The selected user does not have a maintenance technician role |
| T091 | Incidentes | SUPERVISOR | convertir incidente en OT asignada al técnico | 200/201 | 201 | ✅ |  |
| T092 | Incidentes | SUPERVISOR | convertir el mismo incidente otra vez | 409 | 409 | ✅ | The incident was already converted into work order #5 |
| T093 | Incidentes | - | incidente CLOSED y enlazado a la OT | 200 | 200 | ✅ | status=CLOSED work_order_id=5 |
| T094 | Reportes | OWNER | dashboard de KPIs | 200 | 200 | ✅ |  |
| T095 | Reportes | WORKSHOP_MANAGER | dashboard de KPIs | 200 | 200 | ✅ |  |
| T096 | Reportes | SUPERVISOR | dashboard de KPIs | 200 | 200 | ✅ |  |
| T097 | Reportes | FIELD_TECHNICIAN | dashboard de KPIs | 200 | 200 | ✅ |  |
| T098 | Reportes | OPERATOR | dashboard de KPIs | 200/403 | 403 | ✅ | Permission denied: Requires REPORTS.read |
| T099 | Reportes | EXTERNAL_CLIENT | dashboard de KPIs | 200 | 200 | ✅ |  |
| T100 | Reportes | WORKSHOP_MANAGER | generar PDF de mantenimiento | 201 | 201 | ✅ |  |
| T101 | Reportes | SUPERVISOR | generar PDF (solo REPORTS_READ) | 403 | 403 | ✅ | Permission denied: Requires REPORTS.write |
| T102 | Reportes | EXTERNAL_CLIENT | generar PDF (solo REPORTS_READ) | 403 | 403 | ✅ | Permission denied: Requires REPORTS.write |
| T103 | Reportes | OPERATOR | listar reportes (sin REPORTS) | 403 | 403 | ✅ | Permission denied: Requires REPORTS.read |
| T104 | Reportes | EXTERNAL_CLIENT | descargar el PDF | 200 | 200 | ✅ |  |
| T105 | Reportes | OPERATOR | descargar el PDF | 403 | 403 | ✅ | Permission denied: Requires REPORTS.read |
| T106 | Reportes | OWNER | PDF de paquete de auditoría | 201 | 201 | ✅ |  |
| T107 | Reportes | WORKSHOP_MANAGER | PDF de paquete de auditoría (no es OWNER/ADMIN) | 403 | 201 | ❌ |  |
| T108 | Auditoría | OWNER | ver auditoría | 200 | 200 | ✅ |  |
| T109 | Auditoría | - | la auditoría registra los cambios de estado y aprobaciones | 200 | 200 | ✅ | DOWNLOAD, EXCEPTIONAL_CLOSE, INSERT, LOGIN, PERMISSION_CHANGE, STATUS_CHANGE |
| T110 | Auditoría | WORKSHOP_MANAGER | ver auditoría | 403 | 403 | ✅ | Owner or administrator permission required |
| T111 | Auditoría | SUPERVISOR | ver auditoría | 403 | 403 | ✅ | Owner or administrator permission required |
| T112 | Auditoría | FIELD_TECHNICIAN | ver auditoría | 403 | 403 | ✅ | Owner or administrator permission required |
| T113 | Empresa | OWNER | editar perfil de empresa | 200 | 200 | ✅ |  |
| T114 | Empresa | WORKSHOP_MANAGER | editar perfil de empresa | 403 | 403 | ✅ | Only the company owner can update company profile |
| T115 | Empresa | OWNER | borrar un usuario con historial (técnico) | 409 | 409 | ✅ | User has activity history: deactivate the account instead of deleting it |
| T116 | Manual §1 | OPERATOR | la sesión se renueva (refresh token) | 200 | 200 | ✅ |  |
| T117 | Manual §1 | OPERATOR | refresh ya usado: 1 reuso de gracia (60 s, dos pestañas) | 200 | 200 | ✅ | diseño: REUSE_GRACE_SECONDS |
| T118 | Manual §1 | OPERATOR | refresh ya usado por tercera vez se rechaza | 401 | 401 | ✅ | Refresh token already used |
| T119 | Manual §1 | público | recuperar contraseña (correo registrado) | 202 | 202 | ✅ |  |
| T120 | Manual §1 | público | recuperar contraseña: misma respuesta si el correo no existe | 202 | 202 | ✅ | cuerpos idénticos |
| T121 | Manual §1 | público | token de recuperación inválido | 400/422 | 400 | ✅ | The recovery link is invalid or has expired |
| T122 | Manual §1 | SUPERVISOR | buscar '#5' encuentra la OT | 200 | 200 | ✅ |  |
| T123 | Manual §1 | - | resultado de la búsqueda | 200 | 200 | ✅ | {"equipments":[],"work_orders":[{"id":5,"title":"OT #5 - [Incidente #3] QA: fuga de aceite","subtitle":"Prioridad: HIGH \| Estado: ASSIGNED","type":"WORK_ORDER", |
| T124 | Manual §1 | FIELD_TECHNICIAN | campana de notificaciones | 200 | 200 | ✅ |  |
| T125 | Manual §1 | FIELD_TECHNICIAN | Mi perfil: idioma y correo de alertas | 200 | 200 | ✅ |  |
| T126 | Manual §2 | OWNER | editar un rol (Roles y Permisos) | 200 | 200 | ✅ |  |
| T127 | Manual §2 | OWNER | desactivar un usuario (TECH2) | 200 | 200 | ✅ |  |
| T128 | Manual §2 | TECH2 | un usuario desactivado no inicia sesión | 401/403 | 401 | ✅ | Invalid email or password |
| T129 | Manual §3 | OWNER | crear un usuario con rol ADMIN | 201 | 201 | ✅ |  |
| T130 | Manual §3 | ADMIN | ver la auditoría | 200 | 200 | ✅ |  |
| T131 | Manual §3 | ADMIN | ver los roles | 200 | 200 | ✅ |  |
| T132 | Manual §3 | ADMIN | editar un rol (no puede) | 403 | 403 | ✅ | Exclusive owner permission required |
| T133 | Manual §3 | ADMIN | editar el perfil de la empresa (no puede) | 403 | 403 | ✅ | Only the company owner can update company profile |
| T134 | Manual §3 | ADMIN | crear personal | 201 | 201 | ✅ |  |
| T135 | Manual §3 | ADMIN | ver la selfie de aprobación | 200 | 200 | ✅ |  |
| T136 | Manual §6 | FIELD_TECHNICIAN | pasar su OT a En ejecución | 200 | 200 | ✅ |  |
| T137 | Manual §6 | WORKSHOP_MANAGER | añadir una actividad al checklist | 201 | 201 | ✅ |  |
| T138 | Manual §6 | FIELD_TECHNICIAN | marcar la actividad del checklist | 200 | 200 | ✅ |  |
| T139 | Manual §6 | FIELD_TECHNICIAN | subir fotos (varias a la vez, PNG incluido) | 201 | 201 | ✅ |  |
| T140 | Manual §6 | FIELD_TECHNICIAN | indicar que terminé (En revisión) | 200 | 200 | ✅ |  |
| T141 | Manual §6 | FIELD_TECHNICIAN | consultar equipos | 200 | 200 | ✅ |  |
| T142 | Manual §6 | FIELD_TECHNICIAN | consultar calendario | 200 | 200 | ✅ |  |
| T143 | Manual §6 | FIELD_TECHNICIAN | consultar reportes | 200 | 200 | ✅ |  |
| T144 | Manual §6 | FIELD_TECHNICIAN | ver el motivo de un rechazo (historial de revisiones) | 200 | 200 | ✅ |  |
| T145 | Manual §1 | ADMIN | aprobar con firma y selfie (solo supervisor o jefe) | 403 | 403 | ✅ | Only a supervisor or workshop manager other than the technician reviews this work order |
| T146 | Manual §3 | ADMIN | cierre excepcional sin selfie | 200 | 200 | ✅ |  |
| T147 | Manual §4 | WORKSHOP_MANAGER | crear categoría | 201 | 201 | ✅ |  |
| T148 | Manual §4 | WORKSHOP_MANAGER | crear equipo | 201 | 201 | ✅ |  |
| T149 | Manual §4 | WORKSHOP_MANAGER | historial del equipo con filtro de tipo | 200 | 200 | ✅ |  |
| T150 | Manual §4 | WORKSHOP_MANAGER | asignar una OT a un SUPERVISOR (el manual lo permite) | 200 | 200 | ✅ |  |
| T151 | Manual §4 | WORKSHOP_MANAGER | asignar una OT a un WORKSHOP_MANAGER (el manual lo permite) | 200 | 200 | ✅ |  |
| T152 | Manual §4 | WORKSHOP_MANAGER | reprogramar la OT | 200 | 200 | ✅ |  |
| T153 | Manual §4 | WORKSHOP_MANAGER | generar reporte XLSX | 201 | 201 | ✅ |  |
| T154 | Manual §4 | WORKSHOP_MANAGER | descargar reporte XLSX | 200 | 200 | ✅ | application/vnd.openxmlformats-officedocument.spreadsheetml.sheet |
| T155 | Manual §4 | WORKSHOP_MANAGER | generar reporte CSV | 201 | 201 | ✅ |  |
| T156 | Manual §4 | WORKSHOP_MANAGER | descargar reporte CSV | 200 | 200 | ✅ | text/csv; charset=utf-8 |
| T157 | Manual §4 | WORKSHOP_MANAGER | exportar el historial del equipo a PDF | 201 | 201 | ✅ |  |
| T158 | Manual §5 | SUPERVISOR | crear un plan preventivo | 201 | 201 | ✅ |  |
| T159 | Manual §5 | SUPERVISOR | crear una ocurrencia | 201 | 201 | ✅ |  |
| T160 | Manual §5 | SUPERVISOR | reprogramar la fecha de la ocurrencia | 200 | 422 | ❌ | el manual dice 'crear y editar ocurrencias'; [{'loc': ['body', 'status'], 'msg': 'Field required', 'type': 'missing'}, {'loc': ['body', 'scheduled_date'], 'msg': 'Extra inputs are not permitted', 'type': 'extra_forbidden'}] |
| T161 | Manual §5 | SUPERVISOR | marcar la ocurrencia COMPLETED sin OT, fotos ni firma | 403/409 | 200 | ❌ | un preventivo cumplido debería salir de una OT aprobada |
| T162 | Manual §5 | SUPERVISOR | crear una OT | 201 | 201 | ✅ |  |
| T163 | Manual §5 | SUPERVISOR | crear un incidente | 201 | 201 | ✅ |  |
| T164 | Manual §5 | SUPERVISOR | Panel: disponibilidad, atrasados y OT abiertas | 200 | 200 | ✅ |  |
| T165 | Manual §5 | - | campos del panel | 200 | 200 | ✅ | active_equipment, availability, completed_work_orders, failures_count, in_maintenance_equipment, in_progress_work_orders, monthly_trends, mtbf_hours, mttr_hours, mttr_p50_hours, mttr_p90_hours, open_incidents, open_work_orders, operational_equipment, out_of_service_equipment, overdue_maintenances, p |
| T166 | Manual §7 | OPERATOR | acceso a Personal | 403 | 403 | ✅ | Permission denied: Requires USERS.read |
| T167 | Manual §7 | OPERATOR | acceso a Auditoría | 403 | 403 | ✅ | Owner or administrator permission required |
| T168 | Manual §7 | OPERATOR | acceso a Reportes | 403 | 403 | ✅ | Permission denied: Requires REPORTS.read |
| T169 | Manual §7 | OPERATOR | acceso a calendario | 200 | 200 | ✅ |  |
| T170 | Manual §7 | OPERATOR | acceso a estado de equipos | 200 | 200 | ✅ |  |
| T171 | Manual §7 | OPERATOR | acceso a OT (lectura) | 200 | 200 | ✅ |  |
| T172 | Manual §8 | EXTERNAL_CLIENT | acceso a historial del equipo | 200 | 200 | ✅ |  |
| T173 | Manual §8 | EXTERNAL_CLIENT | acceso a calendario | 200 | 200 | ✅ |  |
| T174 | Manual §8 | EXTERNAL_CLIENT | acceso a auditoría | 403 | 403 | ✅ | Owner or administrator permission required |
| T175 | Manual §8 | EXTERNAL_CLIENT | acceso a evidencias de la OT | 200 | 200 | ✅ |  |
| T176 | Manual §8 | EXTERNAL_CLIENT | acceso a firmas de la OT | 200 | 200 | ✅ |  |
| T177 | Multi-tenant | otra empresa | registrar una segunda empresa | 201 | 201 | ✅ |  |
| T178 | Multi-tenant | otra empresa | leer una OT de la demo | 404 | 404 | ✅ | Work order not found |
| T179 | Multi-tenant | otra empresa | descargar una evidencia de la demo | 404 | 404 | ✅ | Evidence record not found |
| T180 | Multi-tenant | otra empresa | ver la selfie de la demo | 404 | 404 | ✅ | Selfie not found |
| T181 | Multi-tenant | otra empresa | subir evidencia a una OT de la demo | 404 | 404 | ✅ | Work order not found |
| T182 | Multi-tenant | otra empresa | su listado de OT no incluye las de la demo | 200 | 200 | ✅ | total=0 |
