"""Category persistence repository."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Category
from app.repositories.base import Repository


class CategoryRepository(Repository[Category]):
    """Repository handling database operations for equipment categories."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize category repository.

        Args:
            session: Active database session.
        """
        super().__init__(session, Category)

    async def by_code(self, company_id: int, code: str) -> Category | None:
        """
        Find category by company and unique code.

        Args:
            company_id: Tenant ID.
            code: Category code.

        Returns:
            Category instance or None.
        """
        return await self.session.scalar(
            select(Category).where(
                Category.company_id == company_id, Category.code == code
            )
        )
