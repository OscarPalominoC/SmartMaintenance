"""Global search API routes."""

from fastapi import APIRouter, Query

from app.core.dependencies import CurrentUser, SessionDep
from app.schemas import GlobalSearchResponse
from app.services.search import GlobalSearchService

router = APIRouter(prefix="/search", tags=["Search"])


@router.get("", response_model=GlobalSearchResponse)
async def search_all(
    actor: CurrentUser,
    session: SessionDep,
    q: str = Query(min_length=1, max_length=100),
) -> GlobalSearchResponse:
    """Perform global unified search across equipment, work orders, incidents, and users."""
    return await GlobalSearchService(session).search(q, actor)
