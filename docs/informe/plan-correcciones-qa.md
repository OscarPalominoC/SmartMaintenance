# Plan de correcciones QA (C-30 a C-47): ejecución rápida

Origen: [`informe-qa-perfiles.md`](informe-qa-perfiles.md), con H-01 a H-11 y M-01 a M-05; ahí está el porqué de cada tarea. Línea base: `main` @ `30523e7`, con 555 pruebas de backend y 438 de frontend. Aquí solo van el qué, el dónde, el orden y quién lo hace.

## Progreso

**Al retomar** (después de un corte de conexión o de apagar el PC):
1. Lee solo esta sección (`Read` con `limit: 70`).
2. Ejecuta `git log --oneline 30523e7..HEAD`, `git status --short` y `git worktree list`.
3. Si una casilla está sin marcar pero su archivo ya tiene cambios en `git status`, revísalo con `git diff <archivo>`. Termínalo o descártalo; no lo rehagas desde cero.
4. Sigue por la primera casilla sin marcar del carril que toque.

**Al avanzar:** marca `[x]` en cuanto un paso quede hecho y verificado. En los cierres, anota el hash del commit (`→ abc1234`). Las marcas las pone quien ejecuta el paso; los subagentes, al terminar.

### Carril 1 — Backend (principal)
- [x] 1.1 `enums.py`: `SKIPPED` y `EXCEPTION`
- [x] 1.2 `models.py`: `skip_reason`, `signer_name`, `signer_document`, `source`, `exif_age_minutes`
- [x] 1.3 Migración `0010_qa_fixes` (columnas, enums de PostgreSQL y datos de `EXCEPTION`)
- [x] 1.4 `images.py`: `validate_signature_png`, usada también en `/approve` y `/approve-exception`
- [x] 1.5 `schemas.py`: `SignatureCreate`, `MaintenanceCalendarUpdate`, `GlobalSearchItem`
- [x] 1.6 `work_orders.py` `add_signature` + `test_qa_signatures.py` (C-30, C-31)
- [x] 1.7 `work_orders.py` `approve_exception` → `EXCEPTION` (C-32)
- [x] 1.8 `work_orders.py` `update` y actividades + `test_qa_technician_scope.py` (C-33)
- [x] 1.9 `add_evidences`/`delete_evidence` + router `source` + `test_qa_evidence_audit.py` (C-35, C-40)
- [x] 1.10 `maintenance.py` `update_calendar_status` + `test_qa_calendar.py` (C-44, C-45)
- [x] 1.11 `reports.py` `generate_report` (C-34, C-35) y `search.py` (C-46) + `test_qa_reports_search.py`
- [x] 1.12 Roturas previstas arregladas (fixture PNG en `conftest.py`, pruebas del técnico)
- [x] 1.13 `haiku-runner`: `pytest -q`, `ruff` y la migración en PostgreSQL, en verde
- [x] 1.14 `export_openapi.py --write` + `domain.ts` + `services.ts` + `npm run build`
- [x] 1.15 Commit 1 → `85281ab`

### Carril 2 — Pruebas e infraestructura (`sonnet-coder`, worktree; en paralelo al 1)
- [x] 2.1 `tests/test_concurrency_pg.py` (5 carreras)
- [x] 2.2 `tests/test_smtp_transport.py`
- [x] 2.3 Guard de host local en `qa_perfiles.py`
- [x] 2.4 `tokenRefresh.test.tsx` estable (20 ejecuciones seguidas)
- [x] 2.5 `ci.yml`: `-m postgres` + `smoke-roles` con `continue-on-error`
- [x] 2.6 Commit 2 → `23fa4f7` (integrado en `main`)

### Carril 3 — Frontend (`sonnet-coder`, después del commit 1)
- [ ] 3.1 `WorkOrdersPage.tsx`: panel de firmas, identidad del cliente y acciones del técnico
- [ ] 3.2 `SignaturePad.tsx`: aviso de firma vacía
- [ ] 3.3 `CameraEvidenceCapture.tsx` (captura en vivo) + aviso en `ReviewWorkOrderModal.tsx`
- [ ] 3.4 `TechnicianDashboard.tsx` filtrado + `router.tsx` con tableros por rol
- [ ] 3.5 `CalendarPage.tsx`: "Omitir" y "Reprogramar"
- [ ] 3.6 `GlobalSearchModal.tsx` bilingüe
- [ ] 3.7 Claves i18n `es`/`en` + los dos textos fijos
- [ ] 3.8 Pruebas `qaSignatures`, `qaDashboardsByRole` y `qaCalendarSearch`
- [ ] 3.9 Expectativas de `qa_perfiles.py` + quitar `continue-on-error` en `ci.yml`
- [ ] 3.10 `haiku-runner`: `npm test`, `npm run build` y `qa_perfiles.py` 182/182, en verde
- [ ] 3.11 Commit 3 → `_______`

