"""In-process sliding-window rate limits for unauthenticated endpoints (C-13).

Each app process keeps its own counters: with N workers the effective limit is up to
N times higher. That is enough to stop guessing and mail flooding from one client; a
shared store (Redis) is the step up if the app is scaled out.
"""

import math
import time
from collections import deque

from fastapi import HTTPException, status

_MAX_KEYS = 10_000


class SlidingWindowLimiter:
    """At most `limit` hits per key within `window_seconds`."""

    def __init__(self, name: str, limit: int, window_seconds: float) -> None:
        self.name = name
        self.limit = limit
        self.window = window_seconds
        self._hits: dict[str, deque[float]] = {}

    def check(self, key: str) -> None:
        """Count a hit for `key`, or raise 429 with Retry-After when over the limit."""
        now = time.monotonic()
        hits = self._hits.get(key)
        if hits is None:
            if len(self._hits) >= _MAX_KEYS:
                self._prune(now)
            hits = self._hits.setdefault(key, deque())
        while hits and now - hits[0] >= self.window:
            hits.popleft()
        if len(hits) >= self.limit:
            retry_after = max(1, math.ceil(self.window - (now - hits[0])))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests, try again later",
                headers={"Retry-After": str(retry_after)},
            )
        hits.append(now)

    def _prune(self, now: float) -> None:
        for key in [k for k, v in self._hits.items() if not v or now - v[-1] >= self.window]:
            del self._hits[key]
        if len(self._hits) >= _MAX_KEYS:
            # Still full (an attack spread over many keys): start over rather than grow.
            self._hits.clear()

    def reset(self) -> None:
        self._hits.clear()


# Password recovery (C-13).
FORGOT_BY_IP = SlidingWindowLimiter("forgot-ip", limit=10, window_seconds=15 * 60)
FORGOT_BY_EMAIL = SlidingWindowLimiter("forgot-email", limit=3, window_seconds=60 * 60)
RESET_BY_IP = SlidingWindowLimiter("reset-ip", limit=10, window_seconds=15 * 60)

_ALL = (FORGOT_BY_IP, FORGOT_BY_EMAIL, RESET_BY_IP)


def reset_rate_limits() -> None:
    """Forget every counter (tests)."""
    for limiter in _ALL:
        limiter.reset()
