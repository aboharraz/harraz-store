"""WhatsApp Cloud API client (Meta Graph API), password-reset codes only.

The storefront's WhatsApp integration is otherwise link-based (wa.me
deep links opened by the customer or the staff member), which cannot
push a message. A reset code has to be DELIVERED, so this module talks
to the Cloud API directly:

    POST https://graph.facebook.com/<version>/<phone_number_id>/messages

Nothing else in the project sends WhatsApp messages, so the client is
deliberately small: one payload builder, one HTTP call, and error
classification that separates "this deployment is misconfigured" from
"this one number could not receive the message".

Failure policy (see apps.accounts.auth_views.WhatsAppResetRequestView)
---------------------------------------------------------------------
- Not configured at all (no token / phone number id, or the feature is
  off): ``WhatsAppNotConfigured``. The API answers 503
  ``whatsapp_unavailable`` for EVERY caller, before any account lookup,
  so the clear error cannot become an account-enumeration oracle.
- Meta rejected the request for a configuration reason (template not
  approved yet, bad token, bad parameter shape): ``WhatsAppDeliveryError``
  with ``configuration=True``. The view trips a short-lived channel-down
  flag and answers 503 to everyone, so a missing template shows up as a
  clear error instead of silently sending nothing.
- Meta rejected the recipient (not on WhatsApp, blocked, rate limited):
  ``WhatsAppDeliveryError`` with ``configuration=False``. The view keeps
  the generic answer and logs it: telling the caller "that number has no
  WhatsApp" would reveal whether the account exists.

Environment (all optional; the feature stays off until set):
    WHATSAPP_API_ENABLED=true
    WHATSAPP_ACCESS_TOKEN=<system-user token with whatsapp_business_messaging>
    WHATSAPP_PHONE_NUMBER_ID=<Cloud API phone number id>
    WHATSAPP_API_VERSION=v21.0
    WHATSAPP_RESET_TEMPLATE_NAME=password_reset_code
    WHATSAPP_RESET_TEMPLATE_LANG=ar
"""
import json
import logging
import urllib.error
import urllib.request

from django.conf import settings

logger = logging.getLogger(__name__)

DEFAULT_API_VERSION = "v21.0"
DEFAULT_TEMPLATE = "password_reset_code"
DEFAULT_LANG = "ar"
REQUEST_TIMEOUT_SECONDS = 10

# Meta error codes that mean the SENDER side is wrong (bad token, bad
# parameter, template missing / not approved). Any of these makes every
# future send fail too, so the caller trips the channel-down flag.
# Everything else (undeliverable recipient, re-engagement window) is
# about one number and must stay invisible to the API caller.
CONFIGURATION_ERROR_CODES = frozenset({
    3,      # unsupported API version
    10,     # permission denied for this action
    100,    # invalid parameter (payload shape)
    190,    # access token expired / invalid
    200,    # permissions error on the app or token
    131000,  # something went wrong, retry later (generic platform)
    131030,  # recipient phone number not in allowed list (test mode)
    131042,  # business eligibility / payment issue
    132000,  # template parameter count mismatch
    132001,  # template name or language does not exist (not approved yet)
    132005,  # template hydrated text too long
    132007,  # template content violates policy
    132012,  # template parameter format mismatch
})


class WhatsAppNotConfigured(Exception):
    """The WhatsApp channel is not set up in this environment."""


class WhatsAppDeliveryError(Exception):
    """Meta refused the message.

    ``configuration`` is True when the sender side is broken (the error
    will repeat for every recipient), False when it is about this one
    recipient. ``meta_code`` is Meta's numeric code, kept for the logs
    and the audit metadata; it is never shown to a customer.
    """

    def __init__(self, message, *, meta_code=None, configuration=False):
        super().__init__(message)
        self.meta_code = meta_code
        self.configuration = configuration


def _setting(name, default):
    value = getattr(settings, name, None)
    return default if value in (None, "") else value


def api_enabled() -> bool:
    return bool(getattr(settings, "WHATSAPP_API_ENABLED", False))


def access_token() -> str:
    return str(_setting("WHATSAPP_ACCESS_TOKEN", "") or "").strip()


def phone_number_id() -> str:
    return str(_setting("WHATSAPP_PHONE_NUMBER_ID", "") or "").strip()


def api_version() -> str:
    return str(_setting("WHATSAPP_API_VERSION", DEFAULT_API_VERSION) or
               DEFAULT_API_VERSION).strip()


def template_name() -> str:
    return str(_setting("WHATSAPP_RESET_TEMPLATE_NAME", DEFAULT_TEMPLATE) or
               DEFAULT_TEMPLATE).strip()


def template_language() -> str:
    return str(_setting("WHATSAPP_RESET_TEMPLATE_LANG", DEFAULT_LANG) or
               DEFAULT_LANG).strip()


