"""Runtime settings."""

from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND_ROOT = Path(__file__).resolve().parents[2]

_DEFAULT_CORS_ORIGINS = (
    "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173"
)


class Settings(BaseSettings):
    """Configuration loaded from environment variables or a local .env file."""

    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/smartmaintenance"
    jwt_secret_key: str = "development-secret-change-me-32ch"
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 30
    jwt_refresh_token_expire_days: int = 7

    # Deployment (C-20): comma-separated origins, reverse-proxy sub-path and SPA build.
    cors_origins: str = _DEFAULT_CORS_ORIGINS
    root_path: str = ""
    static_dir: Path = Path(__file__).resolve().parents[2] / "static"
    # Generated report files (PDF/XLSX/CSV). Docker mounts a volume here; never in git.
    exports_dir: Path = _BACKEND_ROOT / "exports"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @field_validator("exports_dir", mode="before")
    @classmethod
    def _anchor_exports_dir(cls, value: object) -> Path:
        """Resolve a relative EXPORTS_DIR against the backend root; empty means the default."""
        raw = str(value).strip() if value is not None else ""
        if not raw:
            return _BACKEND_ROOT / "exports"
        path = Path(raw)
        return path if path.is_absolute() else _BACKEND_ROOT / path

    @field_validator("root_path")
    @classmethod
    def _normalize_root_path(cls, value: str) -> str:
        """Normalize to '' or '/segment' (leading slash, no trailing slash)."""
        value = value.strip().strip("/")
        return f"/{value}" if value else ""

    @property
    def cors_origin_list(self) -> list[str]:
        """
        Return CORS origins as a clean list.

        The wildcard "*" is discarded: combined with allow_credentials=True it
        would let any site make authenticated cross-origin requests.
        """
        origins = (origin.strip().rstrip("/") for origin in self.cors_origins.split(","))
        return [origin for origin in origins if origin and origin != "*"]


@lru_cache
def get_settings() -> Settings:
    """Return the singleton application settings."""
    return Settings()
