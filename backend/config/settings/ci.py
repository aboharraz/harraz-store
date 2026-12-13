"""CI settings: PostgreSQL + shared Redis services; isolated credentials."""
from .base import *  # noqa: F401,F403
from .base import env

DEBUG = False
SECRET_KEY = env("DJANGO_SECRET_KEY", default="ci-only-secret-key-never-deploy")
ALLOWED_HOSTS = ["testserver", "localhost", "127.0.0.1"]
EMAIL_OTP_REQUIRED = False

REDIS_URL = env("REDIS_URL", default="redis://localhost:6379/0")
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.redis.RedisCache",
        "LOCATION": REDIS_URL,
    }
}

# CI PostgreSQL runs inside an isolated Docker network without TLS.
# Production settings continue to enforce sslmode=require.
if DATABASES["default"]["ENGINE"].endswith("postgresql"):
    DATABASES["default"].setdefault("OPTIONS", {})["sslmode"] = "disable"
