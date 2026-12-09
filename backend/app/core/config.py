"""Runtime settings."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, ValidationInfo, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError

_BACKEND_ROOT = Path(__file__).resolve().parents[2]

# Development-only defaults: production refuses to start with any of them (C-18).
_DEV_DATABASE_URL = "postgresql+asyncpg://postgres:postgres@localhost:5432/smartmaintenance"
_DEV_JWT_SECRET = "development-secret-change-me-32ch"
_MIN_SECRET_LENGTH = 32
_MIN_DB_PASSWORD_LENGTH = 8
# Well-known default database passwords (compared case-insensitively).
_WEAK_DB_PASSWORDS = frozenset({"postgres", "password", "smartmaintenance", "12345678", "admin123"})
# Markers of the placeholder values shipped in the .env.example files.
_PLACEHOLDER_MARKERS = ("change-me", "change-this", "development-secret")

_DEFAULT_CORS_ORIGINS = (
    "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173"
)


class Settings(BaseSettings):
    """Configuration loaded from environment variables or a local .env file."""

    # development | test | staging | production. Staging and production validate
    # secrets at startup.
    environment: Literal["development", "test", "staging", "production"] = "development"

    database_url: str = _DEV_DATABASE_URL
    jwt_secret_key: str = _DEV_JWT_SECRET
    # HMAC only: the app signs and verifies with one shared JWT_SECRET_KEY.
    jwt_algorithm: Literal["HS256", "HS384", "HS512"] = "HS256"
    jwt_access_token_expire_minutes: int = 30
    jwt_refresh_token_expire_days: int = 7

    # Deployment (C-20): comma-separated origins, reverse-proxy sub-path and SPA build.
    cors_origins: str = _DEFAULT_CORS_ORIGINS
    root_path: str = ""
    static_dir: Path = Path(__file__).resolve().parents[2] / "static"
    # Generated report files (PDF/XLSX/CSV). Docker mounts a volume here; never in git.
    exports_dir: Path = _BACKEND_ROOT / "exports"
    # Evidence photos: used from C-15. Outside the web root; Docker mounts a volume here.
    evidence_dir: Path = _BACKEND_ROOT / "evidence"
    # Evidence photos (C-15): size limit of each original, and the stored WebP rendition.
    evidence_max_bytes: int = Field(default=10 * 1024 * 1024, gt=0)
    image_max_side: int = Field(default=1600, ge=320, le=8000)
    webp_quality: int = Field(default=75, ge=1, le=100)

    # Outgoing email: used from C-14. An empty SMTP_HOST disables sending.
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_use_tls: bool = True
    # Public address of the web app, for links in emails (C-13), e.g.
    # https://example.com/smartmaintenance. Recovery links point to <url>/reset-password.
    public_app_url: str = "http://localhost:3000"
    # Daily alert digest (C-14): at most this many emails a day (Gmail allows about 500),
    # and the UTC hour at which the app sends it. Unset: run `python -m app.jobs.daily_alerts`
    # from cron instead.
    alert_email_daily_limit: int = Field(default=450, ge=1)
    alert_email_hour_utc: int | None = Field(default=None, ge=0, le=23)

    # Public demo tenant: empty disables it. When set, `python -m app.jobs.demo` creates or
    # restores the demo accounts with this password and the login page shows them.
    demo_password: str = ""

    # hide_input_in_errors: a startup error must never print the secrets it rejects.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

    @field_validator("demo_password")
    @classmethod
    def _demo_password_is_usable(cls, value: str) -> str:
        """The published demo password still meets the sign-in minimum (8 characters)."""
        if value and len(value.strip()) < 8:
            raise ValueError("DEMO_PASSWORD needs at least 8 characters, or leave it empty")
        return value

    @field_validator("alert_email_hour_utc", mode="before")
    @classmethod
    def _empty_hour_is_none(cls, value: object) -> object:
        """ALERT_EMAIL_HOUR_UTC= (empty, as docker compose passes it) disables the scheduler."""
        return None if isinstance(value, str) and not value.strip() else value

    @field_validator("environment", mode="before")
    @classmethod
    def _lower_environment(cls, value: object) -> object:
        """ENVIRONMENT=Production is accepted as production."""
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("jwt_algorithm", mode="before")
    @classmethod
    def _upper_algorithm(cls, value: object) -> object:
        """JWT_ALGORITHM=hs256 is accepted as HS256."""
        return value.strip().upper() if isinstance(value, str) else value

    @field_validator("exports_dir", "evidence_dir", mode="before")
    @classmethod
    def _anchor_data_dir(cls, value: object, info: ValidationInfo) -> Path:
        """Resolve a relative data directory against the backend root; empty means the default."""
        raw = str(value).strip() if value is not None else ""
        if not raw:
            return _BACKEND_ROOT / ("exports" if info.field_name == "exports_dir" else "evidence")
        path = Path(raw)
        return path if path.is_absolute() else _BACKEND_ROOT / path

    @model_validator(mode="after")
    def _require_production_secrets(self) -> "Settings":
        """In production, refuse development defaults and weak or placeholder secrets."""
        if not self.is_production:
            return self
        secret = self.jwt_secret_key
        if any(marker in secret.lower() for marker in _PLACEHOLDER_MARKERS):
            raise ValueError("JWT_SECRET_KEY must be set to a random secret in production")
        if len(secret) < _MIN_SECRET_LENGTH:
            raise ValueError(f"JWT_SECRET_KEY must have at least {_MIN_SECRET_LENGTH} characters in production")
        if self.database_url == _DEV_DATABASE_URL:
            raise ValueError("DATABASE_URL must be set explicitly in production")
        self._check_production_database_url()
        return self

    def _check_production_database_url(self) -> None:
        """Reject SQLite, malformed URLs and weak passwords written into the URL."""
        authority = self.database_url.split("://", 1)[-1].split("/", 1)[0]
        if authority.count("@") > 1 or "#" in authority:
            raise ValueError("DATABASE_URL: special characters in the password must be URL-encoded")
        try:
            url = make_url(self.database_url)
        except ArgumentError:
            raise ValueError(
                "DATABASE_URL is not a valid database URL (special characters must be URL-encoded)"
            ) from None
        if url.drivername.startswith("sqlite"):
            raise ValueError("DATABASE_URL: SQLite is for development and tests, not production")
        raw_password = url.password or url.query.get("password")
        if isinstance(raw_password, tuple):
            raw_password = raw_password[-1] if raw_password else None  # the driver uses the last one
        if raw_password is None:
            return  # credentials from PGPASSWORD, .pgpass or peer/IAM auth
        password = str(raw_password).lower()
        if (
            len(password) < _MIN_DB_PASSWORD_LENGTH
            or password in _WEAK_DB_PASSWORDS
            or any(marker in password for marker in _PLACEHOLDER_MARKERS)
        ):
            raise ValueError("DATABASE_URL: the database password is too short, well known or an example value")

    @property
    def is_production(self) -> bool:
        """True for the hardened environments (staging and production)."""
        return self.environment in ("staging", "production")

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
