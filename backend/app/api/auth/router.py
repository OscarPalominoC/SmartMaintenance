"""Authentication routes without direct persistence access."""

from datetime import timedelta

from fastapi import APIRouter, HTTPException, status

from app.core.config import get_settings
from app.core.dependencies import CurrentUser, SessionDep
from app.core.security import create_token
from app.schemas import (
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    RoleRead,
    TokenPair,
    UserRead,
)
from app.services.auth import AuthService

router = APIRouter(prefix="/auth", tags=["Authentication"])


def issue_tokens(user_id: int, company_id: int) -> TokenPair:
    """
    Generate access and refresh JWT pair.

    Args:
        user_id: User identifier.
        company_id: Tenant company ID.

    Returns:
        TokenPair model.
    """
    settings = get_settings()
    return TokenPair(
        access_token=create_token(
            user_id,
            company_id,
            "access",
            timedelta(minutes=settings.jwt_access_token_expire_minutes),
        ),
        refresh_token=create_token(
            user_id,
            company_id,
            "refresh",
            timedelta(days=settings.jwt_refresh_token_expire_days),
        ),
    )


@router.post("/register", response_model=TokenPair, status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest, session: SessionDep) -> TokenPair:
    """
    Register tenant company and owner account.

    Args:
        payload: Registration parameters.
        session: Async database session.

    Returns:
        TokenPair model.
    """
    owner = await AuthService(session).register(
        payload.company.name,
        payload.company.nit,
        str(payload.company.email) if payload.company.email else None,
        payload.first_name,
        payload.last_name,
        str(payload.email),
        payload.password,
    )
    return issue_tokens(owner.id, owner.company_id)


@router.post("/login", response_model=TokenPair)
async def login(payload: LoginRequest, session: SessionDep) -> TokenPair:
    """
    Authenticate active user and issue JWT pair.

    Args:
        payload: User credentials.
        session: Async database session.

    Returns:
        TokenPair model.
    """
    user = await AuthService(session).authenticate(str(payload.email), payload.password)
    return issue_tokens(user.id, user.company_id)


@router.post("/refresh", response_model=TokenPair)
async def refresh_tokens(payload: RefreshRequest, session: SessionDep) -> TokenPair:
    """
    Issue fresh token pair using valid refresh token.

    Args:
        payload: Refresh token payload.
        session: Async database session.

    Returns:
        TokenPair model.
    """
    from app.core.security import decode_token

    try:
        data = decode_token(payload.refresh_token)
        if data.get("type") != "refresh":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token type",
            )
        user_id = int(str(data["sub"]))
        company_id = int(str(data["company_id"]))
    except Exception as error:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token",
        ) from error

    return issue_tokens(user_id, company_id)


@router.post("/logout", status_code=status.HTTP_200_OK)
async def logout(actor: CurrentUser) -> dict[str, str]:
    """
    Logout current user session.

    Args:
        actor: Active user model.

    Returns:
        Status message dict.
    """
    return {"message": "Successfully logged out"}


@router.get("/me", response_model=UserRead)
async def me(actor: CurrentUser, session: SessionDep) -> UserRead:
    """
    Return profile of authenticated user including roles and computed permissions.

    Args:
        actor: Current active user model.
        session: Active database session.

    Returns:
        UserRead schema.
    """
    from app.repositories.roles import RoleRepository
    from app.services.permissions import SYSTEM_MODULES

    role_repo = RoleRepository(session)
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

