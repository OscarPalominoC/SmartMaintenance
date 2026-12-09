"""Work orders, activities, evidences, and digital signatures routes with RBAC protection."""

from collections.abc import Sequence

from fastapi import APIRouter, Depends, HTTPException, Request, status
from starlette.datastructures import UploadFile as StarletteUploadFile

from app.core.config import get_settings
from app.core.dependencies import ClientIP, CurrentUser, SessionDep, require_permission
from app.enums import EvidenceStage
from app.schemas import (
    ActivityCreate,
    ActivityRead,
    ActivityUpdate,
    EvidenceRead,
    SignatureCreate,
    SignatureRead,
    WorkOrderCreate,
    WorkOrderRead,
    WorkOrderUpdate,
)
from app.services.work_orders import MAX_EVIDENCES_PER_STAGE, WorkOrderService

router = APIRouter(prefix="/work-orders", tags=["Work Orders"])

# Room for the multipart boundaries, part headers and the stage field.
_FORM_OVERHEAD_BYTES = 64 * 1024


# --- Work Orders ---


@router.post(
    "",
    response_model=WorkOrderRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_permission("WORK_ORDERS", "write"))],
)
async def create_work_order(
    payload: WorkOrderCreate, actor: CurrentUser, session: SessionDep
) -> WorkOrderRead:
    """
    Create a new work order (WORK_ORDERS.write required).
    """
    return await WorkOrderService(session).create(payload, actor)


@router.get(
    "",
    response_model=list[WorkOrderRead],
    dependencies=[Depends(require_permission("WORK_ORDERS", "read"))],
)
async def list_work_orders(
    actor: CurrentUser, session: SessionDep
) -> Sequence[WorkOrderRead]:
    """
    List work orders for current tenant (WORK_ORDERS.read required).
    """
    return await WorkOrderService(session).list(actor)


@router.get(
    "/{order_id}",
    response_model=WorkOrderRead,
    dependencies=[Depends(require_permission("WORK_ORDERS", "read"))],
)
async def get_work_order(
    order_id: int, actor: CurrentUser, session: SessionDep
) -> WorkOrderRead:
    """
    Get work order details by ID (WORK_ORDERS.read required).
    """
    return await WorkOrderService(session).get(order_id, actor)


@router.patch(
    "/{order_id}",
    response_model=WorkOrderRead,
    dependencies=[Depends(require_permission("WORK_ORDERS", "write"))],
)
async def update_work_order(
    order_id: int,
    payload: WorkOrderUpdate,
    actor: CurrentUser,
    session: SessionDep,
    ip: ClientIP,
) -> WorkOrderRead:
    """
    Update work order fields, assign technician, or change lifecycle status (WORK_ORDERS.write required).
    """
    return await WorkOrderService(session).update(order_id, payload, actor, ip)


# --- Checklist Activities ---


@router.post(
    "/{order_id}/activities",
    response_model=ActivityRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_permission("WORK_ORDERS", "write"))],
)
async def add_activity(
    order_id: int, payload: ActivityCreate, actor: CurrentUser, session: SessionDep
) -> ActivityRead:
    """
    Add a checklist activity item to a work order.
    """
    return await WorkOrderService(session).add_activity(order_id, payload, actor)


@router.get(
    "/{order_id}/activities",
    response_model=list[ActivityRead],
    dependencies=[Depends(require_permission("WORK_ORDERS", "read"))],
)
async def list_activities(
    order_id: int, actor: CurrentUser, session: SessionDep
) -> Sequence[ActivityRead]:
    """
    List checklist activities for a work order.
    """
    return await WorkOrderService(session).list_activities(order_id, actor)


@router.patch(
    "/{order_id}/activities/{activity_id}",
    response_model=ActivityRead,
    dependencies=[Depends(require_permission("WORK_ORDERS", "write"))],
)
async def update_activity(
    order_id: int,
    activity_id: int,
    payload: ActivityUpdate,
    actor: CurrentUser,
    session: SessionDep,
) -> ActivityRead:
    """
    Update activity description or mark as completed.
    """
    return await WorkOrderService(session).update_activity(
        order_id, activity_id, payload, actor
    )


