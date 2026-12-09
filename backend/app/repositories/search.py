"""Data access for the global search (C-16): every query is filtered by company."""

from collections.abc import Sequence

from sqlalchemy import ColumnElement, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute

from app.models import Equipment, Incident, User, WorkOrder

LIMIT = 10


def like_pattern(text: str) -> str:
    """Substring pattern where %, _ and the escape character match themselves."""
    escaped = text.replace("\\", "\\\\").replace("%", r"\%").replace("_", r"\_")
    return f"%{escaped}%"


def _matches(pattern: str, *columns: InstrumentedAttribute[str] | InstrumentedAttribute[str | None]) -> ColumnElement[bool]:
    return or_(*(column.ilike(pattern, escape="\\") for column in columns))


class SearchRepository:
    """Up to LIMIT matches per kind, newest first."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def equipments(self, company_id: int, text: str) -> Sequence[Equipment]:
        pattern = like_pattern(text)
        query = (
            select(Equipment)
            .where(
                Equipment.company_id == company_id,
                _matches(pattern, Equipment.code, Equipment.name, Equipment.location, Equipment.brand),
            )
            .order_by(Equipment.id.desc())
            .limit(LIMIT)
        )
        return (await self.session.scalars(query)).all()

    async def work_orders(self, company_id: int, text: str, number: int | None) -> Sequence[WorkOrder]:
        condition = _matches(like_pattern(text), WorkOrder.description, WorkOrder.notes)
        if number is not None:
            condition = or_(condition, WorkOrder.id == number)
        query = (
            select(WorkOrder)
            .where(WorkOrder.company_id == company_id, condition)
            .order_by(WorkOrder.id.desc())
            .limit(LIMIT)
        )
        return (await self.session.scalars(query)).all()

    async def incidents(self, company_id: int, text: str, number: int | None) -> Sequence[Incident]:
        condition = _matches(like_pattern(text), Incident.description)
        if number is not None:
            condition = or_(condition, Incident.id == number)
        query = (
            select(Incident)
            .where(Incident.company_id == company_id, condition)
            .order_by(Incident.id.desc())
            .limit(LIMIT)
        )
        return (await self.session.scalars(query)).all()

    async def users(self, company_id: int, text: str) -> Sequence[User]:
        pattern = like_pattern(text)
        query = (
            select(User)
            .where(User.company_id == company_id, _matches(pattern, User.first_name, User.last_name, User.email))
            .order_by(User.first_name, User.id)
            .limit(LIMIT)
        )
        return (await self.session.scalars(query)).all()
