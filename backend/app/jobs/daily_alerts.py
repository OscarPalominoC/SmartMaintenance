"""Daily alert digest job (C-14).

Run it from cron (e.g. every day at 06:00 UTC):

    python -m app.jobs.daily_alerts

or set ALERT_EMAIL_HOUR_UTC and the app runs it itself at that hour. Both are safe to
combine and to repeat: each user gets the digest of a day only once.
"""

import asyncio
import logging
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from app.core.config import Settings, get_settings
from app.database.session import SessionLocal
from app.services.email import EmailSender, get_email_sender
from app.services.email_alerts import DailyAlertDigest, DigestSummary

logger = logging.getLogger(__name__)


def seconds_until(hour_utc: int, now: datetime | None = None) -> float:
    """Seconds from `now` to the next `hour_utc`:00 UTC (a full day when it is exactly now)."""
    now = now or datetime.now(UTC)
    target = now.replace(hour=hour_utc, minute=0, second=0, microsecond=0)
    if target <= now:
        target += timedelta(days=1)
    return (target - now).total_seconds()


async def run_once(sender: EmailSender | None = None) -> DigestSummary:
    """Send today's digest with its own session."""
    settings = get_settings()
    async with SessionLocal() as session:
        digest = DailyAlertDigest(
            session, sender or get_email_sender(settings), daily_limit=settings.alert_email_daily_limit
        )
        summary = await digest.run()
    logger.info("alert digest: %s", summary)
    return summary


async def _run_safely() -> None:
    try:
        await run_once()
    except Exception:
        logger.exception("alert digest run failed")


async def _loop(hour_utc: int, clock: Callable[[], datetime] = lambda: datetime.now(UTC)) -> None:
    # A start at or after the hour runs at once: it covers a restart that missed today's
    # run and sends nothing twice. A start before the hour waits for it.
    if clock().hour >= hour_utc:
        await _run_safely()
    while True:
        await asyncio.sleep(seconds_until(hour_utc, clock()))
        await _run_safely()


def start_scheduler(settings: Settings | None = None) -> "asyncio.Task[None] | None":
    """Start the in-process daily run when ALERT_EMAIL_HOUR_UTC is set."""
    settings = settings or get_settings()
    if settings.alert_email_hour_utc is None:
        return None
    return asyncio.create_task(_loop(settings.alert_email_hour_utc), name="daily-alert-digest")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(run_once())
