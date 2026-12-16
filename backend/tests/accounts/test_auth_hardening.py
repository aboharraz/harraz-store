"""Account-flow hardening (2026-12-14).

Covers the behaviour added on top of the existing auth lifecycle:
login lockout, real Retry-After on throttles, the server-side OTP
resend cooldown, remaining-attempt feedback, "log out everywhere",
the password-reset link, password length caps and profile phone
validation. Each test asserts the exact contract the storefront reads.
"""
import re

import pytest
from django.core import mail
from django.core.cache import cache
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts import email_otp
from apps.accounts.auth_views import LoginView, WholesaleLoginView
from apps.accounts.models import User
from apps.audit.models import AuditLog

pytestmark = pytest.mark.django_db

PWD = "Str0ng!Passphrase-42"
OTP_ON = override_settings(
    EMAIL_OTP_REQUIRED=True,
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
)
LOCMEM_MAIL = override_settings(
    EMAIL_OTP_REQUIRED=False,
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
)


@pytest.fixture(autouse=True)
def _clear_cache():
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def no_burst_throttle(monkeypatch):
    """Isolate the lockout from the 5/min burst throttle.

    Both controls guard the same endpoint: the throttle stops a burst,
    the lockout stops a slow guesser that stays under it. Testing the
    lockout means removing the burst limit, otherwise the throttle
    answers first and the lockout is never reached.
    """
    monkeypatch.setattr(LoginView, "throttle_classes", [])
    monkeypatch.setattr(WholesaleLoginView, "throttle_classes", [])


def _login(client, email, password=PWD, **extra):
    return client.post("/api/v1/auth/login/",
                       {"email": email, "password": password},
                       format="json", **extra)


def _mailed_code():
    assert mail.outbox, "expected an OTP email"
    match = re.search(r"\b(\d{6})\b", mail.outbox[-1].body)
    assert match, mail.outbox[-1].body
    return match.group(1)


# --- Password-guessing lockout ---------------------------------------------

def test_repeated_wrong_passwords_lock_the_account_pair(
        api_client, no_burst_throttle):
    User.objects.create_user(email="lock@example.com", password=PWD)
    for _ in range(4):
        resp = _login(api_client, "lock@example.com", "Wrong!Pass123")
        assert resp.status_code == 400
        assert resp.data["error"]["code"] == "invalid_credentials"
    resp = _login(api_client, "lock@example.com", "Wrong!Pass123")
    assert resp.status_code == 429
    assert resp.data["error"]["code"] == "account_locked"
    assert resp.data["error"]["details"]["retry_after"] > 0
    assert int(resp["Retry-After"]) > 0
    # The lock holds even for the CORRECT password: that is the point.
    resp = _login(api_client, "lock@example.com")
    assert resp.status_code == 429
    assert resp.data["error"]["code"] == "account_locked"
    assert AuditLog.objects.filter(action="LOGIN_LOCKED").exists()


def test_lockout_is_per_client_address_not_global(
        api_client, no_burst_throttle):
    """A single attacker must not lock the account for its owner."""
    User.objects.create_user(email="shared@example.com", password=PWD)
    for _ in range(5):
        _login(api_client, "shared@example.com", "Wrong!Pass123",
               REMOTE_ADDR="10.1.1.1")
    locked = _login(api_client, "shared@example.com", "Wrong!Pass123",
                    REMOTE_ADDR="10.1.1.1")
    assert locked.status_code == 429
    # Same account, different address: still allowed.
    ok = _login(api_client, "shared@example.com", REMOTE_ADDR="10.2.2.2")
    assert ok.status_code == 200


def test_successful_login_clears_the_failure_counter(
        api_client, no_burst_throttle):
    User.objects.create_user(email="clear@example.com", password=PWD)
    for _ in range(4):
        _login(api_client, "clear@example.com", "Wrong!Pass123")
    assert _login(api_client, "clear@example.com").status_code == 200
    api_client.post("/api/v1/auth/logout/")
    resp = _login(api_client, "clear@example.com", "Wrong!Pass123")
    assert resp.status_code == 400
    assert resp.data["error"]["code"] == "invalid_credentials"


@override_settings(LOGIN_LOCKOUT_ENABLED=False)
def test_lockout_can_be_disabled_by_setting(api_client, no_burst_throttle):
    User.objects.create_user(email="off@example.com", password=PWD)
    for _ in range(6):
        resp = _login(api_client, "off@example.com", "Wrong!Pass123")
    assert resp.status_code == 400
    assert resp.data["error"]["code"] == "invalid_credentials"


