"""Audit log persistence repository."""

from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AuditLog
from app.repositories.base import Repository


class AuditRepository(Repository[AuditLog]):
    """Repository handling read-only audit log queries."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize audit repository.

        Args:
            session: Active database session.
        """
        super().__init__(session, AuditLog)

    async def list_logs(self, limit: int = 100) -> Sequence[AuditLog]:
        """
        List audit logs ordered by date descending.

        Args:
            limit: Maximum log entries to return.

        Returns:
            Sequence of audit log records.
        """
        stmt = select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit)
        return (await self.session.scalars(stmt)).all()
