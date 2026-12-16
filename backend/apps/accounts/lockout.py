"""Progressive login lockout (password-guessing control).

Complements the DRF scoped throttle: the throttle caps the burst rate
(5 requests/minute per trusted client IP + submitted email) but a slow
guesser still gets ~7,000 tries a day, which is plenty against a weak
password. This module caps the NUMBER of failed password attempts and
adds an escalating cool-down.

Design notes
------------
- State lives in PostgreSQL (apps.accounts.models.LoginLockout), NOT
  the cache. Security audit 2026-12-16 proved the cache version did
  not trigger in production: 8 wrong-password attempts through both
  the Vercel rewrite and the Render origin produced no lock, because
  the per-process LocMem cache and/or the trusted-hop IP key are not
  stable across the Vercel -> Cloudflare -> Render chain. A DB row
  survives workers, restarts and IP rotation.
- Two counters per account: (email digest, client IP) with the
  escalating tiers, and an account-wide counter (client_ip="") with
  a higher threshold that catches distributed/IP-rotating guessing.
  The account-wide lock is deliberately harder to trigger so one
  attacker cannot cheaply lock the owner out; password reset stays
  available during any lock.
- Only a SHA-256 prefix of the email is stored, never the address.
- Counters are cleared by a successful login, by a correct password
  on an account that still needs email verification, and by a
  successful password reset confirmation.
- Disable with LOGIN_LOCKOUT_ENABLED=False; thresholds come from
  LOGIN_LOCKOUT_TIERS / LOGIN_LOCKOUT_GLOBAL_TIERS
  ("failures:seconds,...").
- Fail-open on unexpected DB errors: a lockout bug must never take
  sign-in down with it (the throttle still applies).
"""
import hashlib
import logging
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.core.throttling import trusted_client_ip

logger = logging.getLogger(__name__)

DEFAULT_TIERS: tuple[tuple[int, int], ...] = ((12, 900), (8, 300), (5, 60))
DEFAULT_GLOBAL_TIERS: tuple[tuple[int, int], ...] = ((20, 900),)
COUNTER_WINDOW_SECONDS = 60 * 60


def lockout_enabled() -> bool:
    return bool(getattr(settings, "LOGIN_LOCKOUT_ENABLED", True))


def _tiers(setting_name: str, default) -> tuple[tuple[int, int], ...]:
    tiers = getattr(settings, setting_name, default)
    if not tiers:
        return default
    return tuple(sorted(((int(f), int(s)) for f, s in tiers), reverse=True))


def lockout_tiers() -> tuple[tuple[int, int], ...]:
    return _tiers("LOGIN_LOCKOUT_TIERS", DEFAULT_TIERS)


def global_lockout_tiers() -> tuple[tuple[int, int], ...]:
    return _tiers("LOGIN_LOCKOUT_GLOBAL_TIERS", DEFAULT_GLOBAL_TIERS)


def _digest(email: str) -> str:
    return hashlib.sha256((email or "").strip().lower().encode()).hexdigest()[:20]


def _rows(email: str, request):
    from .models import LoginLockout

    digest = _digest(email)
    ip = trusted_client_ip(request)[:64]
    return LoginLockout.objects.filter(
        email_digest=digest, client_ip__in=[ip, ""])


def lockout_seconds(email: str, request) -> int:
    """Seconds the caller must wait before trying again (0 = allowed)."""
    if not lockout_enabled():
        return 0
    try:
        now = timezone.now()
        wait = 0
        for row in _rows(email, request):
            if row.locked_until and row.locked_until > now:
                wait = max(wait, int((row.locked_until - now).total_seconds()) + 1)
        return wait
    except Exception:  # fail open; see module docstring
        logger.exception("login lockout check failed")
        return 0


def _bump(digest: str, client_ip: str, tiers, now) -> int:
    from .models import LoginLockout

    row, _created = LoginLockout.objects.select_for_update().get_or_create(
        email_digest=digest, client_ip=client_ip,
        defaults={"window_started_at": now})
    if (now - row.window_started_at).total_seconds() > COUNTER_WINDOW_SECONDS \
            and not (row.locked_until and row.locked_until > now):
        row.failures = 0
        row.window_started_at = now
        row.locked_until = None
    row.failures += 1
    wait = 0
    for threshold, seconds in tiers:
        if row.failures >= threshold:
            row.locked_until = now + timedelta(seconds=seconds)
            wait = seconds
            break
    row.save(update_fields=["failures", "window_started_at",
                            "locked_until", "updated_at"])
    return wait


def register_failure(email: str, request) -> int:
    """Count one failed attempt; return the cool-down it triggered.

    0 means "no lock": the caller keeps its normal generic error so a
    wrong password is still indistinguishable from an unknown account.
    """
    if not lockout_enabled():
        return 0
    try:
        digest = _digest(email)
        ip = trusted_client_ip(request)[:64]
        now = timezone.now()
        with transaction.atomic():
            wait_ip = _bump(digest, ip, lockout_tiers(), now)
            wait_global = _bump(digest, "", global_lockout_tiers(), now)
        return max(wait_ip, wait_global)
    except Exception:  # fail open; see module docstring
        logger.exception("login lockout register_failure failed")
        return 0


def clear_failures(email: str, request) -> None:
    """Forget the counters after a correct password (or a reset)."""
    try:
        _rows(email, request).delete()
    except Exception:
        logger.exception("login lockout clear failed")