@OTP_ON
def test_unverified_login_is_not_counted_as_a_guessing_attempt(
        api_client, no_burst_throttle):
    """A correct password on an unverified account must not lock it."""
    api_client.post("/api/v1/auth/register/", {
        "email": "unverified@example.com", "password": PWD,
        "first_name": "Un", "last_name": "Verified",
    }, format="json")
    for _ in range(6):
        resp = _login(api_client, "unverified@example.com")
        assert resp.status_code == 400
        assert resp.data["error"]["code"] == "email_not_verified"


# --- Throttle answers carry a real wait time -------------------------------

def test_throttled_response_has_rate_limited_code_and_retry_after(api_client):
    """password_reset is 5/hour per (IP, email): the 6th is a clean 429."""
    for _ in range(5):
        api_client.post("/api/v1/auth/password-reset/",
                        {"email": "throttle@example.com"}, format="json")
    resp = api_client.post("/api/v1/auth/password-reset/",
                           {"email": "throttle@example.com"}, format="json")
    assert resp.status_code == 429
    assert resp.data["error"]["code"] == "rate_limited"
    assert resp.data["error"]["details"]["retry_after"] >= 1
    assert int(resp["Retry-After"]) >= 1


# --- Email verification code: cooldown + remaining attempts ----------------

@OTP_ON
def test_verify_wrong_code_reports_attempts_remaining(api_client):
    api_client.post("/api/v1/auth/register/", {
        "email": "attempts2@example.com", "password": PWD,
        "first_name": "At", "last_name": "Tempts",
    }, format="json")
    code = _mailed_code()
    wrong = "000000" if code != "000000" else "111111"
    first = api_client.post("/api/v1/auth/verify-email-code/", {
        "email": "attempts2@example.com", "code": wrong}, format="json")
    assert first.status_code == 400
    assert first.data["error"]["details"]["attempts_remaining"] == 4
    second = api_client.post("/api/v1/auth/verify-email-code/", {
        "email": "attempts2@example.com", "code": wrong}, format="json")
    assert second.data["error"]["details"]["attempts_remaining"] == 3


@OTP_ON
def test_resend_is_cooled_down_server_side(api_client):
    api_client.post("/api/v1/auth/register/", {
        "email": "cooldown@example.com", "password": PWD,
        "first_name": "Cool", "last_name": "Down",
    }, format="json")
    sent = len(mail.outbox)
    resp = api_client.post("/api/v1/auth/resend-email-code/",
                           {"email": "cooldown@example.com"}, format="json")
    assert resp.status_code == 200
    assert resp.data["retry_after"] > 0
    assert len(mail.outbox) == sent  # nothing new was mailed yet


@OTP_ON
def test_resend_cooldown_answer_is_identical_for_unknown_addresses(api_client):
    """No enumeration: the cooldown is reported for any address."""
    resp = api_client.post("/api/v1/auth/resend-email-code/",
                           {"email": "ghost-address@example.com"}, format="json")
    assert resp.status_code == 200
    assert resp.data["retry_after"] > 0
    assert not mail.outbox


@OTP_ON
def test_resend_sends_again_once_the_cooldown_passed(api_client):
    api_client.post("/api/v1/auth/register/", {
        "email": "again@example.com", "password": PWD,
        "first_name": "A", "last_name": "Gain",
    }, format="json")
    sent = len(mail.outbox)
    cache.delete(email_otp._cooldown_key("again@example.com"))  # simulate elapsed
    resp = api_client.post("/api/v1/auth/resend-email-code/",
                           {"email": "again@example.com"}, format="json")
    assert resp.status_code == 200
    assert len(mail.outbox) == sent + 1
    assert resp.data["retry_after"] > 0


# --- Log out everywhere ----------------------------------------------------

def test_logout_everywhere_revokes_the_other_sessions(api_client):
    User.objects.create_user(email="multi@example.com", password=PWD)
    first, second = APIClient(), APIClient()
    assert _login(first, "multi@example.com").status_code == 200
    assert _login(second, "multi@example.com").status_code == 200
    assert first.get("/api/v1/auth/me/").status_code == 200
    resp = second.post("/api/v1/auth/logout-everywhere/")
    assert resp.status_code == 200
    assert resp.data["revoked"] >= 1
    # The browser that asked keeps working; the other is signed out.
    assert second.get("/api/v1/auth/me/").status_code == 200
    assert first.get("/api/v1/auth/me/").status_code in (401, 403)
    assert AuditLog.objects.filter(action="SESSIONS_REVOKED").exists()


