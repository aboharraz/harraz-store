"""Standard DRF error envelope.

Responses contain a stable ``error`` object with a machine code and a
human message. Stack traces, SQL, and internal details are never
exposed to clients; unexpected errors return a generic 500 body and
are logged server-side.

Rate limits (2026-12-14): every throttled response now carries a
``Retry-After`` header and the same value inside
``error.details.retry_after`` so the client can show a real countdown
instead of a vague "too many attempts". Throttle responses use the
stable code ``rate_limited``; account lockouts keep their own code
(``account_locked``) because the copy and the remedy differ.
"""
import logging

from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

logger = logging.getLogger(__name__)


def _retry_after(exc):
    """Whole seconds the caller should wait, from a throttle/lockout."""
    wait = getattr(exc, "wait", None)
    if wait is None:
        return None
    try:
        return max(1, int(round(float(wait))))
    except (TypeError, ValueError):
        return None


def standard_exception_handler(exc, context):
    response = drf_exception_handler(exc, context)
    if response is not None:
        detail = response.data
        message = "Request could not be processed."
        if isinstance(detail, dict) and "detail" in detail:
            message = str(detail["detail"])
        details = dict(detail) if isinstance(detail, dict) else {}
        code = getattr(exc, "default_code", "error")
        retry_after = _retry_after(exc)
        if retry_after is not None:
            response["Retry-After"] = str(retry_after)
            details["retry_after"] = retry_after
            if code == "throttled":
                code = "rate_limited"
        response.data = {
            "error": {
                "code": code,
                "message": message,
                "details": details,
            }
        }
        return response
    logger.exception("Unhandled API exception", exc_info=exc)
    return Response(
        {"error": {"code": "server_error", "message": "Internal server error.", "details": {}}},
        status=500,
    )
