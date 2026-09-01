"""Notification API routes."""

from collections.abc import Sequence
from fastapi import APIRouter, status

from app.core.dependencies import CurrentUser, SessionDep
from app.schemas import NotificationRead, NotificationUpdate
from app.services.notifications import NotificationService

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("", response_model=list[NotificationRead])
async def list_notifications(actor: CurrentUser, session: SessionDep) -> Sequence[NotificationRead]:
    """Get all in-app notifications for the active user."""
    return await NotificationService(session).list_user_notifications(actor)


@router.patch("/{notif_id}/read", response_model=NotificationRead)
async def mark_notification_read(
    notif_id: int, actor: CurrentUser, session: SessionDep
) -> NotificationRead:
    """Mark a notification as read."""
    return await NotificationService(session).mark_read(notif_id, actor)


@router.post("/mark-all-read", status_code=status.HTTP_204_NO_CONTENT)
async def mark_all_notifications_read(actor: CurrentUser, session: SessionDep) -> None:
    """Mark all notifications as read."""
    await NotificationService(session).mark_all_read(actor)
