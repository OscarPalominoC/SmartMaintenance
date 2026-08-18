"""User persistence repository."""

from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import User
from app.repositories.base import Repository


class UserRepository(Repository[User]):
    """Repository handling database operations for users."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize user repository.

        Args:
            session: Active database session.
        """
        super().__init__(session, User)

    async def by_email(self, email: str) -> User | None:
        """
        Find a user by globally unique email.

        Args:
            email: User email address.

        Returns:
            User instance if found, None otherwise.
        """
        return await self.session.scalar(select(User).where(User.email == email))

    async def list_by_company(self, company_id: int) -> Sequence[User]:
        """
        List users belonging to a company.

        Args:
            company_id: Tenant company ID.

        Returns:
            Sequence of user entities.
        """
        return (
            await self.session.scalars(select(User).where(User.company_id == company_id))
        ).all()
