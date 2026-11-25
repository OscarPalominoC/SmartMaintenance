"""Audit log persistence repository."""

from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AuditLog, User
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

    async def list_logs(self, company_id: int, limit: int = 100) -> Sequence[AuditLog]:
        """
        List a company's audit logs ordered by date descending.

        AuditLog has no company column: tenancy comes from the acting user, so
        entries without a user (system/anonymous) are not listed per tenant.

        Args:
            company_id: Tenant whose actions are returned.
            limit: Maximum log entries to return.

        Returns:
            Sequence of audit log records of that company only.
        """
        stmt = (
            select(AuditLog)
            .join(User, AuditLog.user_id == User.id)
            .where(User.company_id == company_id)
            .order_by(AuditLog.created_at.desc())
            .limit(limit)
        )
        return (await self.session.scalars(stmt)).all()
