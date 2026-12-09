"""Category routes without direct persistence access."""

from collections.abc import Sequence

from fastapi import APIRouter, Depends, status

from app.core.dependencies import CurrentUser, SessionDep, require_permission
from app.schemas import CategoryCreate, CategoryRead, CategoryUpdate
from app.services.categories import CategoryService

router = APIRouter(prefix="/categories", tags=["Categories"])


@router.post("", response_model=CategoryRead, status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_permission("EQUIPMENT", "write"))])
async def create_category(
    payload: CategoryCreate, actor: CurrentUser, session: SessionDep
) -> CategoryRead:
    """
    Create an equipment category.

    Args:
        payload: Category details.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        CategoryRead schema.
    """
    return await CategoryService(session).create(payload, actor)


@router.get("", response_model=list[CategoryRead], dependencies=[Depends(require_permission("EQUIPMENT", "read"))])
async def list_categories(
    actor: CurrentUser, session: SessionDep
) -> Sequence[CategoryRead]:
    """
    List categories for current tenant.

    Args:
        actor: Authenticated actor.
        session: Database session.

    Returns:
        List of CategoryRead schemas.
    """
    return await CategoryService(session).list(actor)


@router.get("/{category_id}", response_model=CategoryRead, dependencies=[Depends(require_permission("EQUIPMENT", "read"))])
async def get_category(
    category_id: int, actor: CurrentUser, session: SessionDep
) -> CategoryRead:
    """
    Get category details by ID.

    Args:
        category_id: Target category ID.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        CategoryRead schema.
    """
    return await CategoryService(session).get(category_id, actor)


@router.patch("/{category_id}", response_model=CategoryRead, dependencies=[Depends(require_permission("EQUIPMENT", "write"))])
async def update_category(
    category_id: int,
    payload: CategoryUpdate,
    actor: CurrentUser,
    session: SessionDep,
) -> CategoryRead:
    """
    Update category description or name.

    Args:
        category_id: Target category ID.
        payload: Update payload.
        actor: Authenticated actor.
        session: Database session.

    Returns:
        Updated CategoryRead schema.
    """
    return await CategoryService(session).update(category_id, payload, actor)


@router.delete("/{category_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(require_permission("EQUIPMENT", "delete"))])
async def delete_category(
    category_id: int, actor: CurrentUser, session: SessionDep
) -> None:
    """
    Delete equipment category.

    Args:
        category_id: Target category ID.
        actor: Authenticated actor.
        session: Database session.
    """
    await CategoryService(session).delete(category_id, actor)
