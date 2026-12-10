"""Work orders, activities, evidences, and digital signatures routes with RBAC protection."""

from collections.abc import Sequence

from fastapi import APIRouter, Depends, HTTPException, Request, status
from starlette.datastructures import FormData
from starlette.datastructures import UploadFile as StarletteUploadFile

from app.core.config import get_settings
from app.core.dependencies import ClientIP, CurrentUser, SessionDep, require_permission
from app.core.pagination import PageDep, build_page
from app.enums import EvidenceSource, EvidenceStage
from app.schemas import (
    ActivityCreate,
    ActivityRead,
    ActivityUpdate,
    EvidenceRead,
    MaintenanceCalendarRead,
    Page,
    SignatureCreate,
    SignatureRead,
    WorkOrderApprovalRead,
    WorkOrderCreate,
    WorkOrderRead,
    WorkOrderRejectRequest,
    WorkOrderReviewRead,
    WorkOrderSubmitRequest,
    WorkOrderUpdate,
)
from app.services.work_orders import MAX_EVIDENCES_PER_STAGE, ClosureResult, WorkOrderService

router = APIRouter(prefix="/work-orders", tags=["Work Orders"])

# Room for the multipart boundaries, part headers and the text fields.
_FORM_OVERHEAD_BYTES = 64 * 1024


def _check_length(request: Request, max_bytes: int, detail: str) -> None:
    """Refuse a multipart body by its declared size, before any part is parsed or spooled."""
    declared = request.headers.get("content-length")
    if declared is None or not declared.isdigit():
        raise HTTPException(status_code=status.HTTP_411_LENGTH_REQUIRED, detail="Content-Length is required")
    if int(declared) > max_bytes:
        raise HTTPException(status_code=status.HTTP_413_CONTENT_TOO_LARGE, detail=detail)


async def _form_file(form: FormData, name: str, limit: int) -> bytes:
    """The bytes of a required file part (422 when it is missing), read up to limit + 1."""
    part = form.get(name)
    if not isinstance(part, StarletteUploadFile):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=f"{name} is required")
    return await part.read(limit + 1)


def _form_text(form: FormData, name: str, *, min_length: int = 0, max_length: int) -> str | None:
    """A text part, stripped; 422 when shorter or longer than allowed."""
    raw = form.get(name)
    value = raw.strip() if isinstance(raw, str) else ""
    if len(value) < min_length or len(value) > max_length:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"{name} must have between {min_length} and {max_length} characters",
        )
    return value or None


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


@router.get("", response_model=Page[WorkOrderRead], dependencies=[Depends(require_permission("WORK_ORDERS", "read"))])
async def list_work_orders(
    actor: CurrentUser, session: SessionDep, request: Request, page: PageDep
) -> Page[WorkOrderRead]:
    """
    One page of the tenant's work orders, newest first (C-24).

    Query: page[number] (from 1) and page[size] (1-100, default 50).

    Args:
        actor: Authenticated actor.
        session: Database session.
        request: Current request (for the page links).
        page: Requested page.

    Returns:
        Envelope with data, meta and links.
    """
    items, total = await WorkOrderService(session).page(actor, page)
    return build_page(request, page, items, total, WorkOrderRead)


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
                            "source": {"type": "string", "enum": ["LIVE", "FALLBACK"]},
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
    _check_length(
        request,
        MAX_EVIDENCES_PER_STAGE * limit + _FORM_OVERHEAD_BYTES,
        f"At most {MAX_EVIDENCES_PER_STAGE} photos of {limit // (1024 * 1024)} MB each",
    )
    async with request.form(max_files=MAX_EVIDENCES_PER_STAGE + 1, max_fields=5) as form:
        try:
            stage = EvidenceStage(str(form.get("stage", "")))
        except ValueError as error:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="stage must be BEFORE or AFTER"
            ) from error
        raw_source = form.get("source")
        try:
            source = EvidenceSource(str(raw_source)) if raw_source else None
        except ValueError as error:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="source must be LIVE or FALLBACK"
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
    return await WorkOrderService(session).add_evidences(order_id, stage, uploads, actor, source)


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


# --- Closure review (C-27) ---

_SIGNATURE_LIMIT = 512 * 1024


def _multipart_schema(required: list[str], properties: dict[str, dict[str, object]]) -> dict[str, object]:
    return {
        "requestBody": {
            "required": True,
            "content": {"multipart/form-data": {"schema": {"type": "object", "required": required, "properties": properties}}},
        }
    }


_BINARY = {"type": "string", "format": "binary"}


