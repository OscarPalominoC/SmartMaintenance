"""Common asynchronous repository primitives."""

from collections.abc import Sequence
from typing import TypeVar

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

T = TypeVar("T")


class Repository[T]:
    """Generic repository for persistence operations on one mapped entity."""

    def __init__(self, session: AsyncSession, model: type[T]) -> None:
        """
        Initialize repository with database session and model.

        Args:
            session: Active database session.
            model: Target entity model class.
        """
        self.session = session
        self.model = model

    async def get(self, record_id: int) -> T | None:
        """
        Return an entity by primary key.

        Args:
            record_id: Entity identifier.

        Returns:
            Mapped entity instance or None if not found.
        """
        return await self.session.get(self.model, record_id)

    async def list_by_company(self, company_id: int) -> Sequence[T]:
        """
        Return all records for a specific tenant company.

        Args:
            company_id: Tenant company ID.

        Returns:
            Sequence of matched model entities.
        """
        return (
            await self.session.scalars(
                select(self.model).where(self.model.company_id == company_id)
            )
        ).all()  # type: ignore[attr-defined]

    async def add(self, entity: T) -> T:
        """
        Add entity to session state.

        Args:
            entity: Entity instance to persist.

        Returns:
            Added entity.
        """
        self.session.add(entity)
        await self.session.flush()
        return entity

    async def delete(self, entity: T) -> None:
        """
        Remove entity from storage.

        Args:
            entity: Entity to delete.
        """
        await self.session.delete(entity)
        await self.session.flush()

    async def save(self) -> None:
        """Commit current transaction."""
        await self.session.commit()

    async def refresh(self, entity: T) -> T:
        """
        Refresh entity attributes from DB.

        Args:
            entity: Entity instance.

        Returns:
            Refreshed entity.
        """
        await self.session.refresh(entity)
        return entity
