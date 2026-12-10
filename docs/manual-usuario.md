# Manual de usuario por rol — SmartMaintenance Lite

Versión del 09/12/2026. Describe la aplicación tal como está en la rama `main`.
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

- **Quién ejecuta:** el técnico de campo o el operario asignado (también puede asignarse a un supervisor o jefe de taller).
- **Quién la pasa a En revisión:** solo quien está asignado, con **Indicar que terminé**. Exige fotos de inicio y de fin y su firma de que terminó el trabajo.
- **Quién decide el cierre:** un supervisor o jefe de taller distinto de quien la ejecutó.
  - **Aprobar:** firma y selfie; la OT queda **Completada**.
  - **Rechazar:** escribe una observación; la OT vuelve a **En ejecución** para que se revise de nuevo. Quien la ejecutó ve la observación, corrige y vuelve a firmar al indicar que terminó.
- Una OT completada es de solo lectura. Las OT no se borran: se cancelan.

## 2. Propietario (`OWNER`)

Tiene acceso total y además es el único que:

- edita el **perfil de la empresa** (Configuración → Empresa: nombre, NIT, dirección, logo);
- gestiona **Roles y Permisos**: crea roles propios y marca, por módulo, leer / escribir / borrar / aprobar. Los permisos son acumulativos y un rol desactivado no otorga nada.
  - Un cambio de permisos rige en el servidor desde la siguiente acción del usuario, sin que vuelva a iniciar sesión.
  - Sus menús y botones se actualizan en el próximo minuto, o en cuanto vuelve a la ventana de la aplicación.
  - Los cambios se conservan aunque se reinicie el servidor.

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
2. **Calendario:** tipos de mantenimiento, planes preventivos (equipo, tipo y frecuencia en días) y sus ocurrencias.
   - En una ocurrencia pendiente o vencida, **Crear OT**: la OT queda ligada a esa ocurrencia. Una ocurrencia **Completada** no se marca a mano: se completa sola cuando se aprueba su OT.
   - **Omitir:** descarta una ocurrencia que no se hará. Exige un motivo de 10 a 500 caracteres y queda en la auditoría. Una ocurrencia **Omitida** no cuenta como cumplida ni como vencida, no genera alertas y no admite una OT nueva.
   - **Reprogramar:** cambia la fecha de una ocurrencia pendiente o vencida que no tenga una OT abierta. Si el plan ya tiene otra ocurrencia en esa fecha, la aplicación lo rechaza. Una vencida que se reprograma a una fecha futura vuelve a **Pendiente**. El cambio queda en la auditoría.
3. **Órdenes de Trabajo:** crear, asignar y reprogramar. Vista de tabla o Kanban.
   - Se asignan a técnicos de campo, operarios, supervisores o jefes de taller; nunca al propietario.
   - Solo el supervisor, el jefe de taller, un ADMIN o el propietario crean OT. El técnico y el operario ejecutan las que les asignan.
4. **Incidentes:** revisar los reportes de los operarios y **Crear OT** desde un incidente. Esto crea la OT y cierra el incidente en un solo paso; no se puede repetir.
5. **Revisar el cierre** de una OT en revisión, si no fuiste el técnico asignado:
   - el resumen muestra las fotos de inicio y fin y las actividades;
   - **Aprobar y cerrar la OT**: firma en pantalla, selfie con la cámara frontal (sin opción de galería) y la casilla que autoriza el tratamiento de la selfie según la **Política de Privacidad** (enlace en el mismo diálogo). La autorización queda en la auditoría;
   - **Rechazar y devolver al técnico**: escribe el motivo, que el técnico verá.
   - Si la OT era preventiva, al aprobarla se programa sola la siguiente ocurrencia (fecha de cierre + frecuencia) y la aplicación lo avisa.
6. **Reportes:** generar PDF, Excel o CSV (equipos, periodo y secciones) y descargar los ya generados.

### Cómo llenar la ficha técnica de un equipo

La ficha técnica guarda los datos de la placa del equipo y del catálogo del fabricante. La consultan todos los roles que ven equipos; la editan quienes tienen permiso de escritura sobre **Equipos** (propietario, administrador y jefe de taller, salvo que la empresa cambie la matriz de permisos).

