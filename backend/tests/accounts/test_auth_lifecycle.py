"""Phase 02 — authentication and account lifecycle API tests."""
import pytest
from django.core import mail

from apps.accounts.models import Role, User

pytestmark = pytest.mark.django_db

PWD = "Str0ng!Passphrase"


def test_register_creates_customer(api_client):
    resp = api_client.post("/api/v1/auth/register/", {
        "email": "new@example.com", "password": PWD,
        "first_name": "New", "last_name": "User",
    }, format="json")
    assert resp.status_code == 201
    user = User.objects.get(email="new@example.com")
    assert user.role == Role.CUSTOMER


def test_register_cannot_self_assign_role(api_client):
    """Mass-assignment attempt: role in the payload is ignored."""
    resp = api_client.post("/api/v1/auth/register/", {
        "email": "sneaky@example.com", "password": PWD, "role": "OWNER",
        "is_superuser": True, "is_wholesale_approved": True,
    }, format="json")
    assert resp.status_code == 201
    user = User.objects.get(email="sneaky@example.com")
    assert user.role == Role.CUSTOMER
    assert user.is_superuser is False
    assert user.is_wholesale_approved is False


def test_register_starts_session_and_normalizes_phone(api_client):
    """Retail registration logs in immediately (like wholesale) and
    stores the Egyptian phone normalised on user.phone."""
    from apps.audit.models import AuditLog

    resp = api_client.post("/api/v1/auth/register/", {
        "email": "Session@Example.com", "password": PWD,
        "first_name": "Ses", "last_name": "Sion",
        "phone": "+20 101 234 5678",
    }, format="json")
    assert resp.status_code == 201
    # ProfileSerializer shape, phone normalised to local format.
    assert resp.data["email"] == "session@example.com"
    assert resp.data["phone"] == "01012345678"
    assert resp.data["role"] == Role.CUSTOMER
    assert resp.data["is_wholesale"] is False
    user = User.objects.get(email="session@example.com")
    assert user.phone == "01012345678"
    # Session is live without a separate login call.
    me = api_client.get("/api/v1/auth/me/")
    assert me.status_code == 200
    assert me.data["email"] == "session@example.com"
    assert AuditLog.objects.filter(
        actor=user, action="ACCOUNT_REGISTERED").exists()
    assert AuditLog.objects.filter(actor=user, action="LOGIN").exists()


def test_register_phone_optional_and_invalid_rejected(api_client):
    resp = api_client.post("/api/v1/auth/register/", {
        "email": "nophone@example.com", "password": PWD,
    }, format="json")
    assert resp.status_code == 201
    assert User.objects.get(email="nophone@example.com").phone == ""

    resp = api_client.post("/api/v1/auth/register/", {
        "email": "badphone@example.com", "password": PWD,
        "phone": "12345",
    }, format="json")
    assert resp.status_code == 400
    assert not User.objects.filter(email="badphone@example.com").exists()


def test_register_duplicate_email_case_insensitive(api_client):
    User.objects.create_user(email="taken@example.com", password=PWD)
    resp = api_client.post("/api/v1/auth/register/", {
        "email": "TAKEN@Example.COM", "password": PWD,
    }, format="json")
    assert resp.status_code == 400
    assert "already exists" in str(resp.data)
    assert User.objects.filter(email__iexact="taken@example.com").count() == 1


def test_register_password_similar_to_email_rejected(api_client):
    """Password validators run against the candidate user."""
    resp = api_client.post("/api/v1/auth/register/", {
        "email": "harrazshop@example.com", "password": "harrazshop123!",
    }, format="json")
    assert resp.status_code == 400
    assert not User.objects.filter(
        email="harrazshop@example.com").exists()


def test_register_weak_password_rejected(api_client):
    resp = api_client.post("/api/v1/auth/register/", {
        "email": "weak@example.com", "password": "12345678",
    }, format="json")
    assert resp.status_code == 400
    assert not User.objects.filter(email="weak@example.com").exists()


def test_login_logout_flow(api_client):
    User.objects.create_user(email="flow@example.com", password=PWD)
    resp = api_client.post("/api/v1/auth/login/", {
        "email": "flow@example.com", "password": PWD,
    }, format="json")
    assert resp.status_code == 200
    assert api_client.get("/api/v1/auth/me/").status_code == 200
    assert api_client.post("/api/v1/auth/logout/").status_code == 204
    assert api_client.get("/api/v1/auth/me/").status_code in (401, 403)


