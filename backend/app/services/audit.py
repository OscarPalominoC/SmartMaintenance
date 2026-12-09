"""Automated audit logging and read-only audit log querying service."""

from collections.abc import Sequence

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.problems import current_request_id
from app.enums import AuditAction
from app.models import AuditLog, User
from app.repositories.audit import AuditRepository


class AuditService:
    """Service handling read-only audit log querying and internal event tracking."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize AuditService.

        Args:
            session: Active database session.
        """
        self.session = session
        self.audit = AuditRepository(session)

    async def log_event(
        self,
        user_id: int | None,
        table_name: str | None,
        record_id: int | None,
        action: AuditAction,
        ip: str | None = None,
    ) -> AuditLog:
        """
        Internal helper to record an audited security or data action.

        Args:
            user_id: User identifier initiating the action.
            table_name: Affected database table name.
            record_id: Target record ID.
            action: Audited action enum.
            ip: Client IP address.

        Returns:
            Recorded AuditLog model entity.
        """
        log_item = AuditLog(
            user_id=user_id,
            table_name=table_name,
            record_id=record_id,
            action=action,
            ip=ip,
            request_id=current_request_id(),
        )
        await self.audit.add(log_item)
        await self.audit.save()
        return await self.audit.refresh(log_item)

    async def record(
        self,
        actor: User,
        table_name: str,
        record_id: int | None,
        action: AuditAction,
        ip: str | None = None,
        details: str | None = None,
    ) -> AuditLog:
        """
        Stage an audit entry in the caller's transaction (C-08).

        Unlike ``log_event`` it does not commit: the caller commits the action and
        its audit entry together, so neither can persist without the other.

        Args:
            actor: User performing the action (gives the tenant through the join).
            table_name: Affected table.
            record_id: Affected record.
            action: Audited action.
            ip: Client IP address.
            details: Context of the action, stored in full (forensic data).

        Returns:
            The pending AuditLog entity.
        """
        entry = AuditLog(
            user_id=actor.id,
            table_name=table_name,
            record_id=record_id,
            action=action,
            ip=ip,
            details=details or None,
            request_id=current_request_id(),
        )
        return await self.audit.add(entry)

    async def list_audit_logs(self, company_id: int, limit: int = 100) -> Sequence[AuditLog]:
        """
        Read-only access to a company's audit logs.

        Args:
            company_id: Tenant of the requesting user.
            limit: Maximum log records to return.

        Returns:
            Sequence of AuditLog records of that company.
        """
        return await self.audit.list_logs(company_id, limit)
