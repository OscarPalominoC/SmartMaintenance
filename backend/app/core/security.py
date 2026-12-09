"""Password hashing and JWT handling."""

import asyncio
import threading
import time
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import jwt
from pwdlib import PasswordHash

from app.core.config import get_settings

password_hash = PasswordHash.recommended()


def hash_password(password: str) -> str:
    """Hash a user-provided password."""
    return password_hash.hash(password)


def verify_password(password: str, hashed_password: str) -> bool:
    """Verify a password against its stored hash."""
    return password_hash.verify(password, hashed_password)


async def hash_password_async(password: str) -> str:
    """hash_password in a worker thread: argon2 must not stall the event loop (C-25)."""
    return await asyncio.to_thread(hash_password, password)


async def verify_password_async(password: str, hashed_password: str) -> bool:
    """verify_password in a worker thread: argon2 must not stall the event loop (C-25)."""
    return await asyncio.to_thread(verify_password, password, hashed_password)


_last_issue_us = 0
_issue_lock = threading.Lock()


def next_issue_us() -> int:
    """
    Strictly increasing microsecond stamp (per process) for token issue times and
    cut-offs: a token issued after a cut-off always has a larger stamp, even with a
    coarse clock or a clock stepped back by NTP.

    Deployment constraint: the image runs a single uvicorn process (Dockerfile CMD).
    With several workers or replicas this ordering would need a shared source
    (e.g. a database sequence) instead.
    """
    global _last_issue_us
    with _issue_lock:
        _last_issue_us = max(time.time_ns() // 1000, _last_issue_us + 1)
        return _last_issue_us


def advance_issue_clock(min_us: int) -> None:
    """Never stamp at or below min_us (seeded at startup from the stored cut-offs)."""
    global _last_issue_us
    with _issue_lock:
        _last_issue_us = max(_last_issue_us, min_us)


def create_token(
    user_id: int,
    company_id: int,
    token_type: str,
    expires_delta: timedelta,
    issued_us: int | None = None,
    family: str | None = None,
) -> str:
    """Create a signed JWT for one user and tenant."""
    settings = get_settings()
    payload: dict[str, object] = {
        "sub": str(user_id),
        "company_id": company_id,
        "type": token_type,
        "exp": datetime.now(UTC) + expires_delta,
        # Unique id: lets a refresh token be revoked after one use (C-04).
        "jti": uuid4().hex,
        # Issue time in microseconds: per-user cut-offs revoke tokens issued before them.
        "ts": issued_us if issued_us is not None else next_issue_us(),
    }
    if family:
        # Session family (in access and refresh tokens): every token of one login
        # shares it, so a logout ends the whole chain, access included (C-04).
        payload["fam"] = family
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_token(token: str) -> dict[str, object]:
    """Validate and decode a JWT."""
    settings = get_settings()
    return jwt.decode(token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
