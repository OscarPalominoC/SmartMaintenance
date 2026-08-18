# Auditoría de modelos y base de datos

Fecha de actualización: 2026-08-07

El esquema de producción contiene 20 tablas. Todos los **20 modelos** han sido declarados y mapeados al esquema `smartmaintenance` en `app/models.py`:

1. `empresas` → `Company`
2. `usuarios` → `User`
3. `roles` → `Role`
4. `modulos` → `Module`
5. `permisos` → `Permission`
6. `roles_permisos` → `RolePermission`
7. `usuarios_roles` → `UserRole`
8. `categorias_equipos` → `Category`
9. `equipos` → `Equipment`
10. `fichas_tecnicas` → `TechnicalSpec`
11. `tipos_mantenimiento` → `MaintenanceType`
12. `planes_mantenimiento` → `MaintenancePlan`
13. `calendario_mantenimientos` → `MaintenanceCalendar`
14. `ordenes_trabajo` → `WorkOrder`
15. `orden_actividades` → `WorkOrderActivity`
16. `evidencias` → `Evidence`
17. `firmas_digitales` → `DigitalSignature`
18. `incidencias` → `Incident`
19. `reportes` → `Report`
20. `auditoria` → `AuditLog`

### Estado de la Base de Datos
- **Compatibilidad**: 100% compatible con `Database SmartMaintenance.sql`.
- **Modificaciones a la base de datos**: No se requiere modificar el DDL ni las estructuras SQL existentes, ya que los modelos SQLAlchemy están alineados 1:1 con las tablas, columnas, relaciones y tipos ENUM nativos definidos en la base de datos.
