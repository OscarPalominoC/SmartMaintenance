"""Authentication business operations."""

import hashlib
import logging
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import (
    create_token,
    hash_password_async,
    next_issue_us,
    verify_password_async,
)
from app.models import Company, Role, User, UserRole
from app.repositories.companies import CompanyRepository
from app.repositories.users import UserRepository
from app.schemas import RoleRead, TokenPair, UserPreferencesUpdate, UserRead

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


logger = logging.getLogger(__name__)

INVALID_REFRESH_DETAIL = "Invalid or expired refresh token"
# Distinct detail: the client waits for another tab's rotated pair only in this case.
REFRESH_REUSED_DETAIL = "Refresh token already used"
# A token spent by a rotation can be presented again, once, for this long (a response
# lost on a weak network, or two tabs racing). Accepted risk: a token stolen within this
# window can fork the family until logout; every grace use is logged for detection.
REUSE_GRACE_SECONDS = 60


def issue_tokens(
    user_id: int, company_id: int, issued_us: int | None = None, family: str | None = None
) -> TokenPair:
    """Generate an access/refresh JWT pair; a new login starts a new session family."""
    settings = get_settings()
    stamp = issued_us if issued_us is not None else next_issue_us()
    family = family or uuid4().hex
    return TokenPair(
        access_token=create_token(
            user_id, company_id, "access",
            timedelta(minutes=settings.jwt_access_token_expire_minutes), stamp, family,
        ),
        refresh_token=create_token(
            user_id, company_id, "refresh",
            timedelta(days=settings.jwt_refresh_token_expire_days), stamp, family,
        ),
    )


@dataclass(frozen=True)
class RefreshClaims:
    """Validated claims of a refresh token."""

    jti: str
    user_id: int
    company_id: int
    expires_at: datetime
    issued_us: int
    family: str | None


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

    async def profile(self, actor: User) -> UserRead:
        """The signed-in user with roles and computed permissions."""
        from app.repositories.roles import RoleRepository
        from app.services.permissions import SYSTEM_MODULES

        role_repo = RoleRepository(self.session)
        roles = await role_repo.get_user_roles(actor.id)
        role_ids = [r.id for r in roles]
        if actor.is_owner:
            permissions = {
                mod_code: {"read": True, "write": True, "delete": True, "approve": True}
                for mod_code, _ in SYSTEM_MODULES
            }
        else:
            permissions = await role_repo.get_user_permissions(actor.id)

        user_read = UserRead.model_validate(actor)
        user_read.role_ids = role_ids
        user_read.role_id = role_ids[0] if role_ids else None
        user_read.roles = [RoleRead.model_validate(r) for r in roles]
        user_read.permissions = permissions
        return user_read

    async def update_preferences(self, actor: User, payload: UserPreferencesUpdate) -> UserRead:
        """Store the user's own alert-email and language preferences (C-14)."""
        changes = payload.model_dump(exclude_unset=True)
        for field, value in changes.items():
            setattr(actor, field, value)
        await self.session.commit()
        await self.session.refresh(actor)
        return await self.profile(actor)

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
        if not user or not user.active or not await verify_password_async(password, user.password_hash):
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
                password_hash=await hash_password_async(password),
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

    def _refresh_claims(self, token: str) -> RefreshClaims:
        """Decode a refresh token or raise 401."""
        from app.core.security import decode_token

        try:
            data = decode_token(token)
            if data.get("type") != "refresh":
                raise ValueError("not a refresh token")
            # Tokens issued before the jti claim (C-04) are keyed by their hash, so a
            # deploy does not sign everyone out and they are still single use.
            return RefreshClaims(
                jti=str(data.get("jti") or hashlib.sha256(token.encode()).hexdigest()),
                user_id=int(str(data["sub"])),
                company_id=int(str(data["company_id"])),
                expires_at=datetime.fromtimestamp(int(str(data["exp"])), UTC),
                issued_us=int(str(data.get("ts") or 0)),
                family=str(data["fam"]) if data.get("fam") else None,
            )
        except Exception as error:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED, detail=INVALID_REFRESH_DETAIL
            ) from error

    async def rotate_refresh_token(self, token: str) -> TokenPair:
        """
        Consume a refresh token and issue a new pair.

        401 for invalid, expired, cut-off or logged-out tokens, inactive users and a
        tenant mismatch. A token spent by a rotation less than REUSE_GRACE_SECONDS ago
        is accepted again: the earlier answer may have been lost on a weak network
        (or two tabs raced), and refusing it would sign field users out. Later reuse
        is rejected with REFRESH_REUSED_DETAIL; it never ends other sessions (C-04).
        """
        from app.repositories.revoked_tokens import RevokedTokenRepository

        claims = self._refresh_claims(token)
        tokens = RevokedTokenRepository(self.session)
        user = await self.users.get(claims.user_id)
        if (
            not user
            or not user.active
            or user.company_id != claims.company_id
            or await tokens.is_cut_off(user.id, claims.issued_us)
            or (claims.family is not None and await tokens.family_revoked(claims.family))
        ):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=INVALID_REFRESH_DETAIL)
        # Read before revoke(): its commit/rollback and the purge expire the instance.
        user_id, company_id = user.id, user.company_id
        result = await tokens.revoke(claims.jti, user_id, claims.expires_at, family=claims.family)
        if result.status == "failed":
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=INVALID_REFRESH_DETAIL)
        if result.status == "reused":
            # Grace only for tokens with a family (so a logout can still end it), once.
            within_grace = (
                result.rotated
                and claims.family is not None
                and result.revoked_at is not None
                and datetime.now(UTC) - result.revoked_at <= timedelta(seconds=REUSE_GRACE_SECONDS)
            )
            if not within_grace or not await tokens.claim_grace(claims.jti):
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=REFRESH_REUSED_DETAIL)
            logger.warning(
                "Refresh token reused within grace: user_id=%s family=%s", user_id, claims.family
            )
        # Stamp first, then re-check: a password change or deactivation that committed
        # while this rotation ran must still end the session.
        issued_us = next_issue_us()
        if await tokens.is_cut_off(user_id, claims.issued_us) or (
            claims.family is not None and await tokens.family_revoked(claims.family)
        ):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=INVALID_REFRESH_DETAIL)
        return issue_tokens(user_id, company_id, issued_us, claims.family)

    async def revoke_refresh_token(self, token: str, end_family: bool = True) -> None:
        """
        Revoke a refresh token on logout.

        The token itself is the credential (whoever holds it could use it anyway), so
        logout works even with an expired access token. Invalid tokens are ignored.
        """
        from app.repositories.revoked_tokens import RevokedTokenRepository

        try:
            claims = self._refresh_claims(token)
        except HTTPException:
            return
        if not await self.users.get(claims.user_id):
            return
        tokens = RevokedTokenRepository(self.session)
        result = await tokens.revoke(
            claims.jti, claims.user_id, claims.expires_at, rotated=False, family=claims.family
        )
        # The family ends only for the live token, or one spent by a rotation within the
        # grace window (its answer may have been lost). An old spent token (from a log, a
        # backup, a stolen device) must not be able to sign the user out of the live
        # session. Tokens issued before C-04 have no family: only their refresh jti is
        # revoked and their access token lives until it expires.
        recently_rotated = (
            result.status == "reused"
            and result.rotated
            and result.revoked_at is not None
            and datetime.now(UTC) - result.revoked_at <= timedelta(seconds=REUSE_GRACE_SECONDS)
        )
        if end_family and claims.family is not None and (result.status == "ok" or recently_rotated):
            await tokens.revoke_family(claims.family, claims.user_id)
