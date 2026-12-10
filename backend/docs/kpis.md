# Diccionario de KPIs — SmartMaintenance Lite

Fichas de los indicadores que devuelve `GET /api/v1/reports/dashboard` (`DashboardStats`, C-25).
Todos se calculan **en SQL** (`app/repositories/kpis.py`), por `company_id` del usuario autenticado, con permiso `REPORTS:read`.
Sin datos suficientes, un KPI de confiabilidad vale `null` y la interfaz muestra «—»: nunca se sustituye por una cifra de ejemplo.

## Convenciones comunes

| Campo | Valor |
| :--- | :--- |
| **Ventana** | Últimos 90 días hasta el instante de la consulta (`reliability_window_days`). Aplica a MTTR, MTBF, disponibilidad, cumplimiento preventivo y equipos con más fallas. Los contadores de estado (equipos, OT, incidentes abiertos) describen el estado actual. |
| **Reparación** | OT `COMPLETED` que **no** ejecuta una ocurrencia preventiva (`calendario_id` nulo), con `fecha_inicio` y `fecha_cierre`, y `fecha_cierre ≥ fecha_inicio`. |
| **Falla** | Incidente reportado (`incidencias.fecha_reporte`) dentro de la ventana, de cualquier urgencia. |
| **Zona horaria** | Los instantes se guardan con zona; los meses de la tendencia y los cortes por día usan UTC. |
| **Refresco** | En tiempo real: cada consulta recalcula (sin vistas materializadas; ver «Rendimiento»). |
| **Formato** | La API devuelve números puros; el cliente formatea con `formatNumber`, `formatPercent` y `formatMonth` según el idioma activo. |

---

## KPI-MNT-001 · MTTR (tiempo medio de reparación)

| Campo | Especificación |
| :--- | :--- |
| **Campos** | `mttr_hours`, `mttr_p50_hours`, `mttr_p90_hours`, `repairs_count` |
| **Pregunta** | ¿Cuánto tarda, en horas, devolver un equipo a servicio? |
| **Decisión** | Un MTTR o un P90 al alza indica falta de repuestos, de técnicos o de procedimientos: reasignar carga o revisar el inventario crítico. |
| **Dueño** | Jefe de taller (`WORKSHOP_MANAGER`) |
| **Dirección** | Minimizar · indicador de rezago |
| **Fórmula** | `MTTR = Σ (fecha_cierre − fecha_inicio) / nº de reparaciones`, en horas, sobre las reparaciones cerradas en la ventana. |
| **Asimetría** | Los tiempos de reparación tienen cola larga: se publican también la mediana (P50) y el P90, por rango más cercano (`⌈p·n⌉`-ésimo valor). |
| **Exclusiones** | OT preventivas del calendario, OT sin inicio o sin cierre, OT canceladas o abiertas. |
| **Fuente** | `ordenes_trabajo` (`empresa_id`, `estado`, `calendario_id`, `fecha_inicio`, `fecha_cierre`); índice `ix_ordenes_trabajo_empresa_cierre`. |
| **Sin datos** | `null` si no hay reparaciones en la ventana. |
| **Umbrales sugeridos** | Verde ≤ 4 h · Ámbar 4–8 h · Rojo > 8 h (a validar por cada empresa). |

En el reporte PDF/XLSX/CSV, el MTTR usa la misma definición, acotada a los equipos elegidos y al periodo del reporte (sin periodo, todo el histórico). Sin reparaciones se imprime «N/D».

## KPI-MNT-002 · MTBF (tiempo medio entre fallas)

| Campo | Especificación |
| :--- | :--- |
| **Campos** | `mtbf_hours`, `failures_count` |
| **Pregunta** | ¿Cuántas horas de operación transcurren, en promedio, entre dos fallas? |
| **Decisión** | Un MTBF a la baja justifica reforzar el plan preventivo de los equipos con más fallas (ver KPI-MNT-005). |
| **Dueño** | Supervisor de planta (`SUPERVISOR`) |
| **Dirección** | Maximizar · indicador de rezago |
| **Fórmula** | `MTBF = (horas de exposición − horas de reparación) / nº de fallas` |
| **Exposición** | Para cada equipo de la empresa, las horas desde el inicio de la ventana (o desde su alta, si es posterior) hasta el instante de la consulta. |
| **Exclusiones** | Equipos dados de alta después de la consulta. No se descuentan paradas planificadas (preventivos): el sistema no registra su duración como indisponibilidad. |
| **Fuente** | `equipos` (`empresa_id`, `fecha_creacion`), `incidencias` (`empresa_id`, `fecha_reporte`; índice `ix_incidencias_empresa_fecha`), horas de reparación del KPI-MNT-001. |
| **Sin datos** | `null` si no hubo fallas en la ventana (el MTBF no está definido; no es «infinito»). |

## KPI-MNT-003 · Disponibilidad operacional

