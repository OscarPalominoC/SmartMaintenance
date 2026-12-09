# syntax=docker/dockerfile:1
# SmartMaintenance Lite: two images from one Dockerfile.
#   target frontend: the React build served by nginx (port 5173 in the container).
#   target backend:  the FastAPI API (port 8000 in the container).
# docker-compose.yml builds both.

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

# ---------- Stage 2: frontend (nginx) ----------
FROM nginx:1.27-alpine AS frontend
ARG PUBLIC_BASE_PATH=/
ENV PUBLIC_BASE_PATH=${PUBLIC_BASE_PATH}
# The base path is fixed at build time, like the SPA build itself.
COPY deploy/frontend/nginx.conf.template /tmp/default.conf.template
RUN sed "s|__BASE__|${PUBLIC_BASE_PATH}|g" /tmp/default.conf.template > /etc/nginx/conf.d/default.conf \
    && rm /tmp/default.conf.template \
    && nginx -t
# Files live under the base path, so the URL path and the file path match.
COPY --from=frontend-build /build/dist /usr/share/nginx/html${PUBLIC_BASE_PATH}
EXPOSE 5173
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -qO- http://127.0.0.1:5173/healthz > /dev/null || exit 1

# ---------- Stage 3: backend (API) ----------
FROM python:3.13-slim AS backend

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

# Code is root-owned (read-only for appuser); only /app/exports and /app/evidence are writable.
COPY backend/app ./app
# Alembic migrations (C-19): applied on every start, before the app.
COPY backend/alembic.ini ./
COPY backend/migrations ./migrations
RUN mkdir -p /app/exports /app/evidence && chown appuser:appgroup /app/exports /app/evidence

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD python -c "import sys, urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health/live', timeout=4).status == 200 else 1)"

# Migrations first (the app refuses an outdated schema), then the server.
# --proxy-headers only trusts X-Forwarded-* from FORWARDED_ALLOW_IPS (read by uvicorn from the env).
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers"]
