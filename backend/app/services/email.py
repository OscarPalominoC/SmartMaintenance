"""Outgoing email (C-14): one interface, an SMTP implementation and an in-memory one for tests.

SMTP is meant for Gmail / Google Workspace with an app password (smtp.gmail.com:587,
STARTTLS). An empty SMTP_HOST disables sending: the null sender only logs.
"""

import asyncio
import logging
import smtplib
import ssl
from dataclasses import dataclass, field
from email.message import EmailMessage as MimeMessage
from email.utils import make_msgid
from typing import Protocol

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)

SMTP_TIMEOUT_SECONDS = 30


class EmailSendError(RuntimeError):
    """The message could not be handed to the mail server; it may be retried later."""


@dataclass(frozen=True)
class EmailMessage:
    """A plain-text email to one recipient."""

    to: str
    subject: str
    text: str

    def __post_init__(self) -> None:
        # Header injection: a recipient or subject must never carry a line break.
        for name in ("to", "subject"):
            value = getattr(self, name)
            if "\r" in value or "\n" in value:
                raise ValueError(f"line breaks are not allowed in the email {name}")


class EmailSender(Protocol):
    """Anything that delivers an EmailMessage or raises EmailSendError."""

    async def send(self, message: EmailMessage) -> None: ...


@dataclass
class InMemoryEmailSender:
    """Keeps every message in `sent`: for tests and local development."""

    sent: list[EmailMessage] = field(default_factory=list)

    async def send(self, message: EmailMessage) -> None:
        self.sent.append(message)


class NullEmailSender:
    """Used when SMTP is not configured: nothing leaves the server."""

    async def send(self, message: EmailMessage) -> None:
        logger.info("email disabled (SMTP_HOST is empty): not sending %r", message.subject)


class SmtpEmailSender:
    """SMTP with STARTTLS and login; the blocking client runs in a worker thread."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def _mime(self, message: EmailMessage) -> MimeMessage:
        mime = MimeMessage()
        mime["From"] = self.settings.smtp_from or self.settings.smtp_user
        mime["To"] = message.to
        mime["Subject"] = message.subject
        mime["Message-ID"] = make_msgid(domain="smartmaintenance")
        mime.set_content(message.text)
        return mime

    def _send_blocking(self, message: EmailMessage) -> None:
        settings = self.settings
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=SMTP_TIMEOUT_SECONDS) as smtp:
            if settings.smtp_use_tls:
                smtp.starttls(context=ssl.create_default_context())
            if settings.smtp_user:
                smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.send_message(self._mime(message))

    async def send(self, message: EmailMessage) -> None:
        try:
            await asyncio.to_thread(self._send_blocking, message)
        except (smtplib.SMTPException, OSError) as exc:
            # The recipient address and the password never go to the log.
            raise EmailSendError(f"SMTP delivery failed: {type(exc).__name__}") from exc


def provide_email_sender() -> EmailSender:
    """FastAPI dependency; tests override it with an InMemoryEmailSender."""
    return get_email_sender()


async def send_quietly(sender: EmailSender, message: EmailMessage) -> None:
    """Background delivery: a failure is logged, never shown to the requester."""
    try:
        await sender.send(message)
    except EmailSendError:
        logger.warning("email %r could not be sent", message.subject)


def get_email_sender(settings: Settings | None = None) -> EmailSender:
    """SMTP when SMTP_HOST is set, otherwise the null sender."""
    settings = settings or get_settings()
    if settings.smtp_host:
        return SmtpEmailSender(settings)
    return NullEmailSender()
