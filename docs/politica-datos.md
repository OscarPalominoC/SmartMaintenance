# Política de tratamiento de datos personales — SmartMaintenance Lite (borrador)

> [!IMPORTANT]
> Este documento es un **borrador de especificación técnica**. **Debe validarlo un responsable jurídico** (oficial de cumplimiento o abogado) antes de publicarse o de usarse con datos reales (decisión D-10 del plan de correcciones).
> Lo que está marcado `[POR CONFIRMAR]` depende del responsable del producto o de la validación jurídica.
> Describe el tratamiento que hace el software al 09/12/2026, para que la versión jurídica sea fiel a lo que el sistema hace.

Marco normativo: Ley Estatutaria 1581 de 2012, Decreto 1377 de 2013 (compilado en el Decreto Único 1074 de 2015) y Ley 1266 de 2008 en lo aplicable.

## 1. Partes

| Parte | Quién | Papel |
|---|---|---|
| Proveedor de SmartMaintenance Lite | `[POR CONFIRMAR: nombre o razón social, NIT o documento, domicilio, correo y teléfono de contacto]` | **Responsable** de los datos de cuenta de los clientes (empresa y su propietario). **Encargado** de los datos que cada empresa cliente registra sobre sus trabajadores y operaciones. |
| Empresa cliente (tenant) | Cada empresa registrada en la plataforma | **Responsable** de los datos de sus trabajadores, contratistas y terceros que registra (usuarios, firmas, selfies, evidencias). Debe obtener la autorización de los titulares. |
| Titular | Cada persona cuyos datos se tratan: usuarios de cualquier rol | Ejerce los derechos del numeral 7. |

`[POR CONFIRMAR]` El contrato o los términos de uso entre el proveedor y cada empresa cliente deben regular la relación Responsable–Encargado (art. 25 del Decreto 1377 de 2013, transmisión de datos).

## 2. Datos que trata el sistema

| Categoría | Datos | Dónde se guardan | Naturaleza |
|---|---|---|---|
| Cuenta de usuario | Nombres, apellidos, correo, teléfono, rol, idioma, preferencia de correo de alertas, último acceso | Tabla `usuarios` | Personal |
| Credenciales | Hash Argon2 de la contraseña (nunca la contraseña); hash SHA-256 de los enlaces de recuperación (30 min, un solo uso); sesiones de refresco | `usuarios`, `tokens_restablecimiento`, `sesiones_refresh`, `tokens_revocados` | Personal (seguridad) |
| Empresa | Razón social, NIT, dirección, teléfono, correo, logo | `empresas` | Datos de persona jurídica; pueden incluir datos de una persona natural (p. ej. NIT de persona natural) |
| Auditoría | Usuario, acción, registro afectado, detalle, dirección IP, identificador de la petición, fecha | `auditoria` | Personal (trazabilidad) |
| Firma manuscrita digital | Imagen de la firma del aprobador y de quien firma una OT, con fecha e IP | `firmas_digitales` | Personal |
| **Selfie del aprobador** | Fotografía del rostro tomada con la cámara frontal al aprobar el cierre de una OT | Archivo WebP en `EVIDENCE_DIR/<empresa>/selfies/`, referenciado en `firmas_digitales` | **Dato sensible** (numeral 3) |
| Evidencias de trabajo | Fotos de inicio y fin del mantenimiento | Archivos WebP en `EVIDENCE_DIR/<empresa>/` | Pueden contener personas o lugares de forma incidental |
| Operación | OT, incidentes, equipos, planes, reportes generados (con nombres de técnicos y solicitantes) | Tablas de negocio y `EXPORTS_DIR` | Personal en cuanto identifican a trabajadores |

El sistema **no** recoge geolocalización, datos de salud, datos financieros ni datos de menores de edad.

## 3. La selfie del aprobador como dato sensible

**Por qué es sensible:** la imagen del rostro se usa para verificar quién aprobó un cierre. Es un dato biométrico en sentido amplio (art. 5 de la Ley 1581 de 2012) y su tratamiento exige autorización **expresa y previa**, informando su carácter facultativo (art. 6, literal a, y Decreto 1377 de 2013, art. 6).

**Finalidad única:** demostrar que la aprobación del cierre de una OT la hizo la persona con rol de supervisor o jefe de taller que firmó, para dar trazabilidad y evitar el repudio. No se usa para reconocimiento facial automático, perfiles, publicidad ni ninguna otra finalidad.

**Controles técnicos que ya existen:**

| Control | Implementación |
|---|---|
| Captura en vivo | Cámara frontal del navegador, sin opción de galería (`SelfieCapture`) |
| Minimización | Recodificada a WebP, lado mayor limitado (`IMAGE_MAX_SIDE`), **sin metadatos EXIF** (ni ubicación ni dispositivo) |
| Acceso restringido | Solo por un endpoint autenticado, filtrado por empresa, y solo para los roles `OWNER`, `ADMIN`, `SUPERVISOR` y `WORKSHOP_MANAGER`. El técnico, el operario y el cliente externo no la ven |
| Fuera de la web pública | Los archivos están fuera de la raíz web y de git |
| Alternativa sin selfie | Cierre excepcional sin cámara, con justificación, por el propietario o un ADMIN (también auditado) |
| Trazabilidad | La aprobación queda en la auditoría con fecha, IP e identificador de petición |

