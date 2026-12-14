"""
Base settings for HARRAZ STORE.

Shared by every environment. Environment-specific modules
(development / production / test) import from here and override
only what genuinely differs. Secrets come from the environment
(via django-environ); no credential is hardcoded in this file.
"""
from pathlib import Path

import environ
from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent.parent

env = environ.Env()
# Read a local .env file when present (never committed to Git).
environ.Env.read_env(BASE_DIR / ".env")

# ---------------------------------------------------------------------------
# Core
# ---------------------------------------------------------------------------
DEBUG = False  # Each environment module sets this explicitly.

SECRET_KEY = env("DJANGO_SECRET_KEY", default="")
if not SECRET_KEY:
    # Development/test modules may inject an obviously-insecure local key.
    # Production refuses to boot without a real one (see production.py).
    SECRET_KEY = None

ALLOWED_HOSTS: list[str] = env.list("DJANGO_ALLOWED_HOSTS", default=[])

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Third party
    "corsheaders",
    "rest_framework",
    "drf_spectacular",
    # HARRAZ STORE apps
    "apps.core",
    "apps.accounts",
    "apps.audit",
    "apps.catalog",
    "apps.inventory",
    "apps.customers",
    "apps.orders",
    "apps.payments",
    "apps.shipping",
    "apps.analytics",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    # WhiteNoise serves collected static files (Django admin) in
    # production; harmless in development.
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "apps.core.middleware.AdminLoginThrottleMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

# ---------------------------------------------------------------------------
# Custom user model — set BEFORE the first migration (Phase 01, greenfield).
# ---------------------------------------------------------------------------
AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
     "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# ---------------------------------------------------------------------------
# Database — PostgreSQL via psycopg 3.
# DATABASE_URL wins when set; otherwise discrete POSTGRES_* variables.
# ---------------------------------------------------------------------------
if env("DATABASE_URL", default=""):
    # django-environ selects the backend from the URL scheme
    # (postgres:// -> PostgreSQL via psycopg 3 in production use).
    # Neon (free Postgres) requires TLS; enforce it for PostgreSQL.
    _db = env.db("DATABASE_URL")
    _db["CONN_MAX_AGE"] = 60
    _db["CONN_HEALTH_CHECKS"] = True
    if _db["ENGINE"].endswith("postgresql"):
        _db.setdefault("OPTIONS", {})["sslmode"] = "require"
    DATABASES = {"default": _db}
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": env("POSTGRES_DB", default="harraz_store"),
            "USER": env("POSTGRES_USER", default="harraz"),
            "PASSWORD": env("POSTGRES_PASSWORD", default=""),
            "HOST": env("POSTGRES_HOST", default="127.0.0.1"),
            "PORT": env("POSTGRES_PORT", default="5432"),
            "CONN_MAX_AGE": 60,
        }
    }

# ---------------------------------------------------------------------------
# Internationalisation — Egypt-first deployment.
# ---------------------------------------------------------------------------
LANGUAGE_CODE = "en-us"
TIME_ZONE = "Africa/Cairo"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
# Media persistence: default storage keeps uploaded bytes in
# PostgreSQL (apps.core.storage.DatabaseStorage) because Render's
# filesystem is ephemeral and no S3/R2 bucket is wired
# (django-storages/boto3 are not installed). When a real bucket
# exists: add django-storages + boto3 to requirements.txt and set
# MEDIA_STORAGE_BACKEND to the S3 backend.
MEDIA_STORAGE_BACKEND = env(
    "MEDIA_STORAGE_BACKEND", default="apps.core.storage.DatabaseStorage"
)
STORAGES = {
    "default": {"BACKEND": MEDIA_STORAGE_BACKEND},
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedStaticFilesStorage"
    },
}
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"
# Only these storage prefixes are served publicly by
# apps.core.media_views.serve_media. Receipts (receipts/) are private
# and must never be added here.
MEDIA_PUBLIC_PREFIXES = ("products/", "used-iphones/")

# Email: console backend for local development by default. Production
# must set EMAIL_BACKEND (SMTP) and DEFAULT_FROM_EMAIL via the
# environment; password-reset and verification mail depend on it.
EMAIL_BACKEND = env(
    "EMAIL_BACKEND", default="django.core.mail.backends.console.EmailBackend"
)
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", default="no-reply@harraz-store.local")
# Email OTP verification (retail + wholesale registration).
# EMAIL_OTP_REQUIRED=false (default): registration behaves exactly
# as before (active account + session) — safe while SMTP is not
# configured yet. Set EMAIL_OTP_REQUIRED=true ONLY together with
# working SMTP (production: EMAIL_HOST/EMAIL_PORT/EMAIL_USE_TLS/
# EMAIL_HOST_USER/EMAIL_HOST_PASSWORD/FROM_EMAIL, see
# production.py); new accounts then stay inactive until the emailed
# 6-digit code is verified via POST /auth/verify-email-code/.
EMAIL_OTP_REQUIRED = env.bool("EMAIL_OTP_REQUIRED", default=False)

# Payments: the mock provider's webhook signing secret (test only).
# Real provider secrets are read the same way, per provider, and are
# never committed. Empty means the mock webhook endpoint rejects all
# calls in this environment.
MOCK_WEBHOOK_SECRET = env("MOCK_WEBHOOK_SECRET", default="")

