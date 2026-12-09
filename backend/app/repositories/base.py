"""Common asynchronous repository primitives."""

from collections.abc import Sequence
from typing import Any, TypeVar

from sqlalchemy import ColumnElement, func, select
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

    async def page_by_company(
        self,
        company_id: int,
        offset: int,
        limit: int,
        *conditions: ColumnElement[bool],
    ) -> tuple[Sequence[T], int]:
        """
        One page of a tenant's records, newest first (id descending), and the total (C-24).

        Args:
            company_id: Tenant company ID.
            offset: Rows to skip.
            limit: Maximum rows to return.
            conditions: Extra filters applied to both the page and the total.

        Returns:
            The page of entities and the number of matching records.
        """
        model: Any = self.model
        where = [model.company_id == company_id, *conditions]
        total = await self.session.scalar(select(func.count()).select_from(model).where(*where))
        items = (
            await self.session.scalars(
                select(model).where(*where).order_by(model.id.desc()).offset(offset).limit(limit)
            )
        ).all()
        return items, int(total or 0)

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