def configured() -> bool:
    """True only when every value needed to send is present."""
    return bool(api_enabled() and access_token() and phone_number_id()
                and template_name() and template_language())


def to_e164(phone: str) -> str:
    """Egyptian local number (01xxxxxxxxx) -> international digits.

    Meta wants the number without '+', e.g. 201012345678. Callers pass
    an already-normalised number (apps.customers.models
    .normalize_egyptian_phone); anything else is rejected here rather
    than sent to Meta as garbage.
    """
    digits = "".join(ch for ch in str(phone or "") if ch.isdigit())
    if digits.startswith("00"):
        digits = digits[2:]
    if digits.startswith("20"):
        rest = digits[2:]
        if len(rest) == 10 and rest.startswith("1"):
            return digits
        if len(rest) == 11 and rest.startswith("0"):
            return "20" + rest[1:]
        raise ValueError("not an Egyptian mobile number")
    if len(digits) == 11 and digits.startswith("01"):
        return "20" + digits[1:]
    if len(digits) == 10 and digits.startswith("1"):
        return "20" + digits
    raise ValueError("not an Egyptian mobile number")


def build_reset_code_payload(phone: str, code: str) -> dict:
    """Cloud API body for the approved AUTHENTICATION template.

    Meta requires the code TWICE for an authentication template: once as
    the body parameter ({{1}}) and once as the OTP button parameter
    (sub_type "url", index "0"). Sending it only in the body answers
    132000 (parameter count mismatch).
    """
    return {
        "messaging_product": "whatsapp",
        "recipient_type": "individual",
        "to": to_e164(phone),
        "type": "template",
        "template": {
            "name": template_name(),
            "language": {"code": template_language()},
            "components": [
                {
                    "type": "body",
                    "parameters": [{"type": "text", "text": code}],
                },
                {
                    "type": "button",
                    "sub_type": "url",
                    "index": "0",
                    "parameters": [{"type": "text", "text": code}],
                },
            ],
        },
    }


def _parse_meta_error(raw: bytes) -> tuple[int | None, str]:
    """Meta's error envelope: {"error": {"message":…, "code":…}}."""
    try:
        body = json.loads(raw.decode("utf-8", "replace") or "{}")
    except (ValueError, AttributeError):
        return None, ""
    error = body.get("error") if isinstance(body, dict) else None
    if not isinstance(error, dict):
        return None, ""
    code = error.get("code")
    try:
        code = int(code)
    except (TypeError, ValueError):
        code = None
    return code, str(error.get("message") or "")[:300]


def send_reset_code(phone: str, code: str) -> str:
    """Send the code; return Meta's message id.

    Raises WhatsAppNotConfigured when the channel is off, and
    WhatsAppDeliveryError when Meta refuses (classified).
    """
    if not configured():
        raise WhatsAppNotConfigured(
            "WhatsApp is not configured: set WHATSAPP_API_ENABLED, "
            "WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, "
            "WHATSAPP_RESET_TEMPLATE_NAME and WHATSAPP_RESET_TEMPLATE_LANG.")
    payload = build_reset_code_payload(phone, code)
    url = (f"https://graph.facebook.com/{api_version()}/"
           f"{phone_number_id()}/messages")
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {access_token()}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request,
                                    timeout=REQUEST_TIMEOUT_SECONDS) as resp:
            body = json.loads(resp.read().decode("utf-8", "replace") or "{}")
    except urllib.error.HTTPError as exc:
        raw = exc.read() if hasattr(exc, "read") else b""
        meta_code, meta_message = _parse_meta_error(raw)
        # The plain code is never logged; the recipient is masked.
        logger.warning(
            "WhatsApp reset message refused: status=%s meta_code=%s to=%s reason=%s",
            exc.code, meta_code, _mask(phone), meta_message or "no message")
        raise WhatsAppDeliveryError(
            f"WhatsApp refused the message (status {exc.code}, "
            f"Meta code {meta_code}).",
            meta_code=meta_code,
            configuration=meta_code in CONFIGURATION_ERROR_CODES,
        ) from None
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        logger.warning("WhatsApp reset message failed: %s", exc.__class__.__name__)
        raise WhatsAppDeliveryError(
            "WhatsApp could not be reached.", configuration=False) from None
    except ValueError:
        raise WhatsAppDeliveryError(
            "WhatsApp answered with an unreadable body.",
            configuration=True) from None

    messages = body.get("messages") if isinstance(body, dict) else None
    if isinstance(messages, list) and messages:
        return str(messages[0].get("id") or "")
    return ""


def _mask(phone: str) -> str:
    digits = "".join(ch for ch in str(phone or "") if ch.isdigit())
    return f"***{digits[-4:]}" if len(digits) >= 4 else "***"
