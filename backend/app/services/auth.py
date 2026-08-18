"""Authentication business operations."""

from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password, verify_password
from app.models import Company, Role, User, UserRole
from app.repositories.companies import CompanyRepository
from app.repositories.users import UserRepository


class AuthService:
    """Use cases for user authentication and tenant registration."""

    def __init__(self, session: AsyncSession) -> None:
        """
        Initialize AuthService.

        Args:
            session: Database session.
        """
        self.session = session
        self.users = UserRepository(session)
        self.companies = CompanyRepository(session)

    async def authenticate(self, email: str, password: str) -> User:
        """
        Validate credentials and record successful login timestamp.

        Args:
            email: User email address.
            password: Plain text password.

        Returns:
            Authenticated User model.
        """
        user = await self.users.by_email(email)
        if not user or not user.active or not verify_password(password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password",
            )
        user.last_login = datetime.now(UTC)
        await self.session.commit()

        from app.enums import AuditAction
        from app.services.audit import AuditService

        await AuditService(self.session).log_event(
            user_id=user.id,
            table_name="usuarios",
            record_id=user.id,
            action=AuditAction.LOGIN,
        )
        return user

    async def register(
        self,
        company_name: str,
        nit: str | None,
        company_email: str | None,
        first_name: str,
        last_name: str | None,
        email: str,
        password: str,
    ) -> User:
        """
        Register a new tenant company and owner account atomically.

        Args:
            company_name: Name of the company.
            nit: Tax identification string.
            company_email: Company contact email.
            first_name: Owner first name.
            last_name: Owner last name.
            email: Owner email address.
            password: Owner account password.

        Returns:
            Created owner User entity.
        """
        if await self.users.by_email(email):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email already registered",
            )

        company = Company(name=company_name, nit=nit, email=company_email)
        self.session.add(company)
        await self.session.flush()

        owner = User(
            company_id=company.id,
            first_name=first_name,
            last_name=last_name,
            email=email,
            password_hash=hash_password(password),
            is_owner=True,
        )
        self.session.add(owner)
        await self.session.flush()

        company.owner_id = owner.id

        roles = [
            Role(
                company_id=company.id,
                code=code,
                name=code.replace("_", " ").title(),
                system=True,
            )
            for code in (
                "OWNER",
                "ADMIN",
                "WORKSHOP_MANAGER",
                "SUPERVISOR",
                "FIELD_TECHNICIAN",
                "EXTERNAL_CLIENT",
            )
        ]
        self.session.add_all(roles)
        await self.session.flush()

        self.session.add_all(
            [
                UserRole(user_id=owner.id, role_id=role.id)
                for role in roles
                if role.code in {"OWNER", "ADMIN"}
            ]
        )

        try:
            await self.session.commit()
        except Exception as error:
            await self.session.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Company registration failed due to existing name or NIT",
            ) from error

        await self.session.refresh(owner)
        return owner
