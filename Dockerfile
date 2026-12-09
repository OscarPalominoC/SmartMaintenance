# syntax=docker/dockerfile:1
# SmartMaintenance Lite: single application image (ADR-010).
# Stage 1 builds the React SPA; stage 2 runs FastAPI, which serves the API and the SPA.

# ---------- Stage 1: frontend build ----------
FROM node:22-alpine AS frontend-build
WORKDIR /build

# package-lock.json is optional (currently git-ignored): npm ci when present, npm install otherwise.
COPY frontend/package.json frontend/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

COPY frontend/ ./
# Public sub-path for reverse-proxy deployments, e.g. /smartmaintenance/ (root by default).
ARG PUBLIC_BASE_PATH=/
ENV PUBLIC_BASE_PATH=${PUBLIC_BASE_PATH}
RUN npm run build

# ---------- Stage 2: runtime ----------
FROM python:3.13-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    FORWARDED_ALLOW_IPS=127.0.0.1

# Unprivileged runtime user (no root at runtime).
RUN addgroup --system appgroup \
    && adduser --system --ingroup appgroup --no-create-home appuser

WORKDIR /app

COPY backend/requirements.txt ./
RUN pip install -r requirements.txt

# Code and SPA stay root-owned (read-only for appuser); only /app/exports and /app/evidence are writable.
COPY backend/app ./app
# Alembic migrations (C-19): applied on every start, before the app.
COPY backend/alembic.ini ./
COPY backend/migrations ./migrations
COPY --from=frontend-build /build/dist ./static
RUN mkdir -p /app/exports /app/evidence && chown appuser:appgroup /app/exports /app/evidence

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD python -c "import sys, urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health/live', timeout=4).status == 200 else 1)"

# Migrations first (the app refuses an outdated schema), then the server.
# --proxy-headers only trusts X-Forwarded-* from FORWARDED_ALLOW_IPS (read by uvicorn from the env).
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers"]
