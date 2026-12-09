"""System notification alerts router."""

from collections.abc import Sequence

from fastapi import APIRouter, Depends

from app.core.dependencies import CurrentUser, SessionDep, require_permission
from app.schemas import AlertRead
from app.services.alerts import AlertService

router = APIRouter(prefix="/alerts", tags=["Alerts"])


@router.get("", response_model=list[AlertRead], dependencies=[Depends(require_permission("MAINTENANCE", "read"))])
async def list_alerts(
    actor: CurrentUser, session: SessionDep
) -> Sequence[AlertRead]:
    """
    Get in-app notification alerts for upcoming and overdue maintenance activities.

    Args:
        actor: Authenticated actor.
        session: Database session.

    Returns:
        List of AlertRead schemas.
    """
    return await AlertService(session).get_alerts(actor)
