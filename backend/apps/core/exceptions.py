"""Standard DRF error envelope.

Responses contain a stable ``error`` object with a machine code and a
human message. Stack traces, SQL, and internal details are never
exposed to clients; unexpected errors return a generic 500 body and
are logged server-side.
"""
import logging

from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

logger = logging.getLogger(__name__)


def standard_exception_handler(exc, context):
    response = drf_exception_handler(exc, context)
    if response is not None:
        detail = response.data
        message = "Request could not be processed."
        if isinstance(detail, dict) and "detail" in detail:
            message = str(detail["detail"])
        response.data = {
            "error": {
                "code": getattr(exc, "default_code", "error"),
                "message": message,
                "details": detail if isinstance(detail, dict) else {},
            }
        }
        return response
    logger.exception("Unhandled API exception", exc_info=exc)
    return Response(
        {"error": {"code": "server_error", "message": "Internal server error.", "details": {}}},
        status=500,
    )
