"""Production settings — fail closed when required secrets are absent."""
import os

from django.core.exceptions import ImproperlyConfigured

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

# Production brute-force protection MUST use a shared cache. The
# default LocMemCache is per worker/process and lets an attacker
# rotate across Gunicorn workers to evade throttles.
REDIS_URL = env("REDIS_URL", default="").strip()  # noqa: F405
if not REDIS_URL.startswith(("redis://", "rediss://")):
    raise ImproperlyConfigured(
        "REDIS_URL must point to a shared Redis service in production."
    )
CACHES = {  # noqa: F405
    "default": {
        "BACKEND": "django.core.cache.backends.redis.RedisCache",
        "LOCATION": REDIS_URL,
    }
}

# Production email verification is enabled by default. The app refuses
# to start with OTP enabled unless real SMTP credentials and a verified
# sender are configured; it must never silently fall back to console
# logging or a dummy backend for account verification/password resets.
EMAIL_HOST_USER = env("EMAIL_HOST_USER", default="")  # noqa: F405
EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", default="")  # noqa: F405
EMAIL_HOST = env("EMAIL_HOST", default="smtp-relay.brevo.com")  # noqa: F405
EMAIL_PORT = env.int("EMAIL_PORT", default=587)  # noqa: F405
EMAIL_USE_TLS = env.bool("EMAIL_USE_TLS", default=True)  # noqa: F405
FROM_EMAIL = env("FROM_EMAIL", default="").strip()  # noqa: F405
EMAIL_OTP_REQUIRED = env.bool("EMAIL_OTP_REQUIRED", default=True)  # noqa: F405

if EMAIL_OTP_REQUIRED:
    if not (EMAIL_HOST_USER and EMAIL_HOST_PASSWORD and FROM_EMAIL):
        raise ImproperlyConfigured(
            "Production email OTP requires EMAIL_HOST_USER, "
            "EMAIL_HOST_PASSWORD and a verified FROM_EMAIL."
        )
    EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
    DEFAULT_FROM_EMAIL = FROM_EMAIL
elif EMAIL_HOST_USER and EMAIL_HOST_PASSWORD and FROM_EMAIL:
    EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
    DEFAULT_FROM_EMAIL = FROM_EMAIL
else:
    # Explicit emergency opt-out only. Never write live OTP/reset
    # tokens to logs.
    EMAIL_BACKEND = "django.core.mail.backends.dummy.EmailBackend"
