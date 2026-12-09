"""C-18: per-environment settings and secret validation at startup."""

from pathlib import Path

import pytest
from pydantic import ValidationError

from app.core.config import Settings

STRONG_SECRET = "q8V3nZp1Lr6Tb0Wy4Ks9Hd2Mf7Jc5Xa-Ue1Gi3Ov"  # 42 chars, not a placeholder
PROD_DB = "postgresql+asyncpg://sm:strongpass@db:5432/smartmaintenance"


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """Settings must be judged on the explicit arguments only (no .env, no process env)."""
    for name in Settings.model_fields:
        monkeypatch.delenv(name.upper(), raising=False)


def _settings(**values: object) -> Settings:
    return Settings(_env_file=None, **values)  # type: ignore[call-arg]


def test_development_is_the_default_and_accepts_the_dev_secret() -> None:
    settings = _settings()
    assert settings.environment == "development"
    assert settings.is_production is False


def test_production_without_a_secret_fails() -> None:
    with pytest.raises(ValidationError, match="JWT_SECRET_KEY"):
        _settings(environment="production", database_url=PROD_DB)


def test_production_with_a_short_secret_fails() -> None:
    with pytest.raises(ValidationError, match="32"):
        _settings(environment="production", database_url=PROD_DB, jwt_secret_key="x" * 31)


@pytest.mark.parametrize(
    "placeholder",
    [
        "change-me-to-a-long-random-secret-of-at-least-32-chars",
        "change-this-in-production-to-a-long-random-secret",
    ],
)
def test_production_rejects_the_example_placeholders(placeholder: str) -> None:
    with pytest.raises(ValidationError, match="JWT_SECRET_KEY"):
        _settings(environment="production", database_url=PROD_DB, jwt_secret_key=placeholder)


def test_production_requires_an_explicit_database_url() -> None:
    with pytest.raises(ValidationError, match="DATABASE_URL"):
        _settings(environment="production", jwt_secret_key=STRONG_SECRET)


def test_production_with_a_strong_secret_starts() -> None:
    settings = _settings(environment="production", database_url=PROD_DB, jwt_secret_key=STRONG_SECRET)
    assert settings.is_production is True


def test_the_environment_is_read_from_the_process_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("JWT_SECRET_KEY", "short")
    monkeypatch.setenv("DATABASE_URL", PROD_DB)
    with pytest.raises(ValidationError):
        _settings()


def test_an_unknown_environment_is_rejected() -> None:
    with pytest.raises(ValidationError):
        _settings(environment="prod")


def test_cors_origins_never_include_the_wildcard() -> None:
    settings = _settings(cors_origins="https://app.example.com/, *, ")
    assert settings.cors_origin_list == ["https://app.example.com"]


def test_evidence_dir_is_anchored_like_exports_dir() -> None:
    settings = _settings(evidence_dir="data/evidence")
    assert settings.evidence_dir.is_absolute()
    assert settings.evidence_dir.parts[-2:] == ("data", "evidence")
    assert _settings().evidence_dir.name == "evidence"


def test_smtp_is_configurable_and_disabled_by_default() -> None:
    assert _settings().smtp_host == ""
    settings = _settings(smtp_host="smtp.gmail.com", smtp_port=587, smtp_user="a@b.co", smtp_from="a@b.co")
    assert (settings.smtp_host, settings.smtp_port, settings.smtp_use_tls) == ("smtp.gmail.com", 587, True)


def test_env_examples_document_every_setting() -> None:
    """DoD: no environment value only in code; the examples list every variable."""
    backend_example = (Path(__file__).resolve().parents[1] / ".env.example").read_text(encoding="utf-8")
    for field in Settings.model_fields:
        if field == "static_dir":
            continue  # fixed by the Docker image layout
        assert f"{field.upper()}=" in backend_example, field
    frontend_example = Path(__file__).resolve().parents[2] / "frontend" / ".env.example"
    assert "VITE_API_URL=" in frontend_example.read_text(encoding="utf-8")


@pytest.mark.parametrize(
    "url",
    [
        "postgresql+asyncpg://smartmaintenance:change-me-strong-db-password@db:5432/smartmaintenance",
        "postgresql+asyncpg://sm:short@db:5432/smartmaintenance",
        "postgresql+asyncpg://sm@db:5432/smartmaintenance?password=postgres",
        "postgresql+asyncpg://postgres:postgres@db:5432/smartmaintenance",
        "postgresql+asyncpg://sm:Password@db:5432/smartmaintenance",
        "postgresql+asyncpg://sm:smartmaintenance@db:5432/smartmaintenance",
    ],
)
def test_production_rejects_a_placeholder_or_weak_database_password(url: str) -> None:
    with pytest.raises(ValidationError, match="database password"):
        _settings(environment="production", database_url=url, jwt_secret_key=STRONG_SECRET)


def test_staging_is_hardened_like_production() -> None:
    with pytest.raises(ValidationError, match="JWT_SECRET_KEY"):
        _settings(environment="staging", database_url=PROD_DB)
    assert _settings(environment="staging", database_url=PROD_DB, jwt_secret_key=STRONG_SECRET).is_production


def test_the_startup_error_never_echoes_the_secret() -> None:
    almost = "s3cr3t-value-that-must-not-leak"  # 31 chars
    with pytest.raises(ValidationError) as info:
        _settings(environment="production", database_url=PROD_DB, jwt_secret_key=almost)
    assert almost not in str(info.value)
    assert "strongpass" not in str(info.value)


def test_a_malformed_database_url_is_a_validation_error() -> None:
    with pytest.raises(ValidationError, match="DATABASE_URL"):
        _settings(environment="production", database_url="postgres//bad", jwt_secret_key=STRONG_SECRET)


def test_credentials_from_outside_the_url_are_accepted() -> None:
    """PGPASSWORD, .pgpass or peer auth: no password in the URL is not a weak password."""
    settings = _settings(
        environment="production", database_url="postgresql+asyncpg://sm@db:5432/sm", jwt_secret_key=STRONG_SECRET
    )
    assert settings.is_production


def test_production_refuses_sqlite() -> None:
    with pytest.raises(ValidationError, match="SQLite"):
        _settings(environment="production", database_url="sqlite+aiosqlite:///./prod.db", jwt_secret_key=STRONG_SECRET)


def test_a_password_with_url_characters_must_be_encoded() -> None:
    with pytest.raises(ValidationError, match="URL-encoded"):
        _settings(
            environment="production",
            database_url="postgresql+asyncpg://sm:Str0ng@Pass#2026@db:5432/sm",
            jwt_secret_key=STRONG_SECRET,
        )


def test_only_hmac_jwt_algorithms_are_accepted() -> None:
    with pytest.raises(ValidationError):
        _settings(jwt_algorithm="RS256")
    assert _settings(jwt_algorithm="HS512").jwt_algorithm == "HS512"



def test_environment_and_algorithm_are_case_insensitive() -> None:
    settings = _settings(environment="Development", jwt_algorithm="hs384")
    assert (settings.environment, settings.jwt_algorithm) == ("development", "HS384")


def test_a_repeated_password_query_parameter_is_still_checked() -> None:
    with pytest.raises(ValidationError, match="database password"):
        _settings(
            environment="production",
            database_url="postgresql+asyncpg://sm@db/sm?password=postgres&password=postgres",
            jwt_secret_key=STRONG_SECRET,
        )