1. En **Equipos**, abre el equipo con el ícono del ojo (**Ver ficha y detalles**).
2. En el recuadro **Ficha Técnica**, pulsa **Editar ficha**. Si el equipo aún no tiene ficha, el recuadro dice «Sin ficha técnica cargada» y el formulario propone la marca del equipo como fabricante.
3. Llena los campos. Todos son opcionales, y cada uno admite hasta 50 caracteres, salvo el fabricante (150) y las observaciones (sin límite):

   | Campo | Qué poner | Ejemplo |
   |---|---|---|
   | **Fabricante** | Razón social del fabricante, tal como aparece en la placa | Grundfos |
   | **Potencia** | Potencia nominal, con su unidad; si tiene dos motores, ambos | 11 kW |
   | **Voltaje operativo** | Tensión, fases y frecuencia, o el voltaje de la batería | 440 V trifásico, 60 Hz |
   | **Corriente nominal** | Amperaje a plena carga (o la capacidad de la batería) | 18,5 A |
   | **Capacidad máxima** | Lo que el equipo produce o soporta: caudal, carga, toneladas de refrigeración, recorridos | 32 m³/h a 110 m de columna |
   | **Peso total** | Peso en operación, o con batería si aplica | 165 kg |
   | **URL del manual técnico** | Enlace completo (`https://…`) al PDF o a la documentación del fabricante o de tu empresa | https://docs.empresa.com/manuales/bomba-p2.pdf |
   | **Observaciones técnicas** | Recomendaciones de operación y mantenimiento: lubricantes, frecuencias, advertencias | No operar en seco; revisar el sello cada semana |

4. Pulsa **Guardar ficha técnica**. Si vuelves a editarla, los cambios reemplazan los valores anteriores; un campo que dejes vacío queda vacío.

Escribe siempre la unidad (kW, V, A, kg, m³/h) y usa la coma decimal. Así la ficha se lee igual en el equipo, en el historial y en los reportes.

**Equipos de la demo:** los cinco equipos de la empresa de demostración (`MAC-001`, `CNV-102`, `HVAC-004`, `PMP-002` y `VEH-041`) traen la ficha llena, sin enlace al manual. Al volver a ejecutar `python -m app.jobs.demo`, la aplicación llena la ficha de los equipos de la demo que no tengan una y conserva las que ya se editaron.

**Por API:** `PUT /api/v1/equipment/{id}/spec` crea o reemplaza la ficha con los mismos campos (`manufacturer`, `power`, `voltage`, `current`, `capacity`, `weight`, `manual_url`, `notes`), y `GET` la devuelve (404 si el equipo no tiene ficha). Detalle en `backend/docs/endpoints.md`.

## 5. Supervisor (`SUPERVISOR`)

Monitorea la operación y aprueba cierres.

- **Panel:** equipos, disponibilidad operacional, mantenimientos atrasados y OT abiertas.
- **Órdenes de Trabajo** e **Incidentes:** crear, asignar y aprobar.
- **Calendario:** crear y editar planes, y **Omitir** o **Reprogramar** ocurrencias (igual que el jefe de taller, punto 4.2). Una ocurrencia se completa solo al aprobar su OT.
- **Revisión del cierre:** igual que el jefe de taller (punto 4.5).
- **Reportes:** consultar y descargar. Generar reportes nuevos requiere permiso de escritura en Reportes, que el supervisor no tiene por defecto.

## 6. Técnico de campo (`FIELD_TECHNICIAN`)

Ejecuta las OT asignadas. El operario ejecuta las suyas de la misma forma (sección 7).

**Quién hace qué en una OT:**

| Paso | Quién |
|---|---|
| Crear y asignar la OT | Supervisor, jefe de taller, ADMIN o propietario |
| Ejecutarla: iniciarla, subir las fotos de inicio y fin y marcar actividades | El técnico de campo o el operario asignado |
| Firmar que terminó e **Indicar que terminé** | El mismo técnico u operario asignado |
| Aprobar y cerrar, con firma y selfie | Supervisor o jefe de taller, distinto de quien ejecutó |
| Rechazar y devolver con una observación | Supervisor o jefe de taller, distinto de quien ejecutó |

1. En **Órdenes de Trabajo** (o en el Panel), abre tu OT asignada y pásala a **En ejecución**. Sobre tus OT solo puedes iniciarlas y escribir notas: reasignar, cancelar o cambiar la prioridad o las fechas le corresponde al supervisor, al jefe de taller, a un ADMIN o al propietario.
2. Marca las actividades del checklist.
3. **Evidencias:** sube de 1 a 10 fotos de **inicio** y de 1 a 10 de **fin**. Solo el técnico asignado las sube, con la OT en ejecución.
   - **Cámara en vivo:** la aplicación abre la cámara trasera del dispositivo y tomas la foto ahí mismo.
   - **Respaldo:** si el dispositivo no permite la cámara en vivo, la aplicación usa el selector del sistema, que puede ofrecer la galería. La foto queda marcada como de **respaldo** y el revisor verá un aviso.
   - El servidor convierte las fotos a WebP y les quita los metadatos (ubicación, modelo del teléfono). Toca una miniatura para verla en grande.
