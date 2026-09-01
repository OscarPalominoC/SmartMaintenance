"""Company service use cases."""

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Company, User
from app.repositories.companies import CompanyRepository
from app.schemas import CompanyUpdate


class CompanyService:
    """Business operations for managing tenant company profile."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize CompanyService.

        Args:
            session: Active database session.
        """
        self.session = session
        self.companies = CompanyRepository(session)

    async def get_company(self, actor: User) -> Company:
        """
        Get tenant company details.

        Args:
            actor: Requesting user entity.

        Returns:
            Company entity.
        """
        company = await self.companies.get(actor.company_id)
        if not company:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Company not found",
            )
        return company

    async def update_company(self, payload: CompanyUpdate, actor: User) -> Company:
        """
        Update tenant company profile or logo.

        Args:
            payload: Company update payload.
            actor: Requesting user entity.

        Returns:
            Updated company entity.
        """
        if not actor.is_owner:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the company owner can update company profile",
            )

        company = await self.get_company(actor)
        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(company, field, value)

        try:
            await self.companies.save()
        except IntegrityError as error:
            await self.session.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Company name or NIT already in use",
            ) from error

        company = await self.companies.refresh(company)

        from app.enums import AuditAction
        from app.services.audit import AuditService

        await AuditService(self.session).log_event(
            user_id=actor.id,
            table_name="empresas",
            record_id=company.id,
            action=AuditAction.UPDATE,
        )
        return company