**Autorización:** antes de aprobar, el revisor marca la casilla «Autorizo el tratamiento de mi selfie como se describe en la Política de Privacidad». El enlace abre el aviso público de la aplicación (`/privacy`), y sin la casilla no se puede aprobar con selfie: el servidor exige `consent=true` (422 si falta). La constancia queda en la entrada de auditoría de la aprobación, con fecha, IP, usuario y versión del aviso aceptado (`selfie consent accepted (privacy notice 2026-12-09)`).
El registro de una empresa también pide autorizar el tratamiento de datos personales según ese aviso.
`[POR CONFIRMAR]` Texto jurídico definitivo del aviso (hoy `/privacy` resume este borrador) y si la constancia en la auditoría basta o se requiere un registro separado de autorizaciones.
`[POR CONFIRMAR]` Cómo se garantiza el carácter **facultativo**: el titular que no autorice la selfie debe tener una vía (p. ej. el cierre excepcional por el propietario o un ADMIN) sin consecuencias laborales.

**Retención:** decisión del responsable del producto (D-09): las selfies **se conservan indefinidamente**.
`[POR CONFIRMAR — validación jurídica D-10]` La retención indefinida debe contrastarse con los principios de finalidad y temporalidad (Ley 1581, art. 4; Decreto 1377, art. 11). Una alternativa es conservarlas mientras la OT pueda ser objeto de reclamación o auditoría (p. ej. el plazo de conservación de soportes que aplique a la empresa) y suprimirlas después.

## 4. Finalidades del tratamiento

1. Crear y administrar la cuenta y la sesión del usuario, incluida la recuperación de contraseña por correo.
2. Asignar, ejecutar, revisar y cerrar órdenes de trabajo e incidentes, con evidencias, firmas y selfie del aprobador (numeral 3).
3. Enviar correos operativos: resumen diario de alertas (desactivable desde **Mi perfil**) y recuperación de contraseña. No se envía publicidad.
4. Registrar la auditoría de acciones sensibles para seguridad, trazabilidad y resolución de disputas.
5. Generar reportes y KPIs de mantenimiento para la empresa cliente.
6. Mantener copias de seguridad para recuperar el servicio.

## 5. Encargados, ubicación y transferencias

| Servicio | Uso | Ubicación |
|---|---|---|
| VPS de Hostinger | Servidor de la aplicación, base de datos, archivos y copias | `[POR CONFIRMAR: país del centro de datos]` |
| Gmail / Google Workspace (SMTP) | Envío de correos de alertas y de recuperación | Infraestructura de Google, fuera de Colombia |

`[POR CONFIRMAR]` Si los servidores o el correo están fuera de Colombia, se trata de una **transferencia o transmisión internacional** (art. 26 de la Ley 1581; arts. 24 y 25 del Decreto 1377). Hay que verificar el nivel adecuado de protección del país o la declaración de conformidad, y cubrirlo con un contrato de transmisión.

## 6. Conservación y supresión

| Dato | Plazo propuesto |
|---|---|
| Cuenta de usuario | Mientras la empresa use el servicio. Un usuario con historial no se borra: se desactiva, para conservar la integridad de la auditoría y de las OT. `[POR CONFIRMAR]` Plazo de supresión o anonimización tras la terminación del contrato. |
| Enlaces de recuperación | 30 minutos de validez; de un solo uso. |
| Auditoría | `[POR CONFIRMAR]` (hoy no se depura). |
| Evidencias y firmas | Mientras exista la OT (las OT no se borran: se cancelan). `[POR CONFIRMAR]` |
| Selfies | Indefinida (D-09), pendiente de validación jurídica (numeral 3). |
| Copias de seguridad | Rotación de 56 días (8 copias semanales) en el VPS, más las copias del panel de Hostinger y la copia fuera del servidor. Un dato suprimido puede permanecer en copias hasta que roten. |

## 7. Derechos de los titulares y procedimiento

El titular puede **conocer, actualizar y rectificar** sus datos, **solicitar prueba de la autorización**, **ser informado del uso** de sus datos, **revocar la autorización o pedir la supresión** cuando no haya un deber legal o contractual de conservarlos, **acceder gratuitamente** a sus datos y **presentar quejas ante la Superintendencia de Industria y Comercio** (art. 8 de la Ley 1581).

| Paso | Detalle |
|---|---|
| Canal | `[POR CONFIRMAR: correo de habeas data]`. Los trabajadores de una empresa cliente se dirigen primero a su empleador (Responsable); el proveedor, como Encargado, le da soporte. |
| Consultas | Respuesta en máximo 10 días hábiles, prorrogables 5 (art. 14). |
| Reclamos (corrección, actualización, supresión, revocación) | Respuesta en máximo 15 días hábiles, prorrogables 8 (art. 15). |
| Autoservicio | Cada usuario actualiza nombre, teléfono, idioma, contraseña y la preferencia de correo en **Mi perfil**. |

## 8. Medidas de seguridad

Contraseñas con Argon2; sesiones con tokens de corta duración y refresco de un solo uso; permisos verificados en el servidor por rol y módulo; aislamiento estricto entre empresas; HTTPS con HSTS (en el despliegue); imágenes recodificadas sin metadatos; auditoría con IP; errores sin datos internos; secretos fuera del código; copias de seguridad con sumas de verificación y restauración ensayada.
Deuda conocida: los tokens de sesión se guardan en el `localStorage` del navegador (objetivo: cookie HttpOnly).

## 9. Vigencia

`[POR CONFIRMAR]` Fecha de entrada en vigencia, versión y mecanismo de aviso de cambios a los titulares.
