"""Development settings — local use only, never deployed."""
from .base import *  # noqa: F401,F403
from .base import env

DEBUG = True

if not SECRET_KEY:  # noqa: F405 — defined in base
    # Obviously-insecure local fallback so a fresh clone boots for
    # development. Production never uses this (see production.py).
    SECRET_KEY = "django-insecure-local-development-only-do-not-deploy"

ALLOWED_HOSTS = env.list(  # noqa: F405
    "DJANGO_ALLOWED_HOSTS", default=["127.0.0.1", "localhost"]
)

# Local development database may be overridden with DATABASE_URL
# (e.g. sqlite for a quick smoke run), production may not.