4. **Firmas:** registra tu firma y, si corresponde, la del cliente (ver «Firmas en la OT»).
5. **Indicar que terminé:**
   - Firma en pantalla para dejar constancia de que terminaste el trabajo, y confirma. La OT pasa a **En revisión** y se avisa a los supervisores y jefes de taller.
   - El botón exige fotos de ambas etapas y tu firma. Si falta algo, la OT sigue en ejecución y la firma no se guarda.
6. Si la OT vuelve **rechazada**, el panel y el detalle muestran la observación del revisor. Corrige, y al indicar que terminaste firma de nuevo.
7. Puedes reportar **Incidentes** y consultar equipos, calendario y reportes.

### Firmas en la OT

Las firmas se registran en el detalle de la OT, en el bloque **Firmas**.

- **Quién y cuándo:** solo el técnico asignado, y solo con la OT **En ejecución**. En otro estado la aplicación responde con un conflicto (409).
- **Tu firma** (técnico): se dibuja en pantalla.
- **Firma del cliente:** el cliente firma en el dispositivo del técnico. Antes, anota el **nombre** y el **documento** de quien firma. Solo hay una firma de cliente por OT; un segundo intento se rechaza (409). No es obligatoria para cerrar la OT.
- **Validez:** cada firma debe ser una imagen PNG real y no vacía; un trazo en blanco se rechaza.
- **Lista:** cada firma se muestra como «Firmado por X (documento) — registrado por Y». Cada registro queda en la auditoría, sin la imagen.
- **Cierre excepcional:** la firma del propietario o ADMIN se guarda con el tipo **Excepción**.

## 7. Operario de maquinaria (`OPERATOR`)

Reporta fallas de sus equipos y ejecuta los mantenimientos que le asignan.

1. Menú **Incidentes** → nuevo incidente: equipo, urgencia y descripción.
2. **OT asignadas:** su Panel muestra, debajo del reporte de fallas, las OT que le asignaron. Las ejecuta igual que el técnico de campo (sección 6, pasos 1 a 6): las inicia, sube las fotos, firma, **indica que terminó** y, si se la devuelven, corrige y vuelve a firmar.
3. No crea ni reasigna OT, ni cambia su prioridad o fechas.
4. Consulta el estado de los equipos y el calendario de mantenimientos.
5. No tiene acceso a Reportes, Personal ni Auditoría.

## 8. Cliente externo o auditor (`EXTERNAL_CLIENT`)

Solo lectura: equipos y su historial, calendario, órdenes de trabajo (con evidencias y firmas), incidentes y reportes. No ve las selfies de aprobación ni la auditoría.

## 9. Indicadores del Panel y de Reportes

| Indicador | Qué significa |
|---|---|
| Disponibilidad operacional | MTBF / (MTBF + MTTR), últimos 90 días. |
| MTBF | Horas de operación de los equipos entre fallas (incidentes reportados). |
| MTTR | Horas medias de reparación de las OT correctivas cerradas. |
| Cumplimiento preventivo | Ocurrencias completadas sobre las que vencían en los últimos 90 días. Las ocurrencias **Omitidas** (estado `SKIPPED`) no cuentan ni como cumplidas ni como vencidas. |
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
| Error 403 al reasignar, cancelar o cambiar prioridad o fechas de una OT | El técnico solo puede iniciar sus OT y escribir notas. Pídeselo a un supervisor, jefe de taller, ADMIN o al propietario. |
| Error 409 al firmar | Solo se firma con la OT **En ejecución**, y solo hay una firma de cliente por OT. |
| Aviso de foto de respaldo o de fecha antigua en una evidencia | La foto vino del selector del sistema o su fecha EXIF tiene más de 24 horas. El revisor decide si la acepta; para evitarlo, toma la foto con la cámara en vivo. |
| Una ocurrencia no se deja marcar como completada | Se completa sola al aprobar su OT. Si no se hará, usa **Omitir** con un motivo. |
| Error 409 al reprogramar una ocurrencia | El plan ya tiene otra ocurrencia en esa fecha, o la ocurrencia tiene una OT abierta. |
| Un reporte antiguo da error al descargar | Su archivo ya no existe (reportes generados antes del 24/11/2026); genéralo de nuevo. |
| No llega el correo de recuperación | Revisa el spam. Por seguridad, la aplicación no confirma si el correo está registrado. |
