"""Logging filter that redacts obviously sensitive values.

This is defence-in-depth only: code must never log secrets in the
first place. The filter replaces values following common secret keys
in log messages with ``***``.
"""
import logging
import re

_SENSITIVE = re.compile(
    r"(?i)(password|passwd|secret|token|authorization|api[_-]?key)\s*[:=]\s*\S+"
)


class RedactSensitiveFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        try:
            message = record.getMessage()
        except Exception:
            return True
        if _SENSITIVE.search(message):
            record.msg = _SENSITIVE.sub(r"\1=***", message)
            record.args = ()
        return True
