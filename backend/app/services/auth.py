"""Authentication business operations."""

from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password, verify_password
from app.models import Company, Role, User, UserRole
from app.repositories.companies import CompanyRepository
from app.repositories.users import UserRepository

# Stable 409 details: the frontend maps them to specific messages (authErrors.ts).
EMAIL_TAKEN_DETAIL = "Email already registered"
COMPANY_TAKEN_DETAIL = "Company registration failed due to existing name or NIT"

# Unique constraints as reported by SQLite ("usuarios.correo") and PostgreSQL
# (constraint/index names). Matching on them, not on any "correo" substring,
# keeps user-entered values in the driver message from fooling the classifier.
_EMAIL_CONSTRAINTS = ("usuarios.correo", "ix_usuarios_correo", "usuarios_correo_key")
_COMPANY_CONSTRAINTS = ("empresas.", "empresas_", "ix_empresas_")


def conflict_detail_for(driver_message: str) -> str | None:
    """Map an IntegrityError message to a user-facing 409 detail, or None (not a conflict)."""
    message = driver_message.lower()
    if any(name in message for name in _EMAIL_CONSTRAINTS):
        return EMAIL_TAKEN_DETAIL
    if "unique" in message and any(name in message for name in _COMPANY_CONSTRAINTS):
        return COMPANY_TAKEN_DETAIL
    return None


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
                detail=EMAIL_TAKEN_DETAIL,
            )

        # Every flush and the commit run inside the try: a uniqueness violation can
        # surface at any of them (e.g. two concurrent sign-ups with the same email
        # both passing the pre-check above).
        try:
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

            roles_definitions = [
                ("OWNER", "Propietario / Director General", "Control administrativo y gerencial total"),
                ("ADMIN", "Administrador de Sistema", "Gestión de configuración y usuarios"),
                ("WORKSHOP_MANAGER", "Jefe de Taller / Mantenimiento", "Planificación, asignación y supervisión de mantenimiento"),
                ("SUPERVISOR", "Supervisor de Planta", "Monitoreo operativo e incidencias"),
                ("FIELD_TECHNICIAN", "Técnico / Operario de Mantenimiento", "Ejecución de órdenes de trabajo y reporte de campo"),
                ("OPERATOR", "Operario de Maquinaria", "Operación de equipos y reporte de incidencias"),
                ("EXTERNAL_CLIENT", "Cliente Externo / Auditor", "Visualización de estado y reportes"),
            ]

            roles = [
                Role(
                    company_id=company.id,
                    code=code,
                    name=name,
                    description=desc,
                    system=True,
                    active=True,
                )
                for code, name, desc in roles_definitions
            ]
            self.session.add_all(roles)
            await self.session.flush()

            from app.services.permissions import PermissionService

            await PermissionService(self.session).assign_default_role_permissions(roles)

            for role in roles:
                if role.code == "OWNER":
                    self.session.add(UserRole(user_id=owner.id, role_id=role.id))
            await self.session.flush()

            await self.session.commit()
        except IntegrityError as error:
            # Only a known uniqueness violation is a conflict; anything else
            # (roles, permission catalog, NOT NULL...) stays a 500.
            await self.session.rollback()
            detail = conflict_detail_for(str(error.orig))
            if detail is None:
                raise
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail) from error

        await self.session.refresh(owner)
        return owner