def test_logout_everywhere_requires_a_session(api_client):
    assert api_client.post("/api/v1/auth/logout-everywhere/").status_code in (401, 403)


# --- Password reset email --------------------------------------------------

@LOCMEM_MAIL
@override_settings(FRONTEND_BASE_URL="https://shop.example")
def test_password_reset_email_carries_a_usable_link(api_client):
    User.objects.create_user(email="link@example.com", password=PWD)
    resp = api_client.post("/api/v1/auth/password-reset/",
                           {"email": "link@example.com"}, format="json")
    assert resp.status_code == 204
    body = mail.outbox[0].body
    assert "https://shop.example/reset-password?uid=" in body
    # The plain uid=/token= pair stays in the body so the token can be
    # copied by hand when the link is mangled by a mail client.
    uid = body.split("uid=")[1].split()[0]
    token = body.split("token=")[1].split()[0]
    confirm = api_client.post("/api/v1/auth/password-reset/confirm/", {
        "uid": uid, "token": token, "new_password": "Reset!Passphrase7",
    }, format="json")
    assert confirm.status_code == 204
    assert User.objects.get(email="link@example.com").check_password(
        "Reset!Passphrase7")
    assert AuditLog.objects.filter(action="PASSWORD_RESET_REQUESTED").exists()


# --- Input limits ----------------------------------------------------------

def test_register_rejects_over_long_password(api_client):
    resp = api_client.post("/api/v1/auth/register/", {
        "email": "long@example.com", "password": "Aa1!" + "x" * 200,
        "first_name": "Long", "last_name": "Password",
    }, format="json")
    assert resp.status_code == 400
    assert not User.objects.filter(email="long@example.com").exists()


def test_login_rejects_over_long_password_without_hashing(api_client):
    User.objects.create_user(email="longlogin@example.com", password=PWD)
    resp = _login(api_client, "longlogin@example.com", "x" * 500)
    assert resp.status_code == 400
    assert "password" in str(resp.data)


# --- Profile phone validation ---------------------------------------------

def test_profile_phone_is_validated_and_normalised(api_client, customer):
    api_client.force_authenticate(customer)
    bad = api_client.patch("/api/v1/auth/me/", {"phone": "12345"}, format="json")
    assert bad.status_code == 400
    good = api_client.patch("/api/v1/auth/me/", {"phone": "+20 101 234 5678"},
                            format="json")
    assert good.status_code == 200
    customer.refresh_from_db()
    assert customer.phone == "01012345678"
    cleared = api_client.patch("/api/v1/auth/me/", {"phone": ""}, format="json")
    assert cleared.status_code == 200


# --- Session bootstrap -----------------------------------------------------

def test_me_sets_the_csrf_cookie(api_client, customer):
    """A reloaded SPA needs a CSRF token before its next POST."""
    api_client.force_authenticate(customer)
    resp = api_client.get("/api/v1/auth/me/")
    assert resp.status_code == 200
    assert "csrftoken" in resp.cookies


@override_settings(LOGIN_LOCKOUT_TIERS=((100, 60),),
                   LOGIN_LOCKOUT_GLOBAL_TIERS=((6, 900),))
def test_lockout_catches_ip_rotating_guessing(api_client, no_burst_throttle):
    """Audit 2026-12-16: live probes rotated past the cache/IP lockout.

    The DB-backed account-wide counter must lock even when every
    attempt arrives from a different client address.
    """
    User.objects.create_user(email="rotate@example.com", password=PWD)
    for i in range(5):
        resp = _login(api_client, "rotate@example.com", "Wrong!Pass123",
                      REMOTE_ADDR=f"10.9.0.{i + 1}")
        assert resp.status_code == 400
    resp = _login(api_client, "rotate@example.com", "Wrong!Pass123",
                  REMOTE_ADDR="10.9.0.99")
    assert resp.status_code == 429
    assert resp.data["error"]["code"] == "account_locked"
    # Correct password from a fresh address is still locked out.
    resp = _login(api_client, "rotate@example.com", REMOTE_ADDR="10.9.1.1")
    assert resp.status_code == 429
