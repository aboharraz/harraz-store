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
# The storefront lives on a different origin (Vercel) than the API
# (Render); SameSite=None + Secure lets the session cookie travel on
# credentialed cross-origin requests. CSRF token checks still apply,
# and the session cookie stays HttpOnly (base settings).
SESSION_COOKIE_SAMESITE = "None"
CSRF_COOKIE_SAMESITE = "None"
SECURE_HSTS_SECONDS = 60 * 60 * 24 * 30  # 30 days; raise after confirming HTTPS.
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = False  # preload needs >=1y; enable with the raise
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# Stronger passwords in production (owner account included).
AUTH_PASSWORD_VALIDATORS = [  # noqa: F405
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
     "OPTIONS": {"min_length": 12}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# Email fail-closed: the base default is the console backend, which
# writes password-reset/verification tokens to the platform logs and
# delivers nothing. Until real SMTP is configured via EMAIL_BACKEND
# env, discard mail instead of logging live tokens.
if EMAIL_BACKEND.endswith("console.EmailBackend"):  # noqa: F405
    EMAIL_BACKEND = "django.core.mail.backends.dummy.EmailBackend"
