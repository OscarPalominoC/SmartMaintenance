"""Persistence for revoked refresh tokens."""

import time
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import advance_issue_clock, next_issue_us
from app.models import RefreshCutoff, RefreshSession, RevokedToken


@dataclass(frozen=True)
class RevokeResult:
    """Outcome of revoking a refresh-token jti."""

    status: Literal["ok", "reused", "failed"]
    rotated: bool = False
    revoked_at: datetime | None = None


# Tolerated clock step between restarts/hosts when sealing a cut-off (5 minutes).
CLOCK_SKEW_MARGIN_US = 300 * 1_000_000
# Room for the stamps a previous process issued one microsecond apart past its own seed
# (they were lost with it): up to 60 million tokens (C-23).
RESTART_SLACK_US = 60 * 1_000_000
# Set on start-up: every cut-off of this process lies above it (see seed_issue_clock).
_cut_off_floor_us = 0


class RevokedTokenRepository:
    """Single-use refresh tokens: a jti can be revoked exactly once."""

    def __init__(self, session: AsyncSession) -> None:
        """Initialize with an active session."""
        self.session = session

    async def revoke(
        self,
        jti: str,
        user_id: int,
        expires_at: datetime,
        *,
        rotated: bool = True,
        family: str | None = None,
    ) -> RevokeResult:
        """
        Revoke a jti atomically (primary-key insert).

        Returns:
            "ok" when revoked now; "reused" with the earlier revocation when the jti
            was already spent; "failed" for any other integrity error (e.g. the user
            row was deleted meanwhile).
        """
        self.session.add(
            RevokedToken(
                jti=jti,
                user_id=user_id,
                expires_at=expires_at,
                rotated=rotated,
                family=family,
                # App clock (not the DB's now()): the grace window is measured with it.
                revoked_at=datetime.now(UTC),
            )
        )
        try:
            await self.session.commit()
        except IntegrityError:
            await self.session.rollback()
            earlier = await self.session.get(RevokedToken, jti)
            if earlier is None:
                return RevokeResult("failed")
            stamp = earlier.revoked_at
            if stamp is not None and stamp.tzinfo is None:
                stamp = stamp.replace(tzinfo=UTC)
            return RevokeResult("reused", earlier.rotated, stamp)
        await self._purge_expired()
        return RevokeResult("ok")

    async def _purge_expired(self) -> None:
        """
        Best-effort cleanup of revocations whose token has expired anyway.

        Runs in its own transaction after the revocation is committed, so lock
        contention between concurrent refreshes can never fail the refresh itself.
        """
        try:
            now = datetime.now(UTC)
            await self.session.execute(
                delete(RevokedToken)
                .where(RevokedToken.expires_at < now)
                .execution_options(synchronize_session=False)
            )
            await self.session.execute(
                delete(RefreshSession)
                .where(RefreshSession.expires_at < now)
                .execution_options(synchronize_session=False)
            )
            await self.session.commit()
        except SQLAlchemyError:
            await self.session.rollback()

    async def delete_for_user(self, user_id: int) -> None:
        """Remove a user's revocations, sessions and cut-off before the user row is deleted (FK)."""
        await self.session.execute(delete(RevokedToken).where(RevokedToken.user_id == user_id))
        await self.session.execute(delete(RefreshSession).where(RefreshSession.user_id == user_id))
        await self.session.execute(delete(RefreshCutoff).where(RefreshCutoff.user_id == user_id))

    async def cut_off(self, user_id: int) -> None:
        """
        Invalidate every token of the user issued up to now.

        Atomic upsert (concurrent cut-offs never collide) committed together with any
        pending change in the session, e.g. the new password hash.
        """
        dialect = self.session.get_bind().dialect.name
        insert_fn = pg_insert if dialect == "postgresql" else sqlite_insert

        async def stamp_cut_off() -> None:
            # Margin for clock steps (restart with the clock behind, NTP): the cut-off
            # lies above any token issued before it; the issue clock is moved past it
            # so pairs issued afterwards (this device's new pair) stay valid.
            # The margin is measured from the wall clock, not added to the issue clock:
            # repeated cut-offs never push it further ahead (C-23); next_issue_us()
            # still keeps the cut-off above every stamp already issued.
            now_us = max(
                next_issue_us(),
                time.time_ns() // 1000 + CLOCK_SKEW_MARGIN_US,
                _cut_off_floor_us,
            )
            advance_issue_clock(now_us)
            statement = insert_fn(RefreshCutoff).values(user_id=user_id, not_before_us=now_us)
            statement = statement.on_conflict_do_update(
                index_elements=[RefreshCutoff.user_id], set_={"corte_us": now_us}
            )
            await self.session.execute(statement)
            await self.session.commit()

        await stamp_cut_off()
        # Re-stamp after the first commit: a rotation that stamped its pair while the
        # cut-off was still uncommitted (and so passed its re-check) is cut off too.
        await stamp_cut_off()

    async def is_cut_off(self, user_id: int, issued_us: int) -> bool:
        """
        True when a token issued at issued_us predates the user's cut-off.

        Always a fresh column query (never the identity map): another request may
        have committed a newer cut-off during this one.
        """
        cutoff = await self.session.scalar(
            select(RefreshCutoff.not_before_us).where(RefreshCutoff.user_id == user_id)
        )
        return cutoff is not None and issued_us <= cutoff

    async def session_ended(self, user_id: int, issued_us: int, family: str | None) -> bool:
        """
        One query for the per-request check: the token predates the user's cut-off
        (password change, deactivation) or its session family was logged out.
        """
        cutoff = (
            select(RefreshCutoff.not_before_us)
            .where(RefreshCutoff.user_id == user_id)
            .scalar_subquery()
        )
        revoked = (
            select(RefreshSession.revoked).where(RefreshSession.family == family).scalar_subquery()
            if family is not None
            else None
        )
        columns = [cutoff] if revoked is None else [cutoff, revoked]
        row = (await self.session.execute(select(*columns))).one()
        cut = row[0] is not None and issued_us <= int(row[0])
        return cut or (revoked is not None and bool(row[1]))

    async def family_revoked(self, family: str) -> bool:
        """True when the session family was ended by a logout (fresh query)."""
        revoked = await self.session.scalar(
            select(RefreshSession.revoked).where(RefreshSession.family == family)
        )
        return bool(revoked)

    async def revoke_family(self, family: str, user_id: int) -> None:
        """
        End a session family. The marker lasts a full refresh lifetime from now: no
        token of the family can rotate after this, so none can outlive it.
        """
        until = datetime.now(UTC) + timedelta(days=get_settings().jwt_refresh_token_expire_days)
        row = await self.session.get(RefreshSession, family)
        if row is None:
            self.session.add(RefreshSession(family=family, user_id=user_id, revoked=True, expires_at=until))
        else:
            row.revoked = True
            row.expires_at = until
        try:
            await self.session.commit()
        except IntegrityError:
            # A concurrent logout of the same family already stored the marker.
            await self.session.rollback()

    async def claim_grace(self, jti: str) -> bool:
        """Atomically use the one-off lost-response grace of a spent token."""
        result = await self.session.execute(
            update(RevokedToken)
            .where(RevokedToken.jti == jti, RevokedToken.grace_used.is_(False))
            .values(grace_used=True)
            .execution_options(synchronize_session=False)
        )
        await self.session.commit()
        return bool(getattr(result, "rowcount", 0) == 1)


async def seed_issue_clock(session: AsyncSession) -> None:
    """
    At startup, move the issue clock past every stored cut-off: after a restart with
    a clock that is behind, a fresh login must never be stamped before a cut-off.

    The stamps the previous process issued were lost with it. They lie below the latest
    stored cut-off plus the margin plus a few microseconds per token, or below a wall
    clock at most the margin ahead of this one. Every cut-off of this process is kept
    above that floor, so it still covers every token issued before the restart. The
    slack is paid once per start, never added on each cut-off (C-23).
    """
    global _cut_off_floor_us
    latest = await session.scalar(select(func.max(RefreshCutoff.not_before_us)))
    if latest:
        advance_issue_clock(int(latest) + CLOCK_SKEW_MARGIN_US)
        _cut_off_floor_us = int(latest) + CLOCK_SKEW_MARGIN_US + RESTART_SLACK_US
