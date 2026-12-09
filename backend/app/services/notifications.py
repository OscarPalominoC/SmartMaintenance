"""Notification service for in-app user notifications."""

from collections.abc import Sequence

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Notification, User
from app.schemas import NotificationCreate


class NotificationService:
    """Business operations for user notifications."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_user_notifications(self, actor: User) -> Sequence[Notification]:
        """List notifications for current user or company."""
        stmt = (
            select(Notification)
            .where(
                Notification.company_id == actor.company_id,
                (Notification.user_id == actor.id) | (Notification.user_id == 0),
            )
            .order_by(Notification.created_at.desc())
        )
        res = await self.session.scalars(stmt)
        return res.all()

    async def create_notification(self, payload: NotificationCreate, company_id: int) -> Notification:
        """Create a notification."""
        notif = Notification(
            company_id=company_id,
            user_id=payload.user_id,
            title=payload.title,
            message=payload.message,
            type=payload.type,
            read=False,
        )
        self.session.add(notif)
        await self.session.commit()
        await self.session.refresh(notif)
        return notif

    async def mark_read(self, notif_id: int, actor: User) -> Notification:
        """Mark single notification as read."""
        stmt = select(Notification).where(
            Notification.id == notif_id,
            Notification.company_id == actor.company_id,
        )
        notif = await self.session.scalar(stmt)
        if not notif:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
        notif.read = True
        await self.session.commit()
        await self.session.refresh(notif)
        return notif

    async def mark_all_read(self, actor: User) -> None:
        """Mark all notifications as read for current user."""
        stmt = (
            update(Notification)
            .where(
                Notification.company_id == actor.company_id,
                (Notification.user_id == actor.id) | (Notification.user_id == 0),
            )
            .values(read=True)
        )
        await self.session.execute(stmt)
        await self.session.commit()