def test_login_wrong_password_rejected(api_client):
    User.objects.create_user(email="flow2@example.com", password=PWD)
    resp = api_client.post("/api/v1/auth/login/", {
        "email": "flow2@example.com", "password": "Wrong!Pass123",
    }, format="json")
    assert resp.status_code == 400


def test_me_patch_cannot_change_role(api_client, customer):
    api_client.force_authenticate(customer)
    resp = api_client.patch("/api/v1/auth/me/", {"role": "OWNER"}, format="json")
    assert resp.status_code == 200
    customer.refresh_from_db()
    assert customer.role == Role.CUSTOMER


def test_change_password_and_old_password_dies(api_client, customer):
    api_client.force_authenticate(customer)
    resp = api_client.post("/api/v1/auth/change-password/", {
        "current_password": "Str0ng!Passphrase",
        "new_password": "New!Passphrase99",
    }, format="json")
    assert resp.status_code == 204
    customer.refresh_from_db()
    assert customer.check_password("New!Passphrase99")
    assert not customer.check_password("Str0ng!Passphrase")


def test_change_password_wrong_current_rejected(api_client, customer):
    api_client.force_authenticate(customer)
    resp = api_client.post("/api/v1/auth/change-password/", {
        "current_password": "not-the-password",
        "new_password": "New!Passphrase99",
    }, format="json")
    assert resp.status_code == 400


def test_password_reset_flow(api_client):
    user = User.objects.create_user(email="reset@example.com", password=PWD)
    resp = api_client.post("/api/v1/auth/password-reset/",
                           {"email": "reset@example.com"}, format="json")
    assert resp.status_code == 204
    assert len(mail.outbox) == 1
    body = mail.outbox[0].body
    uid = body.split("uid=")[1].split()[0]
    token = body.split("token=")[1].split()[0]
    resp = api_client.post("/api/v1/auth/password-reset/confirm/", {
        "uid": uid, "token": token, "new_password": "Reset!Passphrase7",
    }, format="json")
    assert resp.status_code == 204
    user.refresh_from_db()
    assert user.check_password("Reset!Passphrase7")


def test_password_reset_unknown_email_is_generic(api_client):
    resp = api_client.post("/api/v1/auth/password-reset/",
                           {"email": "ghost@example.com"}, format="json")
    assert resp.status_code == 204
    assert len(mail.outbox) == 0


def test_password_reset_bad_token_rejected(api_client):
    User.objects.create_user(email="reset2@example.com", password=PWD)
    resp = api_client.post("/api/v1/auth/password-reset/confirm/", {
        "uid": "MQ", "token": "bogus-token", "new_password": "Reset!Passphrase7",
    }, format="json")
    assert resp.status_code == 400


def test_email_verification_flow(api_client, customer):
    api_client.force_authenticate(customer)
    resp = api_client.post("/api/v1/auth/verify-email/")
    assert resp.status_code == 204
    assert len(mail.outbox) == 1
    body = mail.outbox[0].body
    uid = body.split("uid=")[1].split()[0]
    token = body.split("token=")[1].split()[0]
    api_client.force_authenticate(user=None)
    resp = api_client.post("/api/v1/auth/verify-email/confirm/", {
        "uid": uid, "token": token,
    }, format="json")
    assert resp.status_code == 204
    customer.refresh_from_db()
    assert customer.email_verified is True


def test_deactivate_account(api_client, customer):
    api_client.force_authenticate(customer)
    resp = api_client.post("/api/v1/auth/deactivate/",
                           {"password": "Str0ng!Passphrase"}, format="json")
    assert resp.status_code == 204
    customer.refresh_from_db()
    assert customer.is_active is False


def test_owner_cannot_self_deactivate_via_api(api_client, owner):
    api_client.force_authenticate(owner)
    resp = api_client.post("/api/v1/auth/deactivate/",
                           {"password": "Str0ng!Passphrase"}, format="json")
    assert resp.status_code == 400
    owner.refresh_from_db()
    assert owner.is_active is True
