"""Password reset by WhatsApp one-time code (2026-12-14).

Flow
----
1. ``request``: the customer types a phone number. If exactly one active
   account has that number, a 6-digit code is generated and pushed over
   WhatsApp. The API answer is identical whether or not the number is
   known.
2. ``verify``: the customer types the code. On success the code dies and
   the API returns a short-lived reset TOKEN (random, stored only as a
   SHA-256 hash, bound to that account's row).
3. ``confirm``: the token plus the new password. The token is spent in
   the same transaction that sets the password, so it can never be
   replayed.

Guarantees
----------
- Codes: ``secrets`` random, stored as a Django password hash, 10 minute
  TTL, at most 5 wrong tries, single use, and issuing a new code kills
  every earlier live code of that account.
- Tokens: 32 random bytes, 15 minute TTL, bound to the account row,
  single use.
- Cooldown between sends (server enforced, per phone) plus a daily cap
  per phone, so the endpoint cannot be used to pump WhatsApp messages.
- A shared ``channel_down`` flag lets a misconfigured integration answer
  every caller with the same clear 503 instead of a silent no-op.
- Nothing here logs or returns a plain code or token.
"""
import hashlib
import logging
import secrets
import time
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone

from apps.customers.models import normalize_egyptian_phone

from .models import PasswordResetCode, User

logger = logging.getLogger(__name__)

CODE_TTL = timedelta(minutes=10)
TOKEN_TTL = timedelta(minutes=15)
MAX_ATTEMPTS = 5
DEFAULT_RESEND_COOLDOWN_SECONDS = 60
DEFAULT_DAILY_CAP = 5
DEFAULT_CHANNEL_DOWN_SECONDS = 300

CHANNEL_DOWN_KEY = "pwreset-whatsapp-down"


# -- Settings readers -------------------------------------------------------

def _int_setting(name, default):
    try:
        return max(0, int(getattr(settings, name, default)))
    except (TypeError, ValueError):
        return default


def resend_cooldown_seconds() -> int:
    return _int_setting("WHATSAPP_RESET_RESEND_COOLDOWN_SECONDS",
                        DEFAULT_RESEND_COOLDOWN_SECONDS)


def daily_send_cap() -> int:
    return _int_setting("WHATSAPP_RESET_DAILY_SEND_CAP", DEFAULT_DAILY_CAP)


def channel_down_seconds() -> int:
    return _int_setting("WHATSAPP_RESET_CHANNEL_DOWN_SECONDS",
                        DEFAULT_CHANNEL_DOWN_SECONDS)


def code_ttl() -> timedelta:
    minutes = _int_setting("WHATSAPP_RESET_CODE_TTL_MINUTES", 10)
    return timedelta(minutes=minutes) if minutes > 0 else CODE_TTL


def token_ttl() -> timedelta:
    minutes = _int_setting("WHATSAPP_RESET_TOKEN_TTL_MINUTES", 15)
    return timedelta(minutes=minutes) if minutes > 0 else TOKEN_TTL


def max_attempts() -> int:
    value = _int_setting("WHATSAPP_RESET_MAX_ATTEMPTS", MAX_ATTEMPTS)
    return value or MAX_ATTEMPTS


# -- Cache-backed controls (shared by the "unknown number" path) ------------

def _digest(value: str) -> str:
    return hashlib.sha256((value or "").strip().encode()).hexdigest()[:20]


def _cooldown_key(phone: str) -> str:
    return f"pwreset-cooldown:{_digest(phone)}"


def _daily_key(phone: str) -> str:
    return f"pwreset-daily:{_digest(phone)}:{timezone.localdate().isoformat()}"


def mark_send(phone: str) -> None:
    """Start the cooldown and count one send for this phone.

    Called for EVERY submitted number, whether or not it matched an
    account, so the returned wait time cannot be used to discover which
    numbers are registered.
    """
    seconds = resend_cooldown_seconds()
    if seconds > 0:
        cache.set(_cooldown_key(phone), time.time() + seconds, seconds)
    cap = daily_send_cap()
    if cap > 0:
        key = _daily_key(phone)
        try:
            cache.incr(key)
        except ValueError:
            cache.set(key, 1, 60 * 60 * 26)


def send_cooldown_remaining(phone: str) -> int:
    deadline = cache.get(_cooldown_key(phone))
    if not deadline:
        return 0
    return max(0, int(round(float(deadline) - time.time())))


def sends_today(phone: str) -> int:
    return int(cache.get(_daily_key(phone)) or 0)


def daily_cap_reached(phone: str) -> bool:
    cap = daily_send_cap()
    return cap > 0 and sends_today(phone) >= cap


def channel_down() -> bool:
    """True while a configuration failure is cached (see whatsapp.py)."""
    return bool(cache.get(CHANNEL_DOWN_KEY))


