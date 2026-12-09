"""Authenticated access to evidence photos (C-15)."""

from fastapi import APIRouter, Depends, Response

from app.core.dependencies import CurrentUser, SessionDep, require_permission
from app.services.work_orders import WorkOrderService

router = APIRouter(prefix="/evidences", tags=["Work Orders"])


@router.get(
    "/{evidence_id}/file",
    response_class=Response,
    responses={200: {"content": {"image/webp": {}}, "description": "The evidence photo"}},
    dependencies=[Depends(require_permission("SIGNATURES", "read"))],
)
async def get_evidence_file(evidence_id: int, actor: CurrentUser, session: SessionDep) -> Response:
    """Serve an evidence photo of the actor's company (another company: 404)."""
    content, mime = await WorkOrderService(session).get_evidence_file(evidence_id, actor)
    return Response(
        content=content,
        media_type=mime,
        headers={"Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff"},
    )
