# Manual de usuario por rol — SmartMaintenance Lite

Versión del 09/12/2026. Describe la aplicación tal como está en la rama `fix/plan-correcciones`.
Los nombres de menús y botones son los de la interfaz en español. La aplicación también está en inglés: el idioma se cambia desde el icono de idioma de la barra superior o en **Mi perfil**.

## 1. Primeros pasos (todos los roles)

| Tarea | Cómo |
|---|---|
| Crear una empresa | En la pantalla de inicio, **Registrarse**. Quien registra la empresa queda como **Propietario**. |
| Iniciar sesión | **Iniciar sesión** con correo y contraseña. La sesión se renueva sola mientras se usa la aplicación. |
| Recuperar la contraseña | En el inicio de sesión, **¿Olvidaste tu contraseña?** Llega un enlace por correo, válido 30 minutos y de un solo uso. Al cambiar la contraseña se cierran todas las sesiones abiertas. |
| Buscar | **Ctrl + K** (o el buscador de la barra superior): equipos, órdenes de trabajo (`#12` busca la OT 12), incidentes y personas. |
| Notificaciones | La campana de la barra superior. |
| Preferencias | **Mi perfil**: datos personales, idioma, tema claro u oscuro, cambio de contraseña y el correo diario de alertas (activar o desactivar). |
| Ayuda | **Centro de Ayuda** en el menú: artículos y preguntas frecuentes por módulo. |
| Privacidad | La **Política de Privacidad** (`/privacy`) explica qué datos se tratan, la selfie del aprobador y tus derechos. Se enlaza desde el inicio de sesión, el registro y la aprobación de cierres. |

El menú lateral solo muestra lo que tu rol puede usar. Si abres una dirección sin permiso, verás la página «Acceso denegado». Los permisos los decide el servidor: ocultar un botón no es lo que protege los datos.

### Estados de una orden de trabajo (OT)

`Abierta → Asignada → En ejecución → En revisión → Completada` (o `Cancelada`).

- Solo el técnico asignado pasa la OT a **En revisión**, y solo cuando tiene fotos de inicio y de fin.
- Solo un supervisor o jefe de taller distinto del técnico la aprueba (queda **Completada**) o la rechaza (vuelve a **En ejecución** con el motivo).
- Una OT completada es de solo lectura. Las OT no se borran: se cancelan.

## 2. Propietario (`OWNER`)

Tiene acceso total y además es el único que:

- edita el **perfil de la empresa** (Configuración → Empresa: nombre, NIT, dirección, logo);
- gestiona **Roles y Permisos**: crea roles propios y marca, por módulo, leer / escribir / borrar / aprobar. Los permisos son acumulativos y un rol desactivado no otorga nada.

Tareas habituales:

1. **Personal** (menú **Técnicos**): crear usuarios y asignarles un rol. Un usuario con historial (inicios de sesión, OT, evidencias, firmas, incidentes o reportes) no se puede borrar: se **desactiva**.
2. **Auditoría** (menú inferior): bitácora de inicios de sesión, cambios de permisos, descargas de reportes, cambios de estado de OT, con fecha, IP y detalle. **Exportar Bitácora** la descarga.
3. **Cierre excepcional:** si el aprobador no tiene cámara, el propietario (o un ADMIN) puede cerrar una OT en revisión sin selfie, escribiendo una justificación. Queda auditado.
4. Ver las **selfies** de aprobación en el detalle de una OT completada.

## 3. Administrador (`ADMIN`)

Igual que el propietario en el día a día: personal, equipos, mantenimiento, OT, incidentes, reportes y auditoría. Puede ver los roles, pero no editarlos, y no edita el perfil de la empresa. También puede hacer el **cierre excepcional** y ver las selfies.

## 4. Jefe de taller (`WORKSHOP_MANAGER`)

Planifica, asigna y aprueba.

1. **Equipos:** crear y editar equipos, su ficha técnica y sus categorías. **Historial** de cada equipo: línea de tiempo de OT e incidentes, con filtros por fecha y tipo y exportación a PDF.
2. **Calendario:** tipos de mantenimiento, planes preventivos (equipo, tipo y frecuencia en días) y sus ocurrencias. En una ocurrencia pendiente, **Crear OT**: la OT queda ligada a esa ocurrencia.
3. **Órdenes de Trabajo:** crear, asignar (solo a técnicos de campo, supervisores o jefes de taller; nunca al propietario ni a operarios) y reprogramar. Vista de tabla o Kanban.
4. **Incidentes:** revisar los reportes de los operarios y **Crear OT** desde un incidente. Esto crea la OT y cierra el incidente en un solo paso; no se puede repetir.
5. **Revisar el cierre** de una OT en revisión, si no fuiste el técnico asignado:
   - el resumen muestra las fotos de inicio y fin y las actividades;
   - **Aprobar y cerrar la OT**: firma en pantalla, selfie con la cámara frontal (sin opción de galería) y la casilla que autoriza el tratamiento de la selfie según la **Política de Privacidad** (enlace en el mismo diálogo). La autorización queda en la auditoría;
   - **Rechazar y devolver al técnico**: escribe el motivo, que el técnico verá.
   - Si la OT era preventiva, al aprobarla se programa sola la siguiente ocurrencia (fecha de cierre + frecuencia) y la aplicación lo avisa.