### Carril 4 — Documentación (`sonnet-coder`, en paralelo al 3)
- [x] 4.1 `manual-usuario.md` (firmas, §6.3, §4.2, §5, §9, §10, encabezado)
- [x] 4.2 `kpis.md`, regla 3 de `CLAUDE.md` y los dos `endpoints.md`
- [x] 4.3 `.gitignore`: `!/docs/informe/`
- [ ] 4.4 Commit 4 → `_______`

### Cierre (principal)
- [ ] 5.1 `haiku-runner`: `mypy`, `bandit`, `pip-audit`, `npm audit` y los validadores de skills
- [ ] 5.2 `/code-review` de `30523e7..HEAD` sin bloqueantes

### Fuera de los agentes
- [ ] 6.1 C-37 E2E Playwright (sesión aparte)
- [ ] 6.2 C-40 matriz de dispositivos reales
- [ ] 6.3 C-41 carga con Locust en staging
- [ ] 6.4 Envío real de correo en staging

## Reglas (velocidad y tokens)

1. **Decisiones fijadas, sin preguntar:**
   - firma del cliente en sitio, en el dispositivo del técnico, con nombre y documento;
   - firma del cliente no obligatoria;
   - el técnico no reasigna ni cancela, y no hay "devolver OT";
   - fotos en vivo, con respaldo marcado;
   - tableros por rol conectados;
   - C-45 se implementa.
2. **Paralelismo por carriles:** lo que no comparte archivos corre a la vez (`sonnet-coder` en un worktree propio).
3. **Pruebas con `haiku-runner`**, que devuelve solo los fallos. La sesión principal nunca lee la salida completa de pytest o Vitest.
4. **No explorar:** las anclas de abajo bastan. Usar `Read` con `offset`/`limit` alrededor de cada ancla; nunca leer archivos completos de más de 300 líneas. Para buscar, `grep -n`. No usar `haiku-intake` ni `opus-architect`: el diseño ya está cerrado.
5. **Pruebas nuevas en archivos nuevos** (`tests/test_qa_*.py`, `test/qa*.test.tsx`). Leer `tests/conftest.py` una vez. No leer las pruebas existentes salvo las que fallen.
6. **Cada commit deja las suites en verde.** Una migración (`0010_qa_fixes`) y una regeneración del contrato en total.
7. **A los subagentes:** solo su sección de este plan, las reglas 4 a 6 y las reglas de `CLAUDE.md` que apliquen. No la conversación.
8. **4 commits** (uno por carril) y un `/code-review` al final.

## Orden y carriles

```text
t0 ── Carril 1: Backend (principal) ───────────► commit 1 ──┬─ Carril 3: Frontend (sonnet-coder) ─► commit 3 ──┐
  └── Carril 2: Pruebas e infraestructura (sonnet-coder, worktree) ─► commit 2       └─ Carril 4: Docs (sonnet-coder) ─► commit 4 ─┴─► Cierre
```

- Los carriles 1 y 2 arrancan a la vez: el 2 no toca `app/`.
- Los carriles 3 y 4 arrancan cuando termina el 1, porque necesitan el contrato nuevo.
- El 4 escribe documentación, no código, así que no choca con el 3.

## Carril 1 — Backend (principal)

Cubre C-30, C-31, C-32, C-33, C-34, C-35, C-40 (backend), C-44, C-45 y C-46 (backend).