@router.post(
    "/{order_id}/submit",
    response_model=WorkOrderRead,
    dependencies=[Depends(require_permission("WORK_ORDERS", "write"))],
)
async def submit_work_order(
    order_id: int, payload: WorkOrderSubmitRequest, actor: CurrentUser, session: SessionDep, ip: ClientIP
) -> WorkOrderRead:
    """The assigned executor signs that the work is done (IN_PROGRESS -> IN_REVIEW)."""
    return await WorkOrderService(session).submit(order_id, payload.signature, actor, ip)


@router.post(
    "/{order_id}/approve",
    response_model=WorkOrderApprovalRead,
    dependencies=[Depends(require_permission("SIGNATURES", "approve"))],
    openapi_extra=_multipart_schema(
        ["signature", "selfie", "consent"],
        {"signature": _BINARY, "selfie": _BINARY, "notes": {"type": "string", "maxLength": 1000},
         "consent": {"type": "string", "enum": ["true"],
                     "description": "The reviewer accepts the selfie processing notice (privacy notice)"}},
    ),
)
async def approve_work_order(
    order_id: int, request: Request, actor: CurrentUser, session: SessionDep, ip: ClientIP
) -> WorkOrderApprovalRead:
    """
    A SUPERVISOR or WORKSHOP_MANAGER other than the technician accepts the closure with
    the signature-pad PNG and a selfie taken now (IN_REVIEW -> COMPLETED). `consent=true`
    is required: the reviewer accepted the selfie processing notice, which the audit
    entry records with the notice version.
    """
    limit = get_settings().evidence_max_bytes
    _check_length(request, limit + _SIGNATURE_LIMIT + _FORM_OVERHEAD_BYTES, "The signature or selfie is too large")
    async with request.form(max_files=2, max_fields=3) as form:
        signature = await _form_file(form, "signature", _SIGNATURE_LIMIT)
        selfie = await _form_file(form, "selfie", limit)
        notes = _form_text(form, "notes", max_length=1000)
        consent = _form_text(form, "consent", max_length=10) == "true"
    result = await WorkOrderService(session).approve(
        order_id, signature, selfie, notes, actor, ip, request.headers.get("user-agent"), consent=consent
    )
    return _approval_read(result)


@router.post(
    "/{order_id}/approve-exception",
    response_model=WorkOrderApprovalRead,
    dependencies=[Depends(require_permission("SIGNATURES", "approve"))],
    openapi_extra=_multipart_schema(
        ["signature", "justification"],
        {"signature": _BINARY, "justification": {"type": "string", "minLength": 20, "maxLength": 1000}},
    ),
)
async def approve_work_order_exception(
    order_id: int, request: Request, actor: CurrentUser, session: SessionDep, ip: ClientIP
) -> WorkOrderApprovalRead:
    """Closure without a selfie when no camera works: owner or ADMIN, with a justification."""
    _check_length(request, _SIGNATURE_LIMIT + _FORM_OVERHEAD_BYTES, "The signature is too large")
    async with request.form(max_files=1, max_fields=2) as form:
        signature = await _form_file(form, "signature", _SIGNATURE_LIMIT)
        justification = _form_text(form, "justification", min_length=20, max_length=1000) or ""
    result = await WorkOrderService(session).approve_exception(
        order_id, signature, justification, actor, ip, request.headers.get("user-agent")
    )
    return _approval_read(result)


def _approval_read(result: ClosureResult) -> WorkOrderApprovalRead:
    """The approved order plus the next preventive occurrence (C-28)."""
    upcoming = result.next_maintenance
    return WorkOrderApprovalRead.model_validate(result.order).model_copy(
        update={"next_maintenance": MaintenanceCalendarRead.model_validate(upcoming) if upcoming else None}
    )


@router.post(
    "/{order_id}/reject",
    response_model=WorkOrderRead,
    dependencies=[Depends(require_permission("SIGNATURES", "approve"))],
)
async def reject_work_order(
    order_id: int, payload: WorkOrderRejectRequest, actor: CurrentUser, session: SessionDep, ip: ClientIP
) -> WorkOrderRead:
    """A reviewer returns the work to the technician with a reason (IN_REVIEW -> IN_PROGRESS)."""
    return await WorkOrderService(session).reject(order_id, payload.reason, actor, ip)


@router.get(
    "/{order_id}/reviews",
    response_model=list[WorkOrderReviewRead],
    dependencies=[Depends(require_permission("WORK_ORDERS", "read"))],
)
async def list_work_order_reviews(
    order_id: int, actor: CurrentUser, session: SessionDep
) -> Sequence[WorkOrderReviewRead]:
    """Approvals and rejections of a work order, oldest first."""
    return await WorkOrderService(session).list_reviews(order_id, actor)

