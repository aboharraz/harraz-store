import os
import subprocess
import sys
from pathlib import Path

from django.conf import settings

BASE_DIR = Path(__file__).resolve().parents[2]


def test_custom_user_model_configured():
    assert settings.AUTH_USER_MODEL == "accounts.User"


def test_password_validators_configured():
    names = [v["NAME"] for v in settings.AUTH_PASSWORD_VALIDATORS]
    assert any("MinimumLengthValidator" in n for n in names)
    assert any("CommonPasswordValidator" in n for n in names)
    assert any("NumericPasswordValidator" in n for n in names)


def test_api_defaults_are_authenticated_and_throttled():
    rf = settings.REST_FRAMEWORK
    assert "rest_framework.permissions.IsAuthenticated" in rf["DEFAULT_PERMISSION_CLASSES"]
    assert rf["DEFAULT_THROTTLE_RATES"]["anon"]
    assert rf["DEFAULT_THROTTLE_RATES"]["user"]


def test_no_wildcard_allowed_hosts_in_test_settings():
    assert "*" not in settings.ALLOWED_HOSTS


def test_production_refuses_to_boot_without_secret_key():
    env = {k: v for k, v in os.environ.items() if k != "DJANGO_SECRET_KEY"}
    env["DJANGO_ALLOWED_HOSTS"] = "shop.example.com"
    result = subprocess.run(
        [sys.executable, "-c",
         "import django; from django.conf import settings; "
         "import config.settings.production"],
        cwd=BASE_DIR, env=env, capture_output=True, text=True,
    )
    assert result.returncode != 0
    assert "DJANGO_SECRET_KEY" in result.stderr


def test_database_engine_is_postgresql_in_base_configuration():
    code = (
        "import os; os.environ['DJANGO_SECRET_KEY']='x'; "
        "from config.settings.base import DATABASES; "
        "print(DATABASES['default']['ENGINE'])"
    )
    env = dict(os.environ)
    env.pop("DATABASE_URL", None)
    result = subprocess.run(
        [sys.executable, "-c", code], cwd=BASE_DIR, env=env,
        capture_output=True, text=True,
    )
    assert result.returncode == 0, result.stderr
    assert "postgresql" in result.stdout