| Archivo | Ancla | Cambio |
|---|---|---|
| `app/enums.py` | `CalendarStatus` :43, `SignatureType` :67 | `SKIPPED`, `EXCEPTION` |
| `app/models.py` | `MaintenanceCalendar` :290, `DigitalSignature` :420, `Evidence` | `skip_reason`; `signer_name`, `signer_document`; `source`, `exif_age_minutes` (todos anulables) |
| `migrations/versions/0010_qa_fixes.py` | base `0009_kpi_indexes` | Columnas + `ALTER TYPE … ADD VALUE` (los dos enums, solo en PostgreSQL) + datos: las firmas de OT con `exceptional_close` pasan a `EXCEPTION`. No importa `app.models` |
| `app/services/images.py` | nuevo `validate_signature_png(bytes)` | Cabecera PNG, decodificable con Pillow, ≤ 512 KB y ≥ 1 píxel opaco. La usan `/approve`, `/approve-exception` y `SignatureCreate` |
| `app/schemas.py` | `MaintenanceCalendarUpdate` :577, `SignatureCreate` :726, `GlobalSearchItem` :1010 | Calendario: `status?`, `scheduled_date?`, `reason?`. Firma: data-URL validado; `signer_*` obligatorios en `CLIENT` y prohibidos en `TECHNICIAN`. Búsqueda: añadir `priority`, `status`, `urgency` y `location`, **manteniendo `subtitle`** para no romper el frontend actual |
| `app/services/work_orders.py` | `update` :294 | No revisor (sin `SUPERVISOR`, `WORKSHOP_MANAGER` ni `ADMIN` activos) ni propietario: solo sus OT; solo `ASSIGNED → IN_PROGRESS` y `notes`; lo demás → 403. Lo mismo en las actividades |
| idem | `approve_exception` :511 | La firma se guarda como `EXCEPTION` |
| idem | `add_evidences` :697, `delete_evidence` :817 | Auditar `INSERT`/`DELETE` en `evidencias`. `source` y `exif_age_minutes` (leer `DateTimeOriginal` antes de quitar el EXIF) |
| idem | `add_signature` :851 | `TECHNICIAN` y `CLIENT`: solo el técnico asignado, con la OT en `IN_PROGRESS` (403 o 409). Segunda `CLIENT` → 409. Auditar sin la imagen |
| `app/api/work_orders/router.py` | :193 | Campo de formulario opcional `source` |
| `app/services/maintenance.py` | `update_calendar_status` :271 | `COMPLETED` → 409. `SKIPPED` exige un motivo de 10 a 500 caracteres y se audita. `scheduled_date` solo en `PENDING`/`OVERDUE` sin OT abierta; fecha repetida → 409; una `OVERDUE` que pasa a fecha futura vuelve a `PENDING`; se audita. En el KPI, `SKIPPED` no es cumplida ni vencida |
| `app/services/reports.py` | `generate_report` :531 | `AUDIT_PACKAGE` sin `can_view_audit` → 403 antes de generar. Auditar `INSERT` en `reportes` |
| `app/services/search.py` | :43–63 | Rellenar los campos estructurados |

**Pruebas nuevas:** `test_qa_signatures.py`, `test_qa_technician_scope.py`, `test_qa_evidence_audit.py`, `test_qa_calendar.py`, `test_qa_reports_search.py`. Cada endpoint cubre feliz, 401, 403 por rol, 404 de otra empresa y 422. Casos del informe: T061–T063, T077, T078, T107, T160 y T161.

**Roturas previstas** (arreglar solo estas, localizándolas con `grep -n`):
- pruebas existentes que envían firmas falsas (`grep -rn '"signature":' tests`): pasarles un PNG válido mediante un fixture común en `conftest.py`;
- pruebas donde el técnico hace `PATCH` de campos ahora vetados (`grep -rn "technician.*patch\|PATCH" tests/test_work_order*.py`).

**Cierre:**
- `haiku-runner`: `pytest -q`, `ruff check app tests` y `TEST_POSTGRES_URL=… pytest -q tests/test_migrations.py`.
- `export_openapi.py --write`, y actualizar `domain.ts` y `services.ts`; después `npm run build`.
- Commit 1: `fix: QA backend fixes (C-30..C-35, C-40, C-44..C-46)`.

## Carril 2 — Pruebas e infraestructura (`sonnet-coder`, worktree; en paralelo al 1)

Cubre C-38, C-39, C-42 (excepto las expectativas) y C-43. No toca `app/`.

1. **`tests/test_concurrency_pg.py`** (`@pytest.mark.postgres`, se omite sin `TEST_POSTGRES_URL`). Con `asyncio.gather`: doble aprobación, aprobar y rechazar a la vez, dos subidas de 6 fotos, doble conversión de incidente y doble aprobación preventiva. Deben pasar sobre el código actual: el bloqueo ya existe.
2. **`tests/test_smtp_transport.py`:** un caso con `aiosmtpd` en proceso, que verifica que `services/email.py` entrega por SMTP. La lógica ya la cubre `test_password_reset.py` (17 pruebas).
3. **`backend/scripts/qa_perfiles.py`:** un guard que rechaza hosts no locales, salvo con `--i-know-this-is-disposable`.
4. **`frontend/src/test/tokenRefresh.test.tsx`:** usar `vi.useFakeTimers()` y `findBy*`. Verificar con 20 ejecuciones seguidas.
5. **`.github/workflows/ci.yml`, una sola edición:** el job de PostgreSQL ejecuta `-m postgres`, y se añade el job `smoke-roles` (SQLite temporal → `python -m app.jobs.demo` → `qa_perfiles.py`). Empieza con `continue-on-error: true` hasta el commit 3.

**Cierre:** `haiku-runner` ejecuta los archivos tocados → commit 2 `test: postgres races, smtp transport, smoke job, stable token refresh test (C-38, C-39, C-42, C-43)`. Se integra a `main` con un rebase, ya que no comparte archivos con el carril 1.