6. **Reportes:** generar PDF, Excel o CSV (equipos, periodo y secciones) y descargar los ya generados.

## 5. Supervisor (`SUPERVISOR`)

Monitorea la operación y aprueba cierres.

- **Panel:** equipos, disponibilidad operacional, mantenimientos atrasados y OT abiertas.
- **Órdenes de Trabajo** e **Incidentes:** crear, asignar y aprobar.
- **Calendario:** crear y editar planes y ocurrencias.
- **Revisión del cierre:** igual que el jefe de taller (punto 4.5).
- **Reportes:** consultar y descargar. Generar reportes nuevos requiere permiso de escritura en Reportes, que el supervisor no tiene por defecto.

## 6. Técnico de campo (`FIELD_TECHNICIAN`)

Ejecuta las OT asignadas.

1. En **Órdenes de Trabajo** (o en el Panel), abre tu OT asignada y pásala a **En ejecución**.
2. Marca las actividades del checklist.
3. **Evidencias:** sube de 1 a 10 fotos de **inicio** y de 1 a 10 de **fin**, con la cámara o desde la galería. Puedes subir varias a la vez. El servidor las convierte a WebP y les quita los metadatos (ubicación, modelo del teléfono). Toca una miniatura para verla en grande.
4. **Indicar que terminé:** pasa la OT a **En revisión**. El botón exige fotos de ambas etapas.
5. Si la OT vuelve **rechazada**, el detalle muestra el motivo. Corrige y vuelve a indicar que terminaste.
6. Puedes reportar **Incidentes** y consultar equipos, calendario y reportes.

## 7. Operario de maquinaria (`OPERATOR`)

Reporta fallas de sus equipos.

1. Menú **Incidentes** → nuevo incidente: equipo, urgencia y descripción.
2. Consulta el estado de tus equipos, el calendario de mantenimientos y las OT (solo lectura).
3. No tiene acceso a Reportes, Personal ni Auditoría.

## 8. Cliente externo o auditor (`EXTERNAL_CLIENT`)

Solo lectura: equipos y su historial, calendario, órdenes de trabajo (con evidencias y firmas), incidentes y reportes. No ve las selfies de aprobación ni la auditoría.

## 9. Indicadores del Panel y de Reportes

| Indicador | Qué significa |
|---|---|
| Disponibilidad operacional | MTBF / (MTBF + MTTR), últimos 90 días. |
| MTBF | Horas de operación de los equipos entre fallas (incidentes reportados). |
| MTTR | Horas medias de reparación de las OT correctivas cerradas. |
| Cumplimiento preventivo | Ocurrencias completadas sobre las que vencían en los últimos 90 días. |
| «—» | No hay datos suficientes para calcularlo (por ejemplo, ninguna falla en el periodo). La aplicación nunca muestra cifras de ejemplo. |

Definiciones completas: [`backend/docs/kpis.md`](../backend/docs/kpis.md).

## 10. Problemas frecuentes

| Situación | Qué hacer |
|---|---|
| «Acceso denegado» o un botón que no aparece | Tu rol no tiene ese permiso; pídelo al propietario. |
| «Indicar que terminé» deshabilitado | Faltan fotos de inicio o de fin. |
| No puedo aprobar una OT | Solo un supervisor o jefe de taller que no sea el técnico asignado puede aprobarla. |
| «Aprobar y cerrar la OT» deshabilitado | Falta la firma, la selfie o la casilla de autorización. |
| La cámara no abre | Permite el acceso a la cámara en el navegador. Si no hay cámara, el propietario o un ADMIN puede hacer el cierre excepcional. |
| La foto número 11 se rechaza | El máximo es 10 fotos por etapa. |
| Un reporte antiguo da error al descargar | Su archivo ya no existe (reportes generados antes del 24/11/2026); genéralo de nuevo. |
| No llega el correo de recuperación | Revisa el spam. Por seguridad, la aplicación no confirma si el correo está registrado. |
