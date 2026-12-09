"""Approver selfies of closed work orders (C-27)."""

from fastapi import APIRouter, Depends, Response

from app.core.dependencies import CurrentUser, SessionDep, require_permission
from app.services.work_orders import WorkOrderService

router = APIRouter(prefix="/signatures", tags=["Work Orders"])


@router.get(
    "/{signature_id}/selfie",
    response_class=Response,
    responses={200: {"content": {"image/webp": {}}, "description": "The approver's selfie"}},
    dependencies=[Depends(require_permission("SIGNATURES", "read"))],
)
async def get_signature_selfie(signature_id: int, actor: CurrentUser, session: SessionDep) -> Response:
    """Only the owner, ADMIN, SUPERVISOR or WORKSHOP_MANAGER of the same company."""
    content, mime = await WorkOrderService(session).get_selfie(signature_id, actor)
    return Response(
        content=content,
        media_type=mime,
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )
