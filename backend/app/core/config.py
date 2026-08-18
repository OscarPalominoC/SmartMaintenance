"""Runtime settings."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Configuration loaded from environment variables or a local .env file."""

    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/smartmaintenance"
    jwt_secret_key: str = "development-secret-change-me-32ch"
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 30
    jwt_refresh_token_expire_days: int = 7

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


@lru_cache
def get_settings() -> Settings:
    """Return the singleton application settings."""
    return Settings()
