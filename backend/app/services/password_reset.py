"""Password recovery by email (C-13, RF-01).

- forgot-password answers the same for every address; only an active user gets a link.
- The link carries a random token; the database keeps only its SHA-256, it expires in
  30 minutes, works once, and a newer request voids the older links.
- A reset ends every session of the user (same cut-off as a password change, C-04).
"""

import hashlib
import logging
import secrets
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import hash_password_async
from app.enums import AuditAction
from app.models import PasswordResetToken, User
from app.repositories.revoked_tokens import RevokedTokenRepository
from app.repositories.users import UserRepository
from app.services.audit import AuditService
from app.services.email import EmailMessage, EmailSender, send_quietly

logger = logging.getLogger(__name__)

TOKEN_TTL = timedelta(minutes=30)
INVALID_LINK = "The recovery link is invalid or has expired"

_TEXTS: dict[str, dict[str, str]] = {
    "es": {
        "subject": "SmartMaintenance: restablece tu contraseña",
        "body": (
            "Hola {name}:\n\n"
            "Recibimos una solicitud para restablecer tu contraseña. Abre este enlace para elegir una nueva:\n\n"
            "{link}\n\n"
            "El enlace vence en 30 minutos y solo se puede usar una vez. Al cambiarla se cerrarán "
            "todas tus sesiones abiertas.\n\n"
            "Si no lo pediste, ignora este correo: tu contraseña no cambia."
        ),
    },
    "en": {
        "subject": "SmartMaintenance: reset your password",
        "body": (
            "Hi {name},\n\n"
            "We received a request to reset your password. Open this link to choose a new one:\n\n"
            "{link}\n\n"
            "The link expires in 30 minutes and works only once. Changing it signs you out of "
            "every open session.\n\n"
            "If you did not ask for it, ignore this email: your password stays the same."
        ),
    },
}


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _aware(moment: datetime) -> datetime:
    """SQLite gives naive datetimes (stored as UTC)."""
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


class PasswordResetService:
    """Issue and redeem recovery links."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.users = UserRepository(session)

    async def _void_open_links(self, user_id: int, now: datetime) -> None:
        await self.session.execute(
            update(PasswordResetToken)
            .where(PasswordResetToken.user_id == user_id, PasswordResetToken.used_at.is_(None))
            .values(used_at=now)
        )

    async def request(self, email: str) -> EmailMessage | None:
        """
        Create a link for an active user with that email.

        Returns:
            The email to send, or None when there is nobody to send it to. The caller
            answers the same in both cases.
        """
        user = await self.users.by_email(email)
        if user is None or not user.active:
            return None
        now = datetime.now(UTC)
        await self._void_open_links(user.id, now)
        token = secrets.token_urlsafe(32)
        self.session.add(
            PasswordResetToken(user_id=user.id, token_hash=_hash(token), expires_at=now + TOKEN_TTL)
        )
        await self.session.commit()

        texts = _TEXTS.get(user.language, _TEXTS["es"])
        link = f"{get_settings().public_app_url.rstrip('/')}/reset-password?token={token}"
        return EmailMessage(
            to=user.email,
            subject=texts["subject"],
            text=texts["body"].format(name=user.first_name, link=link),
        )

    async def reset(self, token: str, new_password: str, ip: str | None) -> None:
        """Redeem a link: new password, link used, every session ended. 400 when invalid."""
        row = await self.session.scalar(
            select(PasswordResetToken)
            .where(PasswordResetToken.token_hash == _hash(token))
            .with_for_update()
        )
        now = datetime.now(UTC)
        if row is None or row.used_at is not None or _aware(row.expires_at) <= now:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, INVALID_LINK)
        user = await self.session.get(User, row.user_id)
        if user is None or not user.active:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, INVALID_LINK)

        user_id = user.id
        user.password_hash = await hash_password_async(new_password)
        await self._void_open_links(user_id, now)
        await AuditService(self.session).record(
            user, "usuarios", user_id, AuditAction.UPDATE, ip=ip, details="password reset by email link"
        )
        # Commits the new hash, the used link and the audit entry with the cut-off.
        await RevokedTokenRepository(self.session).cut_off(user_id)


async def issue_reset_link(email: str, sender: EmailSender) -> None:
    """
    Background half of forgot-password: look the address up, store the token and send the
    link, after the 202 went out. Done here and not while answering, so the response
    time is the same whether or not the account exists. Uses its own session, because
    the request's one is closed by then; a failure is logged, never shown.
    """
    from app.database.session import SessionLocal

    try:
        async with SessionLocal() as session:
            message = await PasswordResetService(session).request(email)
    except Exception:
        logger.exception("password recovery link could not be issued")
        return
    if message is not None:
        await send_quietly(sender, message)