| Campo | Especificación |
| :--- | :--- |
| **Campo** | `availability` (fracción 0..1) |
| **Pregunta** | ¿Qué fracción del tiempo están los equipos en condición de operar? |
| **Decisión** | Indicador de cabecera para la dirección: por debajo de la meta, revisar MTTR (velocidad de reparación) y MTBF (frecuencia de fallas). |
| **Dueño** | Propietario (`OWNER`) |
| **Dirección** | Maximizar · indicador de rezago |
| **Fórmula** | `Disponibilidad = MTBF / (MTBF + MTTR)` |
| **Sin datos** | `null` si falta el MTBF o el MTTR. |
| **Umbrales sugeridos** | Verde ≥ 95 % · Ámbar 90–95 % · Rojo < 90 %. |
| **Nota** | Antes de C-25 la interfaz mostraba como «disponibilidad» la proporción de equipos en estado `ACTIVE`; esa proporción se sigue mostrando, pero rotulada como equipos activos. |

## KPI-MNT-004 · Cumplimiento preventivo

| Campo | Especificación |
| :--- | :--- |
| **Campo** | `preventive_compliance_rate` (porcentaje 0..100) |
| **Pregunta** | ¿Qué parte de los preventivos que vencían se ejecutó? |
| **Decisión** | Un cumplimiento bajo anticipa más fallas: reprogramar, reasignar o revisar la frecuencia de los planes. |
| **Dueño** | Jefe de taller (`WORKSHOP_MANAGER`) |
| **Dirección** | Maximizar · indicador adelantado |
| **Fórmula** | `Cumplimiento = ocurrencias COMPLETED / ocurrencias con fecha programada en [hoy − 90 d, hoy) × 100` |
| **Exclusiones** | Ocurrencias de hoy o futuras (aún no vencen) y ocurrencias `SKIPPED` (omitidas con motivo): no cuentan ni como cumplidas ni como vencidas. |
| **Fuente** | `calendario_mantenimientos` → `planes_mantenimiento` → `equipos.empresa_id`; índices `ix_calendario_fecha_estado` y `ix_smartmaintenance_planes_mantenimiento_equipo_id`. |
| **Sin datos** | `null` si no vencía ninguna ocurrencia en la ventana. |
| **Umbrales sugeridos** | Verde ≥ 90 % · Ámbar 75–90 % · Rojo < 75 %. |

## KPI-MNT-005 · Equipos con más fallas

| Campo | Especificación |
| :--- | :--- |
| **Campo** | `top_failing_equipment` (5 primeros) |
| **Fórmula** | Número de incidentes por equipo en la ventana, de mayor a menor (empate: por código). |
| **Decisión** | Priorizar análisis de causa raíz y ajustes del plan preventivo. |
| **Dueño** | Supervisor de planta |

## KPI-MNT-006 · Backlog y estado actual

| Campo | Definición |
| :--- | :--- |
| `open_work_orders` | OT `OPEN` + `ASSIGNED`. |
| `in_progress_work_orders` | OT `IN_PROGRESS`. |
| `completed_work_orders` | OT `COMPLETED` (histórico). |
| `open_incidents` | Incidentes `OPEN` + `IN_PROGRESS`. |
| `overdue_maintenances` | Ocurrencias no completadas con fecha anterior a hoy o marcadas `OVERDUE`; las `SKIPPED` se excluyen y no generan alertas. |
| `upcoming_maintenances` | Ocurrencias `PENDING` de hoy en adelante. |
| `total_equipment`, `active_equipment`, `in_maintenance_equipment`, `out_of_service_equipment` | Equipos por estado (`GROUP BY estado`). |

Fuente: índices `ix_ordenes_trabajo_empresa_estado` y `ix_calendario_fecha_estado`.

## KPI-MNT-007 · Tendencia mensual

| Campo | Definición |
| :--- | :--- |
| `monthly_trends[].month` | `YYYY-MM` (UTC), los 6 meses que terminan en el actual. |
| `Completed` | OT `COMPLETED` por mes de **cierre** (antes se mezclaba el mes de creación). |
| `Scheduled` | Ocurrencias preventivas programadas en el mes (antes se forzaba `≥ Completed`). |
| `name` | Abreviatura del mes en inglés, solo para clientes antiguos; la SPA rotula con `formatMonth(month)`. |

---

## Rendimiento

- Cada KPI es una agregación (`COUNT`, `SUM`, `GROUP BY`) filtrada por empresa: el panel ejecuta un número fijo de consultas, independiente del volumen (prueba `test_dashboard_cost_does_not_grow_with_the_number_of_rows`).
- Las dos piezas que dependen del motor (horas entre dos instantes y la clave de mes) están en `KpiRepository._hours_between` y `_month_key`; la prueba `test_kpi_sql_runs_on_postgresql_with_the_same_results` las ejecuta en PostgreSQL.
- Medición con 100 empresas × 50 equipos: ver [`load-test.md`](load-test.md).