# --- Evidences ---


@router.post(
    "/{order_id}/evidences",
    response_model=list[EvidenceRead],
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_permission("SIGNATURES", "write"))],
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "multipart/form-data": {
                    "schema": {
                        "type": "object",
                        "required": ["stage", "files"],
                        "properties": {
                            "stage": {"type": "string", "enum": ["BEFORE", "AFTER"]},
                            "files": {"type": "array", "maxItems": 10, "items": {"type": "string", "format": "binary"}},
                        },
                    }
                }
            },
        }
    },
)
async def add_evidences(
    order_id: int, request: Request, actor: CurrentUser, session: SessionDep
) -> Sequence[EvidenceRead]:
    """
    Upload start (BEFORE) or end (AFTER) photos of a work order (C-15), multipart with
    ``stage`` and one or more ``files``. Each photo is stored as a metadata-free WebP;
    1 to 10 per stage, all or nothing.

    The form is parsed here, not by FastAPI, so the body size and the number of parts
    are bounded before anything is spooled to disk.
    """
    limit = get_settings().evidence_max_bytes
    declared = request.headers.get("content-length")
    if declared is None or not declared.isdigit():
        raise HTTPException(status_code=status.HTTP_411_LENGTH_REQUIRED, detail="Content-Length is required")
    if int(declared) > MAX_EVIDENCES_PER_STAGE * limit + _FORM_OVERHEAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"At most {MAX_EVIDENCES_PER_STAGE} photos of {limit // (1024 * 1024)} MB each",
        )
    async with request.form(max_files=MAX_EVIDENCES_PER_STAGE + 1, max_fields=5) as form:
        try:
            stage = EvidenceStage(str(form.get("stage", "")))
        except ValueError as error:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="stage must be BEFORE or AFTER"
            ) from error
        files = [part for part in form.getlist("files") if isinstance(part, StarletteUploadFile)]
        if not files:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Attach at least one photo")
        if len(files) > MAX_EVIDENCES_PER_STAGE:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"At most {MAX_EVIDENCES_PER_STAGE} photos per stage",
            )
        # Read at most limit + 1 bytes: an oversized photo is detected without loading it whole.
        uploads = [await upload.read(limit + 1) for upload in files]
    return await WorkOrderService(session).add_evidences(order_id, stage, uploads, actor)


@router.get(
    "/{order_id}/evidences",
    response_model=list[EvidenceRead],
    dependencies=[Depends(require_permission("SIGNATURES", "read"))],
)
async def list_evidences(
    order_id: int, actor: CurrentUser, session: SessionDep
) -> Sequence[EvidenceRead]:
    """
    List evidence records attached to a work order.
    """
    return await WorkOrderService(session).list_evidences(order_id, actor)


@router.delete(
    "/{order_id}/evidences/{evidence_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_permission("SIGNATURES", "delete"))],
)
async def delete_evidence(
    order_id: int, evidence_id: int, actor: CurrentUser, session: SessionDep
) -> None:
    """
    Delete an evidence record.
    """
    await WorkOrderService(session).delete_evidence(order_id, evidence_id, actor)


# --- Digital Signatures ---


@router.post(
    "/{order_id}/signatures",
    response_model=SignatureRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_permission("SIGNATURES", "write"))],
)
async def add_signature(
    order_id: int, payload: SignatureCreate, actor: CurrentUser, session: SessionDep
) -> SignatureRead:
    """
    Register a digital signature for a work order.
    """
    return await WorkOrderService(session).add_signature(order_id, payload, actor)


@router.get(
    "/{order_id}/signatures",
    response_model=list[SignatureRead],
    dependencies=[Depends(require_permission("SIGNATURES", "read"))],
)
async def list_signatures(
    order_id: int, actor: CurrentUser, session: SessionDep
) -> Sequence[SignatureRead]:
    """
    List captured digital signatures for a work order.
    """
    return await WorkOrderService(session).list_signatures(order_id, actor)
