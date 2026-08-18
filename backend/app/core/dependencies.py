"""FastAPI dependencies for authentication and tenant isolation."""

from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jwt import InvalidTokenError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decode_token
from app.database.session import get_session
from app.models import User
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
    except (InvalidTokenError, KeyError, ValueError) as error:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token") from error
    user = await UserRepository(session).get(user_id)
    if not user or not user.active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Inactive or invalid user")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_owner_or_admin() -> Callable[..., object]:
    """Require the company owner; role permissions can be expanded in this dependency."""

    async def dependency(user: CurrentUser) -> User:
        if not user.is_owner:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, "Owner or administrator permission required"
            )
        return user

    return dependency
