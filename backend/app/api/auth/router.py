"""Authentication routes without direct persistence access."""

from fastapi import APIRouter, status

from app.core.dependencies import CurrentUser, SessionDep
from app.schemas import (
    LoginRequest,
    LogoutRequest,
    MessageResponse,
    RefreshRequest,
    RegisterRequest,
    RoleRead,
    TokenPair,
    UserRead,
)
from app.services.auth import AuthService, issue_tokens

router = APIRouter(prefix="/auth", tags=["Authentication"])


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
    Rotate a refresh token: the presented one is revoked and a new pair is issued.

    Args:
        payload: Refresh token payload.
        session: Async database session.

    Returns:
        TokenPair model.
    """
    return await AuthService(session).rotate_refresh_token(payload.refresh_token)


@router.post("/logout", response_model=MessageResponse, status_code=status.HTTP_200_OK)
async def logout(session: SessionDep, payload: LogoutRequest | None = None) -> MessageResponse:
    """
    End the session: revoke the given refresh token (C-04).

    No access token is required: it may already be expired, and the refresh token
    is the credential being given up. Idempotent.

    Args:
        session: Async database session.
        payload: Optional refresh token to revoke.

    Returns:
        Confirmation message.
    """
    if payload and payload.refresh_token:
        await AuthService(session).revoke_refresh_token(
            payload.refresh_token, end_family=not payload.only_this_token
        )
    return MessageResponse(message="Successfully logged out")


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

