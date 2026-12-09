"""Database reachability check used by the readiness probe."""

import asyncio

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession


async def database_is_ready(session: AsyncSession, timeout_seconds: float = 2.0) -> bool:
    """
    Run a trivial query to confirm the database answers in time.

    Args:
        session: Active database session.
        timeout_seconds: Maximum wait; a hung database counts as not ready.

    Returns:
        True when the database responds within the timeout, False otherwise.
    """
    try:
        await asyncio.wait_for(session.execute(text("SELECT 1")), timeout=timeout_seconds)
    except (SQLAlchemyError, OSError, TimeoutError):
        return False
    return True
