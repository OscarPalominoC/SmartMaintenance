"""Serve the compiled React SPA from FastAPI (single-image deployment, ADR-010)."""

from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, Response
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.problems import http_problem_handler

# First path segments owned by the backend: never answered with SPA files.
_BACKEND_SEGMENTS = frozenset({"api", "docs", "redoc", "openapi.json", "health"})

# Vite emits content-hashed file names under assets/: safe to cache forever.
_IMMUTABLE_CACHE = {"Cache-Control": "public, max-age=31536000, immutable"}
_NO_CACHE = {"Cache-Control": "no-cache"}


def register_spa(app: FastAPI, static_dir: Path) -> None:
    """
    Serve the SPA build as a fallback for requests that match no API route.

    Implemented as a 404 exception handler instead of a catch-all route, so the
    normal routing keeps all its behaviour (405 for wrong methods, 307
    ``redirect_slashes`` for every method, endpoint-raised 404 details). Only
    GET/HEAD requests outside backend paths are answered with build files or
    ``index.html``. Does nothing when the build is absent (local development
    with the Vite dev server).

    Args:
        app: FastAPI application.
        static_dir: Directory containing the Vite build (index.html + assets/).
    """
    root = static_dir.resolve()
    index_file = root / "index.html"
    if not index_file.is_file():
        return

    def resolve_spa_file(route_path: str) -> FileResponse | None:
        """Return the build file or index.html for an SPA path, or None."""
        relative = route_path.lstrip("/")
        if relative.split("/", 1)[0] in _BACKEND_SEGMENTS:
            return None
        if relative:
            candidate = (root / relative).resolve()
            # Anti path-traversal: only files strictly inside the build directory.
            if candidate.is_relative_to(root) and candidate.is_file():
                if candidate == index_file:
                    headers: dict[str, str] | None = _NO_CACHE
                elif relative.startswith("assets/"):
                    headers = _IMMUTABLE_CACHE
                else:
                    headers = None
                return FileResponse(candidate, headers=headers)
            last_segment = relative.rsplit("/", 1)[-1]
            if relative.startswith("assets/") or "." in last_segment:
                # Missing files (bundles, favicon.ico, robots.txt...) must 404, not
                # return HTML; client-side routes have no file extension.
                return None
        return FileResponse(index_file, headers=_NO_CACHE)

    @app.exception_handler(StarletteHTTPException)
    async def spa_or_http_exception(request: Request, exc: StarletteHTTPException) -> Response:
        """Serve the SPA for unmatched GET/HEAD routes; defer everything else."""
        # "endpoint" is only set when a route matched: endpoint-raised 404s keep their detail.
        unmatched = exc.status_code == 404 and "endpoint" not in request.scope
        if unmatched and request.method in {"GET", "HEAD"}:
            route_path = request.url.path
            root_path = request.scope.get("root_path", "")
            # Strip ROOT_PATH only on a segment boundary (/sm must not cut /smart-...).
            if root_path and (
                route_path == root_path or route_path.startswith(root_path + "/")
            ):
                route_path = route_path[len(root_path) :]
            spa_response = resolve_spa_file(route_path)
            if spa_response is not None:
                return spa_response
        # Keep RFC 7807 errors (C-10): this handler replaces the one for HTTPException.
        return await http_problem_handler(request, exc)
