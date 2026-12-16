"""Production settings — fail closed when required secrets are absent."""
import os

from .base import *  # noqa: F401,F403
from .base import env, require_secret_key

DEBUG = False
require_secret_key()

ALLOWED_HOSTS = env.list("DJANGO_ALLOWED_HOSTS", default=[])  # noqa: F405
# Render injects its public hostname; trust exactly that host.
_render_host = os.environ.get("RENDER_EXTERNAL_HOSTNAME", "").strip()
if _render_host and _render_host not in ALLOWED_HOSTS:
    ALLOWED_HOSTS.append(_render_host)
if not ALLOWED_HOSTS or "*" in ALLOWED_HOSTS:
    from django.core.exceptions import ImproperlyConfigured

    raise ImproperlyConfigured(
        "DJANGO_ALLOWED_HOSTS must list explicit hosts in production (no wildcard)."
    )

# CSRF: the storefront origin must be trusted for session-auth POSTs.
CSRF_TRUSTED_ORIGINS = env.list(  # noqa: F405
    "DJANGO_CSRF_TRUSTED_ORIGINS",
    default=["https://harraz-store.vercel.app"],
)

# HTTPS enforcement and hardened cookies (Render terminates TLS and
# forwards the original scheme).
SECURE_SSL_REDIRECT = True
# Render's health checker probes over plain HTTP inside the platform;
# exempt only the liveness endpoint so it can return 200.
SECURE_REDIRECT_EXEMPT = [r"^api/v1/health/$"]
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
# The browser reaches the API same-origin through the Vercel /api
# rewrite (VITE_API_BASE_URL=/api/v1), so Lax is enough and stops the
# cookie travelling on cross-site requests. If the browser ever calls the
# Render URL directly (cross-site), set DJANGO_COOKIE_SAMESITE=None.
#
# Two env names are accepted on purpose: DJANGO_COOKIE_SAMESITE (the
# security-fix name, documented in docs/SECURITY_FIXES_2026-12-14.md) and
# SESSION_COOKIE_SAMESITE (the name the account-hardening patch used), so
# whichever one is already in the Render dashboard keeps working.
_COOKIE_SAMESITE = env(  # noqa: F405
    "DJANGO_COOKIE_SAMESITE",
    default=env("SESSION_COOKIE_SAMESITE", default="Lax"))  # noqa: F405
SESSION_COOKIE_SAMESITE = _COOKIE_SAMESITE
CSRF_COOKIE_SAMESITE = _COOKIE_SAMESITE
SECURE_HSTS_SECONDS = 60 * 60 * 24 * 365  # 1 year; HTTPS confirmed live (audit 2026-12-16).
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = False  # onrender.com subdomain: preload is the platform owner's call, not ours
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# Stronger passwords in production (owner account included).
AUTH_PASSWORD_VALIDATORS = [  # noqa: F405
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
     "OPTIONS": {"min_length": 12}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# Email / SMTP — Brevo-ready (env-only; never commit credentials):
#   EMAIL_HOST (default smtp-relay.brevo.com), EMAIL_PORT (587),
#   EMAIL_USE_TLS (true = STARTTLS), EMAIL_HOST_USER (Brevo login),
#   EMAIL_HOST_PASSWORD (Brevo SMTP key), DEFAULT_FROM_EMAIL
#   (verified Brevo sender; FROM_EMAIL overrides it when set).
# SMTP activates when EMAIL_HOST_USER + EMAIL_HOST_PASSWORD are
# present (or EMAIL_HOST is set explicitly). EMAIL_OTP_REQUIRED
# stays an explicit opt-in: set it true together with the Brevo
# vars once a test mail delivers — never auto-enabled.
# Fail-closed otherwise: the base default is the console backend,
# which writes password-reset/OTP codes to the platform logs and
# delivers nothing — discard mail (dummy) instead of logging live
# codes, unless a non-console EMAIL_BACKEND was set explicitly.
EMAIL_HOST_USER = env("EMAIL_HOST_USER", default="")  # noqa: F405
EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", default="")  # noqa: F405
EMAIL_HOST = env("EMAIL_HOST", default="smtp-relay.brevo.com")  # noqa: F405
if (EMAIL_HOST_USER and EMAIL_HOST_PASSWORD) or env(  # noqa: F405
        "EMAIL_HOST", default=""):
    EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
    EMAIL_PORT = env.int("EMAIL_PORT", default=587)  # noqa: F405
    EMAIL_USE_TLS = env.bool("EMAIL_USE_TLS", default=True)  # noqa: F405
    DEFAULT_FROM_EMAIL = env(  # noqa: F405
        "FROM_EMAIL", default=DEFAULT_FROM_EMAIL)  # noqa: F405
elif EMAIL_BACKEND.endswith("console.EmailBackend"):  # noqa: F405
    EMAIL_BACKEND = "django.core.mail.backends.dummy.EmailBackend"
