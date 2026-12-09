"""Data access for the daily alert email log (C-14)."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AlertEmailLog, User


@dataclass(frozen=True)
class AlertRecipient:
    """Plain copy of a recipient, safe to use after a rollback."""

    id: int
    company_id: int
    email: str
    first_name: str
    language: str
    is_owner: bool


class AlertEmailLogRepository:
    """Who received the digest on which day."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def recipients(self) -> Sequence[AlertRecipient]:
        """Active users who keep the alert emails on, grouped by company."""
        rows = await self.session.execute(
            select(User.id, User.company_id, User.email, User.first_name, User.language, User.is_owner)
            .where(User.active.is_(True), User.email_alerts.is_(True))
            .order_by(User.company_id, User.id)
        )
        return [AlertRecipient(*row) for row in rows.all()]

    async def count_on(self, day: date) -> int:
        """Emails already sent on `day` (all companies: the SMTP account limit is global)."""
        return int(
            await self.session.scalar(select(func.count(AlertEmailLog.id)).where(AlertEmailLog.sent_on == day))
            or 0
        )

    async def user_ids_on(self, day: date) -> set[int]:
        """Users who already received the digest of `day`."""
        rows = await self.session.scalars(select(AlertEmailLog.user_id).where(AlertEmailLog.sent_on == day))
        return set(rows.all())

    async def claim(self, recipient: AlertRecipient, day: date, items: int) -> None:
        """Insert the log row; the unique (user, day) constraint stops a second sender."""
        self.session.add(
            AlertEmailLog(company_id=recipient.company_id, user_id=recipient.id, sent_on=day, items=items)
        )
        await self.session.flush()
