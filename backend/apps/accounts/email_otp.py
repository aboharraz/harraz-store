"""Email OTP verification codes (retail + wholesale registration).

Enabled only when settings.EMAIL_OTP_REQUIRED is true (env
EMAIL_OTP_REQUIRED). While SMTP is not configured it stays false
and registration keeps the previous active+session behaviour, so
nobody is blocked. When enabled, new accounts are inactive until
the 6-digit code emailed here is verified.

Codes: generated with ``secrets``, stored only as a Django
password hash, valid 10 minutes, max 5 wrong attempts, single use;
issuing a new code consumes all previous unconsumed codes. The
plain code is never logged or audit-recorded.
"""
import hashlib
import logging
import secrets
import time
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.core.cache import cache
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone

from .models import EmailVerificationCode

logger = logging.getLogger(__name__)

CODE_TTL = timedelta(minutes=10)
MAX_ATTEMPTS = 5
DEFAULT_RESEND_COOLDOWN_SECONDS = 60


def resend_cooldown_seconds() -> int:
    """Server-enforced resend cooldown (the UI mirrors it)."""
    return max(0, int(getattr(
        settings, "EMAIL_OTP_RESEND_COOLDOWN_SECONDS",
        DEFAULT_RESEND_COOLDOWN_SECONDS)))


def _cooldown_key(email: str) -> str:
    digest = hashlib.sha256((email or "").strip().lower().encode()).hexdigest()[:20]
    return f"otp-resend:{digest}"


def mark_code_issued(email: str) -> None:
    """Start the resend cooldown for this address.

    Called whenever a code is mailed, so the cooldown is measured from
    the LAST email sent — including the one issued by registration.
    """
    seconds = resend_cooldown_seconds()
    if seconds <= 0:
        return
    cache.set(_cooldown_key(email), time.time() + seconds, seconds)


def resend_cooldown_remaining(email: str) -> int:
    """Seconds left before another code may be mailed (0 = allowed)."""
    deadline = cache.get(_cooldown_key(email))
    if not deadline:
        return 0
    return max(0, int(round(float(deadline) - time.time())))


def remaining_attempts(user) -> int:
    """Wrong-code tries left on the newest unconsumed code (0 = none)."""
    record = (
        EmailVerificationCode.objects
        .filter(user=user, consumed_at__isnull=True)
        .order_by("-created_at")
        .first()
    )
    if record is None:
        return 0
    return max(0, record.max_attempts - record.attempts)


def otp_required() -> bool:
    return bool(getattr(settings, "EMAIL_OTP_REQUIRED", False))


def issue_email_code(user) -> EmailVerificationCode:
    """Invalidate old codes, create + email a fresh 6-digit code.

    Mail failures are logged (without the code) and swallowed: the
    account stays inactive and the resend endpoint can retry, which
    beats a 500 that leaves a half-registered duplicate email.
    """
    code = f"{secrets.randbelow(1_000_000):06d}"
    now = timezone.now()
    with transaction.atomic():
        EmailVerificationCode.objects.filter(
            user=user, consumed_at__isnull=True,
        ).update(consumed_at=now)
        record = EmailVerificationCode.objects.create(
            user=user,
            code_hash=make_password(code),
            expires_at=now + CODE_TTL,
            max_attempts=MAX_ATTEMPTS,
        )
    try:
        send_mail(
            subject="HARRAZ STORE — رمز تأكيد البريد / Email verification code",
            message=(
                "رمز تأكيد بريدك الإلكتروني في HARRAZ STORE هو:\n"
                f"{code}\n"
                "الرمز صالح لمدة 10 دقائق. إذا لم تطلب هذا الرمز، "
                "تجاهل هذه الرسالة.\n\n"
                "Your HARRAZ STORE email verification code is:\n"
                f"{code}\n"
                "It is valid for 10 minutes. If you did not request "
                "this code, ignore this email."
            ),
            from_email=None,
            recipient_list=[user.email],
            fail_silently=False,
        )
    except Exception:
        logger.exception(
            "Failed to send email verification code to user %s", user.pk)
    mark_code_issued(user.email)
    return record


def verify_email_code(user, code: str) -> tuple[bool, str | None]:
    """Check a submitted code. Returns (ok, error_code).

    error_code is one of invalid_code / expired_code /
    too_many_attempts. On success the code is consumed and the
    account is activated with email_verified=True.
    """
    code = (code or "").strip()
    # A deactivated account (staff action) that has logged in before
    # must not be re-enabled by an emailed code. Only a never-logged-in
    # registration awaiting verification is activated here.
    if not user.is_active and user.last_login is not None:
        return False, "invalid_code"
    with transaction.atomic():
        record = (
            EmailVerificationCode.objects.select_for_update()
            .filter(user=user, consumed_at__isnull=True)
            .order_by("-created_at")
            .first()
        )
        if record is None:
            return False, "invalid_code"
        if record.attempts >= record.max_attempts:
            return False, "too_many_attempts"
        if timezone.now() > record.expires_at:
            return False, "expired_code"
        if not code.isdigit() or not check_password(code, record.code_hash):
            record.attempts += 1
            record.save(update_fields=["attempts"])
            if record.attempts >= record.max_attempts:
                return False, "too_many_attempts"
            return False, "invalid_code"
        record.consumed_at = timezone.now()
        record.save(update_fields=["consumed_at"])
        user.is_active = True
        user.email_verified = True
        user.save(update_fields=["is_active", "email_verified", "updated_at"])
        return True, None
