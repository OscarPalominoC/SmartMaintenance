"""Audit log persistence repository."""

from collections.abc import Sequence

from sqlalchemy import func, select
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

    async def page_logs(
        self, company_id: int, offset: int, limit: int
    ) -> tuple[Sequence[AuditLog], int]:
        """
        One page of a company's audit log, newest first, and the total (C-24).

        Same tenancy rule as list_logs (through the acting user).

        Args:
            company_id: Tenant whose actions are returned.
            offset: Rows to skip.
            limit: Maximum rows to return.

        Returns:
            The page of entries and the number of entries of that company.
        """
        where = (User.company_id == company_id,)
        total = await self.session.scalar(
            select(func.count()).select_from(AuditLog).join(User, AuditLog.user_id == User.id).where(*where)
        )
        stmt = (
            select(AuditLog)
            .join(User, AuditLog.user_id == User.id)
            .where(*where)
            .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
            .offset(offset)
            .limit(limit)
        )
        return (await self.session.scalars(stmt)).all(), int(total or 0)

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
