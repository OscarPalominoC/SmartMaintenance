"""Equipment category use cases."""

from collections.abc import Sequence

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Category, User
from app.repositories.categories import CategoryRepository
from app.schemas import CategoryCreate, CategoryUpdate


class CategoryService:
    """Tenant-safe category operations."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize CategoryService.

        Args:
            session: Active database session.
        """
        self.categories = CategoryRepository(session)
        self.session = session

    async def create(self, payload: CategoryCreate, actor: User) -> Category:
        """
        Create an equipment category within actor's company.

        Args:
            payload: Category creation payload.
            actor: Requesting user entity.

        Returns:
            Created Category model.
        """
        item = Category(company_id=actor.company_id, **payload.model_dump())
        try:
            await self.categories.add(item)
            await self.categories.save()
        except IntegrityError as error:
            await self.session.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Category code already exists",
            ) from error
        return await self.categories.refresh(item)

    async def list(self, actor: User) -> Sequence[Category]:
        """
        List equipment categories for tenant company.

        Args:
            actor: Requesting user entity.

        Returns:
            Sequence of Category entities.
        """
        return await self.categories.list_by_company(actor.company_id)

    async def get(self, category_id: int, actor: User) -> Category:
        """
        Get category by ID.

        Args:
            category_id: Category identifier.
            actor: Requesting user entity.

        Returns:
            Category entity.
        """
        item = await self.categories.get(category_id)
        if not item or item.company_id != actor.company_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Category not found",
            )
        return item

    async def update(
        self, category_id: int, payload: CategoryUpdate, actor: User
    ) -> Category:
        """
        Update equipment category.

        Args:
            category_id: Target category ID.
            payload: Updates to apply.
            actor: Requesting user entity.

        Returns:
            Updated Category entity.
        """
        item = await self.get(category_id, actor)
        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(item, field, value)
        await self.categories.save()
        return await self.categories.refresh(item)

    async def delete(self, category_id: int, actor: User) -> None:
        """
        Delete equipment category.

        Args:
            category_id: Target category ID.
            actor: Requesting user entity.
        """
        item = await self.get(category_id, actor)
        await self.categories.delete(item)
        await self.categories.save()