# PLACED orders holding a stock reservation expire after this many
# hours (apps.orders.services.expire_reservations / management
# command expire_reservations; schedule it externally, e.g. cron).
ORDER_RESERVATION_EXPIRY_HOURS = env.int(
    "ORDER_RESERVATION_EXPIRY_HOURS", default=48)
# Guest (no-account) orders hold stock for a SHORTER window, and a
# phone number may hold only a few open reservations at once, so
# anonymous callers cannot lock the catalogue. Tune via env.
GUEST_RESERVATION_EXPIRY_HOURS = env.int(
    "GUEST_RESERVATION_EXPIRY_HOURS", default=12)
GUEST_MAX_OPEN_ORDERS_PER_PHONE = env.int(
    "GUEST_MAX_OPEN_ORDERS_PER_PHONE", default=2)
GUEST_MAX_UNITS_PER_LINE = env.int("GUEST_MAX_UNITS_PER_LINE", default=10)
GUEST_MAX_UNITS_PER_ORDER = env.int("GUEST_MAX_UNITS_PER_ORDER", default=20)

SPECTACULAR_SETTINGS = {
    "TITLE": "HARRAZ STORE API",
    "DESCRIPTION": "Backend API for HARRAZ STORE (Egypt, EGP).",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# ---------------------------------------------------------------------------
# Sessions & cookies (production tightens these further in production.py)
# ---------------------------------------------------------------------------
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
SESSION_EXPIRE_AT_BROWSER_CLOSE = False
SESSION_COOKIE_AGE = 60 * 60 * 12  # 12 hours
CSRF_COOKIE_HTTPONLY = False  # JS clients may need to read it; value is not a secret.
CSRF_COOKIE_SAMESITE = "Lax"
CSRF_TRUSTED_ORIGINS = env.list("DJANGO_CSRF_TRUSTED_ORIGINS", default=[])

# Security headers / clickjacking
X_FRAME_OPTIONS = "DENY"
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"

# ---------------------------------------------------------------------------
# Django REST Framework — safe defaults: authenticated by default,
# session auth (CSRF-protected), bounded pagination, rate limiting.
# ---------------------------------------------------------------------------
# CORS — explicit allow-list only, never a wildcard. The production
# storefront origin is the default; DJANGO_CORS_ALLOWED_ORIGINS
# (comma-separated) overrides it. Vercel preview deployments of THIS
# project are allowed by a narrow regex. Credentials are allowed so
# session cookies work cross-origin; CSRF token checks still apply.
CORS_ALLOWED_ORIGINS = env.list(
    "DJANGO_CORS_ALLOWED_ORIGINS",
    default=["https://harraz-store.vercel.app"],
)
# No CORS origin regex: a harraz-store-*.vercel.app pattern would
# credential-allow any registerable Vercel project matching it.
# Preview origins must be pinned exactly via DJANGO_CORS_ALLOWED_ORIGINS.
CORS_ALLOWED_ORIGIN_REGEXES = []
CORS_ALLOW_CREDENTIALS = True
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 20,
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": "100/hour",
        "user": "1000/day",
        # Scoped rates used by sensitive endpoints (brute-force control).
        "login": "5/min",
        "register": "10/hour",
        # Dedicated wholesale auth (2026-12-12): open registration is
        # tighter than retail; wholesale login matches login.
        "wholesale_register": "5/hour",
        "wholesale_login": "5/min",
        "password_reset": "5/hour",
        "email_verify": "5/hour",
        "email_otp_verify": "10/hour",
        "email_otp_resend": "5/hour",
        "checkout": "30/hour",
        "guest_checkout": "10/hour",
        "guest_tracking": "30/hour",
        # Staff catalog attach endpoints (images/variants/specs):
        # a full catalog import attaches thousands of images, far
        # above the generic 1000/day user throttle. Staff-only
        # endpoints, still bounded.
        "catalog_upload": "20000/day",
        # First-party event ingest (POST /api/v1/events/): public,
        # per (trusted-hop IP, hashed session) — see
        # apps.analytics.event_views.StoreEventThrottle.
        "store_events": "120/min",
    },
    # Trusted XFF hops (Render/Cloudflare edge appends client+edge);
    # without this DRF keys throttles on the whole forgeable XFF string.
    "NUM_PROXIES": 2,
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "EXCEPTION_HANDLER": "apps.core.exceptions.standard_exception_handler",
    # Versioning strategy: a fixed /api/v1/ URL prefix in config.urls.
    # (DRF's URLPathVersioning class is intentionally NOT used: it
    # expects a <version> URL converter and hides fixed-prefix routes
    # from schema generation.)
}

# ---------------------------------------------------------------------------
# Logging — never log secrets, passwords, tokens or raw credentials.
# ---------------------------------------------------------------------------
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {
        "redact_sensitive": {
            "()": "apps.core.logging_filters.RedactSensitiveFilter",
        }
    },
    "formatters": {
        "standard": {"format": "%(asctime)s %(levelname)s %(name)s %(message)s"},
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "standard",
            "filters": ["redact_sensitive"],
        },
    },
    "root": {"handlers": ["console"], "level": env("DJANGO_LOG_LEVEL", default="INFO")},
}


def require_secret_key() -> None:
    """Fail fast when a real SECRET_KEY is missing (used by production)."""
    if not SECRET_KEY:
        raise ImproperlyConfigured(
            "DJANGO_SECRET_KEY environment variable is required in production."
        )
