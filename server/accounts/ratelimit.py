"""Fixed-window rate limits kept in Django's cache (a Postgres table here)."""

import time

from django.core.cache import cache


def allow(bucket: str, key: str, limit: int, window_seconds: int) -> bool:
    """Count one hit for `key` in `bucket`; False once more than `limit` hits fall in the current window."""
    window = int(time.time() // window_seconds)
    name = f"rl:{bucket}:{key}:{window}"
    if cache.add(name, 1, timeout=window_seconds + 5):
        return True
    try:
        count = cache.incr(name)
    except ValueError:  # expired between add and incr
        cache.add(name, 1, timeout=window_seconds + 5)
        return True
    return count <= limit


def client_ip(request) -> str:
    """The caller's address. Cloud Run puts the real one first in X-Forwarded-For. Never stored."""
    fwd = request.META.get("HTTP_X_FORWARDED_FOR", "")
    return fwd.split(",")[0].strip() if fwd else request.META.get("REMOTE_ADDR", "")
