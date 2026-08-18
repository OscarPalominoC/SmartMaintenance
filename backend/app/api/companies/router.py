"""Tenant company management routes."""

from fastapi import APIRouter

from app.core.dependencies import CurrentUser, SessionDep
from app.schemas import CompanyRead, CompanyUpdate
from app.services.companies import CompanyService

router = APIRouter(prefix="/companies", tags=["Companies"])


@router.get("/me", response_model=CompanyRead)
async def get_my_company(actor: CurrentUser, session: SessionDep) -> CompanyRead:
    """
    Get company details for current tenant.

    Args:
        actor: Authenticated user.
        session: Database session.

    Returns:
        CompanyRead schema.
    """
    return await CompanyService(session).get_company(actor)


@router.patch("/me", response_model=CompanyRead)
async def update_my_company(
    payload: CompanyUpdate, actor: CurrentUser, session: SessionDep
) -> CompanyRead:
    """
    Update company profile or logo for current tenant.

    Args:
        payload: Fields to update.
        actor: Authenticated user.
        session: Database session.

    Returns:
        Updated CompanyRead schema.
    """
    return await CompanyService(session).update_company(payload, actor)
