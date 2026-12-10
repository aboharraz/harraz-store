"""FawryPay provider adapter — INTEGRATION BOUNDARY, NOT YET ACTIVE.

Status (2026-12-07): BLOCKED on merchant onboarding. No Fawry merchant
credentials, API access or sandbox account exist for HARRAZ STORE, so:

* ``is_configured()`` is False in every current environment;
* every operation raises :class:`FawryNotConfigured` before any network
  or state change — no payment reference is ever fabricated, and no
  payment is ever simulated as successful;
* the storefront keeps the Fawry option disabled/unavailable
  (``fawryConfig.enabled = false`` in the frontend checkout config).

Activation requires ALL of the following (owner actions, in order):
1. A signed FawryPay merchant agreement for HARRAZ STORE and a live
   (and ideally sandbox) merchant account.
2. These environment variables set in the deployment environment
   (never in code, never committed):
     FAWRY_MERCHANT_CODE, FAWRY_SECURITY_KEY,
     FAWRY_BASE_URL (official API base from the merchant contract),
     FAWRY_RETURN_URL, FAWRY_CALLBACK_URL (public HTTPS webhook URL).
3. Implementing ``create_charge`` / ``verify_webhook_signature`` below
   against Fawry's OFFICIAL integration documentation supplied with
   the merchant account (request field order and the signature
   algorithm are contract details — they are deliberately NOT guessed
   here), following the mock provider's proven pattern in
   apps/payments/services.py (HMAC-style signature check before any
   state change, WebhookEvent idempotency on (provider, event_id)).
4. Adding ``FAWRY`` to PaymentMethod via a NEW migration (choices
   change) — a schema change that needs explicit owner approval; it
   is intentionally NOT done by this module.
5. Sandbox end-to-end tests: success, failure, pending, expiry —
   verifying an unverified payment NEVER confirms a reservation —
   before enabling the storefront flag.

State mapping (existing models only, no new statuses): a Fawry charge
creates a PaymentAttempt in PENDING; the verified webhook moves it to
CONFIRMED / FAILED / EXPIRED (AttemptStatus already has all four);
stock reservation happens only on CONFIRMED, via the existing
order services.
"""
import os

PROVIDER_NAME = "fawry"

REQUIRED_ENV_VARS = (
    "FAWRY_MERCHANT_CODE",
    "FAWRY_SECURITY_KEY",
    "FAWRY_BASE_URL",
    "FAWRY_RETURN_URL",
    "FAWRY_CALLBACK_URL",
)


class FawryNotConfigured(RuntimeError):
    """Raised by every Fawry entry point until real credentials exist."""


def missing_configuration(env: dict | None = None) -> list[str]:
    """Names of required env vars that are unset/empty (never values)."""
    source = os.environ if env is None else env
    return [name for name in REQUIRED_ENV_VARS if not source.get(name)]


def is_configured(env: dict | None = None) -> bool:
    return not missing_configuration(env)


def _require_configured() -> None:
    missing = missing_configuration()
    if missing:
        raise FawryNotConfigured(
            "Fawry is not configured; missing environment variables: "
            + ", ".join(missing)
        )


def create_charge(*, order_number: str, amount_minor: int,
                  idempotency_key: str) -> dict:
    """Create a Fawry charge and return the provider reference.

    Not implemented until activation steps 1–3 above are complete.
    The idempotency key maps to PaymentAttempt.idempotency_key so a
    retried request can never create a second charge for one order.
    """
    _require_configured()
    raise NotImplementedError(
        "Implement against Fawry's official merchant documentation "
        "during activation; do not guess the request/signature format."
    )


def verify_webhook_signature(*, headers: dict, body: bytes) -> bool:
    """Verify a Fawry callback before ANY state change is allowed.

    Same contract as the mock provider: invalid signature → reject
    (401) with no state change; valid events are recorded once via
    WebhookEvent's (provider, event_id) uniqueness.
    """
    _require_configured()
    raise NotImplementedError(
        "Implement against Fawry's official merchant documentation "
        "during activation; unverified callbacks must never confirm."
    )
