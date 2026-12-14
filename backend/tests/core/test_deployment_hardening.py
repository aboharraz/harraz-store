"""Deployment hardening: owner bootstrap, admin lockout, CORS, health."""
import pytest
from django.core.cache import cache
from django.core.management import call_command
from django.core.management.base import CommandError

from apps.accounts.models import Role, User

OWNER_EMAIL = "owner@example.com"
OWNER_PASSWORD = "Tr1al!Owner#Passphrase9"


@pytest.mark.django_db
def test_ensure_owner_creates_owner_from_env(monkeypatch):
    monkeypatch.setenv("DJANGO_SUPERUSER_EMAIL", OWNER_EMAIL)
    monkeypatch.setenv("DJANGO_SUPERUSER_PASSWORD", OWNER_PASSWORD)
    call_command("ensure_owner")
    user = User.objects.get(email=OWNER_EMAIL)
    assert user.role == Role.OWNER
    assert user.is_staff and user.is_superuser and user.is_active
    assert user.check_password(OWNER_PASSWORD)


@pytest.mark.django_db
def test_ensure_owner_does_not_reset_password_by_default(monkeypatch):
    monkeypatch.setenv("DJANGO_SUPERUSER_EMAIL", OWNER_EMAIL)
    monkeypatch.setenv("DJANGO_SUPERUSER_PASSWORD", OWNER_PASSWORD)
    monkeypatch.delenv("DJANGO_SUPERUSER_RESET_PASSWORD", raising=False)
    call_command("ensure_owner")
    monkeypatch.setenv("DJANGO_SUPERUSER_PASSWORD", "An0ther!Strong#Passphrase7")
    call_command("ensure_owner")
    user = User.objects.get(email=OWNER_EMAIL)
    assert user.check_password(OWNER_PASSWORD)


@pytest.mark.django_db
def test_ensure_owner_is_idempotent_and_rotates_password(monkeypatch):
    monkeypatch.setenv("DJANGO_SUPERUSER_EMAIL", OWNER_EMAIL)
    monkeypatch.setenv("DJANGO_SUPERUSER_PASSWORD", OWNER_PASSWORD)
    call_command("ensure_owner")
    monkeypatch.setenv("DJANGO_SUPERUSER_PASSWORD", "An0ther!Strong#Passphrase7")
    monkeypatch.setenv("DJANGO_SUPERUSER_RESET_PASSWORD", "1")
    call_command("ensure_owner")
    assert User.objects.filter(email=OWNER_EMAIL).count() == 1
    user = User.objects.get(email=OWNER_EMAIL)
    assert user.check_password("An0ther!Strong#Passphrase7")
    assert not user.check_password(OWNER_PASSWORD)


@pytest.mark.django_db
def test_ensure_owner_skips_when_unset(monkeypatch):
    monkeypatch.delenv("DJANGO_SUPERUSER_EMAIL", raising=False)
    monkeypatch.delenv("DJANGO_SUPERUSER_USERNAME", raising=False)
    monkeypatch.delenv("DJANGO_SUPERUSER_PASSWORD", raising=False)
    call_command("ensure_owner")  # must not raise
    assert User.objects.count() == 0


@pytest.mark.django_db
def test_ensure_owner_rejects_weak_password(monkeypatch):
    monkeypatch.setenv("DJANGO_SUPERUSER_EMAIL", OWNER_EMAIL)
    monkeypatch.setenv("DJANGO_SUPERUSER_PASSWORD", "12345678")
    with pytest.raises(CommandError):
        call_command("ensure_owner")
    assert User.objects.count() == 0


@pytest.mark.django_db
def test_admin_login_lockout_after_repeated_failures(client):
    cache.clear()
    for _ in range(5):
        response = client.post(
            "/admin/login/",
            {"username": OWNER_EMAIL, "password": "wrong-password"},
        )
        assert response.status_code == 200
    response = client.post(
        "/admin/login/",
        {"username": OWNER_EMAIL, "password": "wrong-password"},
    )
    assert response.status_code == 429
    cache.clear()


@pytest.mark.django_db
def test_cors_allows_storefront_origin_only(client):
    allowed = client.options(
        "/api/v1/catalog/products/",
        HTTP_ORIGIN="https://harraz-store.vercel.app",
        HTTP_ACCESS_CONTROL_REQUEST_METHOD="GET",
    )
    assert allowed["Access-Control-Allow-Origin"] == "https://harraz-store.vercel.app"
    assert allowed["Access-Control-Allow-Credentials"] == "true"
    denied = client.options(
        "/api/v1/catalog/products/",
        HTTP_ORIGIN="https://evil.example.com",
        HTTP_ACCESS_CONTROL_REQUEST_METHOD="GET",
    )
    assert "Access-Control-Allow-Origin" not in denied


@pytest.mark.django_db
def test_health_endpoint_ok(client):
    response = client.get("/api/v1/health/")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


@pytest.mark.django_db
def test_admin_requires_staff(client, make_user):
    customer = make_user()
    client.force_login(customer)
    response = client.get("/admin/")
    assert response.status_code in (302, 403)
