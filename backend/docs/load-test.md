# Informe de prueba de carga — C-25 (09/12/2026)

## Resumen

| Meta (DoD de C-25) | Resultado en este equipo |
| :--- | :--- |
| p95 ≤ 500 ms en consultas comunes | ✅ con 5 usuarios (p95 32–220 ms). ⚠️ No se cumple con 20 usuarios (p95 430–870 ms) ni con 50 (1,2–2,4 s). |
| p95 ≤ 3 s en reportes (PDF) | ✅ con 5 y 20 usuarios (380 ms y 2,0 s). ⚠️ Con 50 usuarios: 3,1 s (1 proceso) y 3,8 s (3 *workers*). |
| Errores | 0 en las ~16.000 peticiones de todas las corridas. |

El costo por petición es bajo: ~24 ms de pared por `GET /work-orders`, un tercio de ellos esperando a PostgreSQL, y 17–44 ms de mediana sin carga. Por encima de ~15 peticiones/s, el límite fue la CPU del equipo de pruebas. La API, PostgreSQL y Locust comparten 4 núcleos, y durante las corridas tres contenedores ajenos al proyecto consumían ~2,5 de ellos. Pasar de 1 a 3 *workers* casi no cambió nada, lo que confirma que el límite era el equipo y no la aplicación.

**Pendiente:** repetir la corrida de 50 usuarios en el VPS (o en una máquina sin otra carga), con Locust en otro equipo, para cerrar la DoD bajo concurrencia.

## Entorno

| Elemento | Valor |
| :--- | :--- |
| Equipo | Windows 11, 4 núcleos lógicos, 32 GB. Locust, la API y PostgreSQL en el mismo equipo. |
| Carga ajena | `ops-local-{programacion,control,hub}-1` al ~80 % de CPU cada uno (otro proyecto). |
| Base de datos | PostgreSQL 17 (Docker), migrado con Alembic hasta `0009` (índices de C-25). |
| API | `uvicorn app.main:app` sin `--reload`: 1 proceso (como la imagen de producción) y, como comparación, 3 *workers*. |
| Datos | `scripts/seed_load.py`: 100 empresas × 50 equipos = 5.000 equipos, 20.000 OT, 10.000 incidentes, 1.000 planes y 12.000 ocurrencias de calendario. |
| Escenario | `loadtest/locustfile.py`: cada usuario inicia sesión como propietario de una empresa al azar y navega (pausa de 0,5–2 s). Pesos: OT 6, dashboard 5, equipos 4, incidentes 4, alertas 2, calendario 2, búsqueda 2, auditoría 1, PDF 1. Listados con `page[size]=25`. |

## Resultados (ms)

### 5 usuarios, 1 proceso, 1 min: latencia sin contención

| Endpoint | n | p50 | p95 | p99 |
| :--- | ---: | ---: | ---: | ---: |
| GET /work-orders | 50 | 17 | 32 | 377 |
| GET /equipment | 28 | 17 | 51 | 170 |
| GET /incidents | 33 | 16 | 32 | 65 |
| GET /reports/dashboard | 36 | 44 | 220 | 276 |
| GET /alerts | 15 | 23 | 46 | 46 |
| GET /maintenance/calendar | 22 | 19 | 130 | 477 |
| GET /search | 22 | 24 | 39 | 39 |
| GET /audit | 14 | 18 | 37 | 37 |
| POST /reports (PDF) | 3 | 320 | 380 | 380 |
| POST /auth/login | 5 | 700 | 790 | 790 |

### 20 usuarios, 3 *workers*, 2 min (13,7 peticiones/s)

| Endpoint | n | p50 | p95 | p99 |
| :--- | ---: | ---: | ---: | ---: |
| GET /work-orders | 381 | 48 | 470 | 890 |
| GET /equipment | 222 | 48 | 600 | 860 |
| GET /incidents | 235 | 47 | 510 | 720 |
| GET /reports/dashboard | 314 | 140 | 790 | 1.400 |
| GET /alerts | 139 | 67 | 550 | 810 |
| GET /maintenance/calendar | 116 | 39 | 460 | 530 |
| GET /search | 107 | 55 | 870 | 1.688 |
| GET /audit | 62 | 53 | 430 | 580 |
| POST /reports (PDF) | 53 | 850 | 2.000 | 2.900 |

### 50 usuarios, 3 min (~25 peticiones/s): saturación del equipo

| Endpoint | p95 con 1 proceso | p95 con 3 *workers* |
| :--- | ---: | ---: |
| GET /work-orders | 1.300 | 1.400 |
| GET /equipment | 1.300 | 1.400 |
| GET /incidents | 1.200 | 1.300 |
| GET /reports/dashboard | 2.000 | 2.400 |
| GET /alerts | 1.300 | 1.600 |
| GET /search | 1.600 | 1.900 |
| POST /reports (PDF) | 3.100 | 3.800 |

## Hallazgos y cambios aplicados

1. **El login bloqueaba el bucle de eventos.** La verificación argon2 (~0,7 s de CPU) corría en el hilo del bucle: durante cada inicio de sesión el proceso no atendía ninguna otra petición. Ahora el hash y la verificación corren en un hilo (`verify_password_async` / `hash_password_async`), en el login, el registro, el alta de usuarios, el cambio y la recuperación de contraseña. Con 50 usuarios, el p50 del login bajó de 2,2 s a 0,98 s.
2. **KPIs en SQL.** El dashboard ejecuta un número fijo de agregaciones (≤ 20 sentencias, igual con 2 o con 20 equipos); antes cargaba en memoria todos los equipos, OT, incidentes y ocurrencias de la empresa.
3. **Índices** `(empresa_id, fecha)` y `(empresa_id, estado)` en OT e incidentes, `(fecha_programada, estado)` en el calendario, `equipo_id` en los planes y `(usuario_id, fecha)` en la auditoría (migración `0009`).
4. **El PDF retiene el GIL.** Ya corre en `asyncio.to_thread`, pero `fpdf` es Python puro y compite con el bucle de eventos. Es la petición más cara (320 ms en reposo). Si en el VPS el p95 bajo carga supera la meta, conviene pasarlo a un proceso aparte o a una cola.
5. **Varios *workers*.** uvicorn toma `WEB_CONCURRENCY` como número de *workers*. Antes de usarlo en producción hay que tener en cuenta que los límites de peticiones (`core/rate_limit.py`) y el programador interno de alertas son por proceso (ver C-13 y C-14).

## Cómo repetirla

```powershell
# backend/, contra una base desechable (nunca producción)
pip install -r loadtest/requirements.txt
$env:DATABASE_URL="postgresql+asyncpg://user:pass@127.0.0.1:5432/smload"
alembic upgrade head
python scripts/seed_load.py --password "<contraseña de los propietarios>"
uvicorn app.main:app --host 127.0.0.1 --port 8000          # en otra terminal
$env:LOAD_PASSWORD="<contraseña de los propietarios>"
locust -f loadtest/locustfile.py --host http://127.0.0.1:8000 --headless -u 50 -r 5 -t 3m --csv loadtest/results/run
```

Los CSV y HTML de Locust (`loadtest/results/`) no se versionan.
