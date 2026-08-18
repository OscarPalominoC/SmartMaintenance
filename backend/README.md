# SmartMaintenance Lite API

Backend multiempresa para la gestión de mantenimiento, construido con FastAPI, SQLAlchemy async y JWT.

## Inicio rápido

1. Copia `.env.example` a `.env` y configura PostgreSQL 17. La aplicación no crea tablas automáticamente en producción.
2. Instala las dependencias: `venv\\Scripts\\python -m pip install -r requirements.txt`.
3. Ejecuta: `venv\\Scripts\\uvicorn app.main:app --reload`.
4. Abre `http://127.0.0.1:8000/docs`.

La primera llamada a `POST /api/v1/auth/register` crea la empresa, seis roles del sistema y asigna `OWNER` y `ADMIN` al usuario propietario.

`DECOMMISSIONED` es un estado válido y persistente de equipo; se actualiza mediante `PATCH /api/v1/equipment/{equipment_id}` con `{"status": "DECOMMISSIONED"}`.

Para ejecutar la base de datos y la API en contenedores, configura contraseñas seguras y usa `docker compose up --build`.

## Verificación

```powershell
venv\\Scripts\\ruff check app tests
venv\\Scripts\\python -m pytest -q
```
