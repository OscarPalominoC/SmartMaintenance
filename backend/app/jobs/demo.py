"""Create or restore the public demo tenant.

    docker compose exec backend python -m app.jobs.demo

Needs DEMO_PASSWORD. Safe to repeat (e.g. from cron every night): it never drops data
and never touches other companies; it only puts the demo logins back to the published
password and creates the demo company the first time.
"""

import asyncio
import logging
import sys

from app.core.config import get_settings
from app.database.session import SessionLocal
from app.services.demo import DEMO_ACCOUNTS, DemoService

logger = logging.getLogger(__name__)


async def _ensure(password: str) -> bool:
    async with SessionLocal() as session:
        return await DemoService(session).ensure(password)


def main() -> int:
    """Run the demo setup; returns the process exit code."""
    password = get_settings().demo_password
    if not password:
        logger.error("DEMO_PASSWORD is not set: the demo stays disabled")
        return 1
    created = asyncio.run(_ensure(password))
    logger.info(
        "Demo %s: %s", "created" if created else "restored", ", ".join(a.email for a in DEMO_ACCOUNTS)
    )
    return 0


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    sys.exit(main())
