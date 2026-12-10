"""Audit recording with recursive metadata sanitization.

Sanitization walks dictionaries AND lists/tuples at any depth and
drops every key that looks like a credential, in any casing and with
dash/underscore/space variants (e.g. ``PaSsWoRd``, ``API_KEY``,
``client-secret``, ``accessToken``).
"""
import re

from .models import AuditLog, AuditResult

_SENSITIVE_SUBSTRINGS = (
    "password",
    "passwd",
    "secret",
    "token",
    "credential",
    "private_key",
    "privatekey",
    "api_key",
    "apikey",
    "authorization",
    "auth_token",
    "cookie",
    "session_id",
    "sessionid",
    "bearer",
    "otp",
    "passcode",
    "pwd",
)


def _is_sensitive_key(key) -> bool:
    normalized = re.sub(r"[\s\-]+", "_", str(key).strip().lower())
    # camelCase: accessToken -> access_token
    normalized = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", normalized).lower()
    if normalized in {"auth", "pin"}:
        return True
    return any(part in normalized for part in _SENSITIVE_SUBSTRINGS)


def sanitize_metadata(value):
    """Recursively sanitize dicts and lists; drop sensitive keys."""
    if isinstance(value, dict):
        return {
            key: sanitize_metadata(item)
            for key, item in value.items()
            if not _is_sensitive_key(key)
        }
    if isinstance(value, (list, tuple)):
        return [sanitize_metadata(item) for item in value]
    return value


def record_audit(
    *,
    actor=None,
    action: str,
    target_type: str = "",
    target_id: str = "",
    result: str = AuditResult.SUCCESS,
    metadata: dict | None = None,
) -> AuditLog:
    return AuditLog.objects.create(
        actor=actor,
        action=action,
        target_type=target_type,
        target_id=str(target_id) if target_id != "" else "",
        result=result,
        metadata=sanitize_metadata(metadata) or {},
    )
