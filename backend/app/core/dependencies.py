"""FastAPI dependencies for authentication, RBAC authorization and tenant isolation."""

from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from jwt import InvalidTokenError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decode_token
from app.database.session import get_session
from app.models import User
from app.repositories.revoked_tokens import RevokedTokenRepository
from app.repositories.roles import RoleRepository
from app.repositories.users import UserRepository

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")
SessionDep = Annotated[AsyncSession, Depends(get_session)]


async def get_current_user(
    session: SessionDep, token: Annotated[str, Depends(oauth2_scheme)]
) -> User:
    """Return the active user represented by an access JWT."""
    try:
        payload = decode_token(token)
        if payload.get("type") != "access":
            raise InvalidTokenError("wrong token type")
        user_id = int(str(payload["sub"]))
        issued_us = int(str(payload.get("ts") or 0))
        family = str(payload["fam"]) if payload.get("fam") else None
    except (InvalidTokenError, KeyError, ValueError) as error:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token") from error
    user = await UserRepository(session).get(user_id)
    if not user or not user.active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Inactive or invalid user")
    # Logout (family revoked) and password change or deactivation (cut-off) end access
    # tokens at once, not when they expire (C-04). One query per request.
    if await RevokedTokenRepository(session).session_ended(user.id, issued_us, family):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def get_client_ip(request: Request) -> str | None:
    """
    Client address for the audit log (C-08).

    Behind the reverse proxy uvicorn runs with --proxy-headers and only trusts
    X-Forwarded-For from FORWARDED_ALLOW_IPS, so request.client is the real client.
    """
    return request.client.host if request.client else None


ClientIP = Annotated[str | None, Depends(get_client_ip)]


def require_owner() -> Callable[..., object]:
    """Require that the authenticated user is the company owner."""

    async def dependency(user: CurrentUser) -> User:
        if not user.is_owner:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Exclusive owner permission required",
            )
        return user

    return dependency


def require_owner_or_admin() -> Callable[..., object]:
    """Require the company owner or a user holding the ADMIN role."""

    async def dependency(user: CurrentUser, session: SessionDep) -> User:
        if await RoleRepository(session).can_view_audit(user):
            return user
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Owner or administrator permission required",
        )

    return dependency


def require_permission(module_code: str, action: str) -> Callable[..., object]:
    """
    Validate that the authenticated user possesses the required granular permission.

    Args:
        module_code: System module code (e.g. 'WORK_ORDERS', 'EQUIPMENT', 'USERS').
        action: Granular action ('read', 'write', 'delete', 'approve').
    """

    async def dependency(user: CurrentUser, session: SessionDep) -> User:
        # Owner bypasses permission checks with full authority
        if user.is_owner:
            return user

        user_perms = await RoleRepository(session).get_user_permissions(user.id)
        mod_perms = user_perms.get(module_code, {})
        if not mod_perms.get(action, False):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Permission denied: Requires {module_code}.{action}",
            )
        return user

    return dependency