def trip_channel_down() -> None:
    seconds = channel_down_seconds()
    if seconds > 0:
        cache.set(CHANNEL_DOWN_KEY, time.time() + seconds, seconds)


def clear_channel_down() -> None:
    cache.delete(CHANNEL_DOWN_KEY)


# -- Account lookup ---------------------------------------------------------

def find_user_by_phone(raw_phone: str):
    """(user, ambiguous) for a submitted phone number.

    Only ACTIVE accounts are eligible: a deactivated account must not be
    resettable (that was the "disabled account re-enables itself" bug
    class). More than one active account on the same number is treated
    as ambiguous and gets no code at all, because the code cannot be
    bound to the right account.
    """
    phone = normalize_egyptian_phone(raw_phone)
    if not phone:
        return None, False
    matches = list(
        User.objects.filter(phone=phone, is_active=True)
        .order_by("-date_joined")[:2])
    if not matches:
        return None, False
    if len(matches) > 1:
        return None, True
    return matches[0], False


# -- Codes and tokens -------------------------------------------------------

def _new_code() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def issue_code(user) -> str:
    """Kill earlier live codes, store a fresh hash, return the plain code."""
    code = _new_code()
    now = timezone.now()
    with transaction.atomic():
        PasswordResetCode.objects.filter(
            user=user, consumed_at__isnull=True,
        ).update(consumed_at=now)
        PasswordResetCode.objects.create(
            user=user,
            code_hash=make_password(code),
            expires_at=now + code_ttl(),
            max_attempts=max_attempts(),
        )
    return code


def _unmatched_key(phone: str) -> str:
    return f"pwreset-unmatched:{_digest(phone)}"


def note_unmatched_attempt(phone: str) -> int:
    """Count a wrong code for a number with no account; return tries left.

    Without this, an unknown number would answer ``details: {}`` while a
    known number answers ``details: {attempts_remaining: 4}``, and the
    difference would tell an attacker which numbers are registered.
    """
    key = _unmatched_key(phone)
    ttl = int(code_ttl().total_seconds()) or 600
    try:
        count = cache.incr(key)
    except ValueError:
        cache.set(key, 1, ttl)
        count = 1
    return max(0, max_attempts() - count)


def remaining_attempts(user) -> int:
    record = _latest_live(user)
    if record is None:
        return 0
    return max(0, record.max_attempts - record.attempts)


def _latest_live(user):
    return (
        PasswordResetCode.objects
        .filter(user=user, consumed_at__isnull=True, verified_at__isnull=True)
        .order_by("-created_at")
        .first()
    )


def verify_code(user, code: str) -> tuple[bool, str | None, str | None]:
    """Check a submitted code.

    Returns (ok, error_code, reset_token). error_code is one of
    invalid_code / expired_code / too_many_attempts. On success the code
    is burned and a single-use reset token is returned in plain form
    (only its hash is stored).
    """
    submitted = (code or "").strip()
    with transaction.atomic():
        record = (
            PasswordResetCode.objects.select_for_update()
            .filter(user=user, consumed_at__isnull=True,
                    verified_at__isnull=True)
            .order_by("-created_at")
            .first()
        )
        if record is None:
            return False, "invalid_code", None
        if record.attempts >= record.max_attempts:
            return False, "too_many_attempts", None
        if timezone.now() > record.expires_at:
            return False, "expired_code", None
        if not submitted.isdigit() or not check_password(submitted,
                                                         record.code_hash):
            record.attempts += 1
            record.save(update_fields=["attempts"])
            if record.attempts >= record.max_attempts:
                return False, "too_many_attempts", None
            return False, "invalid_code", None
        token = secrets.token_urlsafe(32)
        now = timezone.now()
        record.verified_at = now
        record.reset_token_hash = _hash_token(token)
        record.token_expires_at = now + token_ttl()
        record.save(update_fields=["verified_at", "reset_token_hash",
                                   "token_expires_at"])
    return True, None, token


def _hash_token(token: str) -> str:
    return hashlib.sha256((token or "").encode()).hexdigest()


def consume_token(token: str):
    """(record, error) for a submitted reset token.

    error is invalid_token / expired_token / used_token. The caller sets
    the password and then marks the record consumed inside the same
    transaction (see auth_views.WhatsAppResetConfirmView).
    """
    digest = _hash_token(token)
    if not digest or len(digest) != 64:
        return None, "invalid_token"
    record = (
        PasswordResetCode.objects.select_for_update()
        .select_related("user")
        .filter(reset_token_hash=digest)
        .first()
    )
    if record is None or record.verified_at is None:
        return None, "invalid_token"
    if record.consumed_at is not None:
        return None, "used_token"
    if record.token_expires_at is None or timezone.now() > record.token_expires_at:
        return None, "expired_token"
    return record, None
