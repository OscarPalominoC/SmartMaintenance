"""Authentication routes without direct persistence access."""

from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, status

from app.core.config import get_settings
from app.core.dependencies import ClientIP, CurrentUser, SessionDep
from app.core.rate_limit import FORGOT_BY_EMAIL, FORGOT_BY_IP, RESET_BY_IP
from app.schemas import (
    DemoAccountsRead,
    ForgotPasswordRequest,
    LoginRequest,
    LogoutRequest,
    MessageResponse,
    RefreshRequest,
    RegisterRequest,
    ResetPasswordRequest,
    TokenPair,
    UserPreferencesUpdate,
    UserRead,
)
from app.services.auth import AuthService, issue_tokens
from app.services.demo import DemoService
from app.services.email import EmailSender, provide_email_sender
from app.services.password_reset import PasswordResetService, issue_reset_link

router = APIRouter(prefix="/auth", tags=["Authentication"])

EmailSenderDep = Annotated[EmailSender, Depends(provide_email_sender)]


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


@router.get("/demo-accounts", response_model=DemoAccountsRead)
async def demo_accounts(session: SessionDep) -> DemoAccountsRead:
    """
    Public demo logins for the sign-in page (no authentication).

    Empty while DEMO_PASSWORD is unset. These accounts are published on purpose and
    `python -m app.jobs.demo` restores them; they belong to their own demo company only.

    Args:
        session: Async database session.

    Returns:
        DemoAccountsRead model.
    """
    return await DemoService(session).public_accounts(get_settings().demo_password)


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
    return await AuthService(session).profile(actor)


@router.patch("/me/preferences", response_model=UserRead)
async def update_my_preferences(
    payload: UserPreferencesUpdate, actor: CurrentUser, session: SessionDep
) -> UserRead:
    """
    Change the signed-in user's own preferences: alert emails and their language (C-14).

    Args:
        payload: Fields to change; omitted fields keep their value.
        actor: Current active user model.
        session: Active database session.

    Returns:
        UserRead schema with the new values.
    """
    return await AuthService(session).update_preferences(actor, payload)



FORGOT_PASSWORD_ANSWER = "If the address belongs to an active account, a recovery link is on its way"


@router.post("/forgot-password", response_model=MessageResponse, status_code=status.HTTP_202_ACCEPTED)
async def forgot_password(
    payload: ForgotPasswordRequest,
    background: BackgroundTasks,
    ip: ClientIP,
    sender: EmailSenderDep,
) -> MessageResponse:
    """
    Send a password recovery link (C-13).

    Always 202 with the same message, whether or not the address exists. The lookup,
    the token and the email all run after the response, so its timing reveals nothing
    either. Rate limited by client address and by email (429 with Retry-After).

    Args:
        payload: The account email.
        background: Runs the lookup and the delivery after responding.
        ip: Client address.
        sender: Outgoing email.

    Returns:
        A message that does not say whether the account exists.
    """
    FORGOT_BY_IP.check(ip or "unknown")
    FORGOT_BY_EMAIL.check(str(payload.email).lower())
    background.add_task(issue_reset_link, str(payload.email), sender)
    return MessageResponse(message=FORGOT_PASSWORD_ANSWER)


@router.post("/reset-password", response_model=MessageResponse)
async def reset_password(payload: ResetPasswordRequest, session: SessionDep, ip: ClientIP) -> MessageResponse:
    """
    Set a new password with the token of a recovery link (C-13).

    The link works once and for 30 minutes; every session of the user ends. 400 when the
    link is unknown, used or expired; rate limited by client address.

    Args:
        payload: Token and new password.
        session: Async database session.
        ip: Client address.

    Returns:
        Confirmation; the user signs in again with the new password.
    """
    RESET_BY_IP.check(ip or "unknown")
    await PasswordResetService(session).reset(payload.token, payload.new_password, ip)
    return MessageResponse(message="Password changed; sign in with the new password")
