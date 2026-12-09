"""Daily alert digest by email (C-14, HU-008).

One email a day per user with the overdue and upcoming maintenances of their company,
in their language. The (user, day) row in `envios_alertas_correo` is written before the
email goes out and removed again if sending fails, so running the job twice, or from
two processes at once, never sends the same digest twice.
"""

import logging
from dataclasses import dataclass
from datetime import UTC, date, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.repositories.alert_emails import AlertEmailLogRepository, AlertRecipient
from app.repositories.roles import RoleRepository
from app.schemas import AlertRead
from app.services.alerts import AlertService
from app.services.email import EmailMessage, EmailSender, EmailSendError

logger = logging.getLogger(__name__)

_TEXTS: dict[str, dict[str, str]] = {
    "es": {
        "subject": "SmartMaintenance: {overdue} mantenimientos vencidos y {upcoming} próximos",
        "greeting": "Hola {name}:",
        "intro": "Este es el resumen de mantenimientos de tu empresa al {day}.",
        "overdue": "Vencidos",
        "upcoming": "Próximos (7 días)",
        "none": "Ninguno.",
        "footer": "Puedes desactivar estos correos en tu perfil de SmartMaintenance.",
    },
    "en": {
        "subject": "SmartMaintenance: {overdue} overdue and {upcoming} upcoming maintenances",
        "greeting": "Hi {name},",
        "intro": "This is your company's maintenance summary as of {day}.",
        "overdue": "Overdue",
        "upcoming": "Upcoming (7 days)",
        "none": "None.",
        "footer": "You can turn these emails off in your SmartMaintenance profile.",
    },
}


@dataclass
class DigestSummary:
    """What one run did."""

    sent: int = 0
    failed: int = 0
    already_sent: int = 0
    skipped_by_limit: int = 0


def render_digest(recipient: AlertRecipient, alerts: list[AlertRead], day: date) -> EmailMessage:
    """Plain-text digest in the recipient's language (Spanish by default)."""
    texts = _TEXTS.get(recipient.language, _TEXTS["es"])
    overdue = sorted((a for a in alerts if a.type == "OVERDUE"), key=lambda a: a.scheduled_date)
    upcoming = sorted((a for a in alerts if a.type != "OVERDUE"), key=lambda a: a.scheduled_date)

    def section(title: str, items: list[AlertRead]) -> list[str]:
        lines = [f"{title}:"]
        lines += [f"- {a.equipment_code} ({a.equipment_name}): {a.scheduled_date.isoformat()}" for a in items]
        return lines if items else [*lines, texts["none"]]

    body = [
        texts["greeting"].format(name=recipient.first_name),
        "",
        texts["intro"].format(day=day.isoformat()),
        "",
        *section(texts["overdue"], overdue),
        "",
        *section(texts["upcoming"], upcoming),
        "",
        texts["footer"],
    ]
    subject = texts["subject"].format(overdue=len(overdue), upcoming=len(upcoming))
    return EmailMessage(to=recipient.email, subject=subject, text="\n".join(body))


class DailyAlertDigest:
    """Sends the digest of one day to every recipient who has not received it yet."""

    def __init__(self, session: AsyncSession, sender: EmailSender, daily_limit: int = 450) -> None:
        self.session = session
        self.sender = sender
        self.daily_limit = daily_limit
        self.logs = AlertEmailLogRepository(session)
        self.roles = RoleRepository(session)
        self.alerts = AlertService(session)

    async def _reads_maintenance(self, recipient: AlertRecipient) -> bool:
        """Same rule as GET /alerts: the owner, or a role with MAINTENANCE:read."""
        if recipient.is_owner:
            return True
        permissions = await self.roles.get_user_permissions(recipient.id)
        return bool(permissions.get("MAINTENANCE", {}).get("read", False))

    async def run(self, today: date | None = None) -> DigestSummary:
        """Send the digest of `today` (UTC today by default)."""
        day = today or datetime.now(UTC).date()
        summary = DigestSummary()
        used = await self.logs.count_on(day)
        done = await self.logs.user_ids_on(day)
        recipients = await self.logs.recipients()
        by_company: dict[int, list[AlertRead]] = {}

        for recipient in recipients:
            if recipient.id in done:
                summary.already_sent += 1
                continue
            if not await self._reads_maintenance(recipient):
                continue
            if recipient.company_id not in by_company:
                by_company[recipient.company_id] = await self.alerts.for_company(recipient.company_id, day)
            alerts = by_company[recipient.company_id]
            if not alerts:
                continue
            if used >= self.daily_limit:
                summary.skipped_by_limit += 1
                continue

            message = render_digest(recipient, alerts, day)
            try:
                await self.logs.claim(recipient, day, len(alerts))
            except IntegrityError:
                # Another process sent it meanwhile.
                await self.session.rollback()
                summary.already_sent += 1
                continue
            try:
                await self.sender.send(message)
            except EmailSendError:
                await self.session.rollback()
                logger.warning("alert digest not sent to user %s; it will be retried", recipient.id)
                summary.failed += 1
                continue
            await self.session.commit()
            used += 1
            summary.sent += 1

        if summary.skipped_by_limit:
            logger.warning(
                "alert digest: daily limit of %s reached, %s left for the next run",
                self.daily_limit,
                summary.skipped_by_limit,
            )
        return summary
