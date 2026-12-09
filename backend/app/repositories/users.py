"""User persistence repository."""

from collections.abc import Sequence

from sqlalchemy import delete, exists, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    AuditLog,
    DigitalSignature,
    Evidence,
    Incident,
    Notification,
    Report,
    Role,
    User,
    UserRole,
    WorkOrder,
    WorkOrderReview,
)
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

    async def has_history(self, user_id: int) -> bool:
        """
        True when the user appears in the audit log or in operational records (work
        orders, evidences, signatures, incidents, reports). Such a user is deactivated,
        never deleted: the trail must keep its actor (C-19).
        """
        checks = (
            exists().where(AuditLog.user_id == user_id),
            exists().where(or_(
                WorkOrder.technician_id == user_id, WorkOrder.requester_id == user_id, WorkOrder.closed_by == user_id
            )),
            exists().where(WorkOrderReview.reviewer_id == user_id),
            exists().where(Evidence.user_id == user_id),
            exists().where(DigitalSignature.user_id == user_id),
            exists().where(Incident.reporter_id == user_id),
            exists().where(Report.user_id == user_id),
        )
        for check in checks:
            if await self.session.scalar(select(check)):
                return True
        return False

    async def active_with_roles(self, company_id: int, role_codes: Sequence[str]) -> Sequence[User]:
        """Active users of a company holding one of these roles, active too (e.g. reviewers)."""
        stmt = (
            select(User)
            .join(UserRole, UserRole.user_id == User.id)
            .join(Role, Role.id == UserRole.role_id)
            .where(User.company_id == company_id, User.active.is_(True), Role.active.is_(True), Role.code.in_(role_codes))
            .distinct()
        )
        return (await self.session.scalars(stmt)).all()

    async def delete_notifications(self, user_id: int) -> None:
        """Personal notifications go away with the user."""
        await self.session.execute(delete(Notification).where(Notification.user_id == user_id))