## Carril 3 — Frontend (`sonnet-coder`, después del commit 1)

Cubre la interfaz de C-30, C-36, C-40, C-44, C-45 y C-46, y las expectativas de C-42.

| Archivo | Ancla | Cambio |
|---|---|---|
| `features/maintenance/WorkOrdersPage.tsx` | :388, :1076 | Panel de firmas solo para el técnico asignado con la OT `IN_PROGRESS`. Pestañas "Mi firma" y "Firma del cliente" (nombre y documento antes del lienzo). La lista muestra "Firmado por X (doc) — registrado por Y". Sin reasignar, cancelar ni prioridad para el técnico |
| `components/forms/SignaturePad.tsx` | — | Aviso de firma vacía |
| `features/maintenance/components/CameraEvidenceCapture.tsx` | :213 | `getUserMedia` con la cámara trasera (patrón de `SelfieCapture.tsx`); sin él, `capture` y `source=FALLBACK` |
| `features/maintenance/components/ReviewWorkOrderModal.tsx` | — | Aviso si alguna foto es `FALLBACK` o `exif_age_minutes` > 1440 |
| `features/dashboard/TechnicianDashboard.tsx` | :69 | Filtrar por `technician_id === currentUserId`; cámara y firma solo en OT propias `IN_PROGRESS` |
| `app/router.tsx` | :164 | `/dashboard` según el rol: propietario/ADMIN → `DashboardPage`; jefe, supervisor, técnico, operario y cliente → su tablero |
| `features/calendar/CalendarPage.tsx` | :152 | Sin "Completada"; añadir "Omitir" (con motivo) y "Reprogramar" |
| `components/common/GlobalSearchModal.tsx` | :216 | Subtítulo con `t()` y `enumLabel` a partir de los campos estructurados |
| `lib/i18n/locales/{es,en}.json` | — | Todas las claves en un solo paso al final. Incluye los textos fijos `WorkshopLeadDashboard.tsx:121` y `ProfilePage.tsx:117` |
| `backend/scripts/qa_perfiles.py` | — | Expectativas: T061 → 403, T062 → 403, T063 → 422, T077/T078 → 403, T107 → 403, T160 → 200, T161 → 409 |
| `.github/workflows/ci.yml` | `smoke-roles` | Quitar `continue-on-error` |

**Pruebas nuevas:** `test/qaSignatures.test.tsx`, `test/qaDashboardsByRole.test.tsx`, `test/qaCalendarSearch.test.tsx`.

**Cierre:** `haiku-runner` ejecuta `npm test` (incluye `i18nCoverage`), `npm run build` y `qa_perfiles.py` contra una API local desechable (182/182) → commit 3 `feat: QA frontend fixes (C-30, C-36, C-40, C-44..C-46)`.

## Carril 4 — Documentación (`sonnet-coder`, en paralelo al 3)

Cubre C-47.

- `docs/manual-usuario.md`, en un solo pase:
  - sección "Firmas en la OT";
  - §6.3 (fotos en vivo);
  - §4.2 y §5 ("Omitir", "Reprogramar");
  - §9 (`SKIPPED`);
  - §10 (problemas nuevos);
  - encabezado con la rama `main`.
- `backend/docs/kpis.md`: `SKIPPED`.
- `CLAUDE.md`, regla 3: firmas `CLIENT` y `EXCEPTION`, alcance del técnico, preventivo solo por OT.
- `backend/docs/endpoints.md` y `frontend/docs/endpoints.md`.
- `.gitignore`: `!/docs/informe/`.

Commit 4: `docs: manual, KPIs and rules after QA fixes (C-47)`.

## Cierre (principal)

`haiku-runner`, una vez: `mypy`, `bandit`, `pip-audit`, `npm audit` y los validadores de skills de `CLAUDE.md`. Después, un `/code-review` del rango `30523e7..HEAD`.

## Fuera de los agentes

| Tarea | Quién |
|---|---|
| C-37 E2E Playwright (técnico móvil, supervisor y `axe` de contraste en modo oscuro) | Sesión aparte, después del commit 3 |
| C-40 matriz de dispositivos reales | Persona en campo |
| C-41 carga con Locust contra PostgreSQL de staging (p95 de lectura < 800 ms, p95 de 4 fotos < 3 s, 0 % de 5xx con 50 usuarios) | Persona o CI programada |
| Envío real de correo (Gmail o Workspace) | Persona en staging |

**Hecho cuando:** 4 commits en verde · `qa_perfiles.py` 182/182 · CI con `postgres` y `smoke-roles` en verde · `/code-review` sin bloqueantes.
