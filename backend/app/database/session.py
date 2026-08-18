"""Asynchronous SQLAlchemy session management."""

from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings
from app.models import DATABASE_SCHEMA

database_url = get_settings().database_url
engine = create_async_engine(
    database_url,
    pool_pre_ping=True,
    execution_options={"schema_translate_map": {DATABASE_SCHEMA: None}}
    if database_url.startswith("sqlite")
    else {},
)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncGenerator[AsyncSession]:
    """Yield a database session and ensure it is closed afterwards."""
    async with SessionLocal() as session:
        yield session
