"""Progressive login lockout (password-guessing control).

Complements the DRF scoped throttle: the throttle caps the burst rate
(5 requests/minute per trusted client IP + submitted email) but a slow
guesser still gets ~7,000 tries a day, which is plenty against a weak
password. This module caps the NUMBER of failed password attempts and
adds an escalating cool-down.

Design notes
------------
- Keyed by (email digest, trusted-hop client IP). A shared egress IP
  (Vercel) therefore does not lock every account at once, and one
  attacker cannot lock a victim's account for everybody — the lock is
  bounded to the attacker's own address.
- State lives in Django's cache (LocMemCache by default: per process,
  matching the single-worker deployment; set a shared cache backend
  when the app scales past one worker). Only a SHA-256 prefix of the
  email is stored, the same identifier the throttle already uses.
- Counters are cleared by a successful login, by a correct password on
  an account that still needs email verification, and by a successful
  password reset confirmation.
- Disable with LOGIN_LOCKOUT_ENABLED=False; thresholds and cool-downs
  come from LOGIN_LOCKOUT_TIERS ("failures:seconds,...").
"""
import hashlib
import time

from django.conf import settings
from django.core.cache import cache

from apps.core.throttling import trusted_client_ip

DEFAULT_TIERS: tuple[tuple[int, int], ...] = ((12, 900), (8, 300), (5, 60))
COUNTER_WINDOW_SECONDS = 60 * 60


def lockout_enabled() -> bool:
    return bool(getattr(settings, "LOGIN_LOCKOUT_ENABLED", True))


def lockout_tiers() -> tuple[tuple[int, int], ...]:
    tiers = getattr(settings, "LOGIN_LOCKOUT_TIERS", DEFAULT_TIERS)
    if not tiers:
        return DEFAULT_TIERS
    return tuple(sorted(((int(f), int(s)) for f, s in tiers), reverse=True))


def _digest(email: str) -> str:
    return hashlib.sha256((email or "").strip().lower().encode()).hexdigest()[:20]


def _counter_key(email: str, request) -> str:
    return f"auth-lock-count:{trusted_client_ip(request)}:{_digest(email)}"


def _deadline_key(email: str, request) -> str:
    return f"auth-lock-until:{trusted_client_ip(request)}:{_digest(email)}"


def lockout_seconds(email: str, request) -> int:
    """Seconds the caller must wait before trying again (0 = allowed)."""
    if not lockout_enabled():
        return 0
    deadline = cache.get(_deadline_key(email, request))
    if not deadline:
        return 0
    return max(0, int(round(float(deadline) - time.time())))


def register_failure(email: str, request) -> int:
    """Count one failed attempt; return the cool-down it triggered.

    0 means "no lock": the caller keeps its normal generic error so a
    wrong password is still indistinguishable from an unknown account.
    """
    if not lockout_enabled():
        return 0
    counter = _counter_key(email, request)
    try:
        failures = cache.incr(counter)
    except ValueError:
        cache.set(counter, 1, COUNTER_WINDOW_SECONDS)
        failures = 1
    for threshold, seconds in lockout_tiers():
        if failures >= threshold:
            cache.set(_deadline_key(email, request),
                      time.time() + seconds, seconds)
            return seconds
    return 0


def clear_failures(email: str, request) -> None:
    """Forget the counter after a correct password (or a reset)."""
    cache.delete(_counter_key(email, request))
    cache.delete(_deadline_key(email, request))
