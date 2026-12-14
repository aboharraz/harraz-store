"""Password reset over WhatsApp (2026-12-14).

Covers the three steps end to end against the real views, with the Cloud
API call stubbed: the uniform (non-enumerating) answers, the cooldown and
daily cap, code expiry and attempt limits, single-use codes and tokens,
the password policy, session revocation, audit records, and the
fail-closed behaviour when the WhatsApp channel is not set up.
"""
from datetime import timedelta

import pytest
from django.core.cache import cache
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts import password_reset, whatsapp
from apps.accounts.auth_views import (
    WhatsAppResetConfirmView,
    WhatsAppResetRequestView,
    WhatsAppResetVerifyView,
)
from apps.accounts.models import PasswordResetCode, User
from apps.audit.models import AuditLog

pytestmark = pytest.mark.django_db

PWD = "Str0ng!Passphrase-42"
NEW_PWD = "An0ther!Passphrase-77"
PHONE = "01012345678"

CONFIGURED = override_settings(
    WHATSAPP_API_ENABLED=True,
    WHATSAPP_ACCESS_TOKEN="test-token",
    WHATSAPP_PHONE_NUMBER_ID="1234567890",
    WHATSAPP_RESET_RESPONSE_FLOOR_MS=0,
)
NOT_CONFIGURED = override_settings(WHATSAPP_API_ENABLED=False)


@pytest.fixture(autouse=True)
def _clear_cache():
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def sent(monkeypatch):
    """Capture the codes the view tries to send over WhatsApp."""
    calls = []

    def _send(phone, code):
        calls.append((phone, code))
        return "wamid.TEST"

    monkeypatch.setattr(whatsapp, "send_reset_code", _send)
    return calls


@pytest.fixture
def no_throttle(monkeypatch):
    for view in (WhatsAppResetRequestView, WhatsAppResetVerifyView,
                 WhatsAppResetConfirmView):
        monkeypatch.setattr(view, "throttle_classes", [])


@pytest.fixture
def account(db):
    return User.objects.create_user(email="wa@example.com", password=PWD,
                                    phone=PHONE)


def _request(client, phone=PHONE):
    return client.post("/api/v1/auth/password-reset/whatsapp/",
                       {"phone": phone}, format="json")


def _verify(client, code, phone=PHONE):
    return client.post("/api/v1/auth/password-reset/whatsapp/verify/",
                       {"phone": phone, "code": code}, format="json")


def _confirm(client, token, password=NEW_PWD):
    return client.post("/api/v1/auth/password-reset/whatsapp/confirm/",
                       {"reset_token": token, "new_password": password},
                       format="json")


# --- Step 1: request a code -------------------------------------------------

@CONFIGURED
def test_known_number_gets_a_code(api_client, account, sent):
    resp = _request(api_client)
    assert resp.status_code == 200
    assert resp.data["retry_after"] > 0
    assert len(sent) == 1
    phone, code = sent[0]
    assert phone == PHONE and len(code) == 6 and code.isdigit()
    record = PasswordResetCode.objects.get(user=account)
    assert record.consumed_at is None
    # Only the hash is stored, never the plain code.
    assert code not in record.code_hash
    assert AuditLog.objects.filter(action="PASSWORD_RESET_CODE_SENT").exists()


@CONFIGURED
def test_unknown_number_answers_identically_and_sends_nothing(
        api_client, db, sent):
    resp = _request(api_client, "01099999999")
    assert resp.status_code == 200
    assert set(resp.data) == {"detail", "retry_after"}
    assert resp.data["retry_after"] > 0
    assert sent == []
    assert not PasswordResetCode.objects.exists()


@CONFIGURED
def test_cooldown_blocks_a_second_code(api_client, account, sent):
    first = _request(api_client)
    second = _request(api_client)
    assert second.status_code == 200
    assert len(sent) == 1
    assert second.data["retry_after"] <= first.data["retry_after"]
    assert second.data["retry_after"] > 0


@CONFIGURED
def test_daily_cap_stops_sending(api_client, account, sent):
    with override_settings(WHATSAPP_RESET_RESEND_COOLDOWN_SECONDS=0,
                           WHATSAPP_RESET_DAILY_SEND_CAP=2):
        for _ in range(3):
            resp = _request(api_client)
            assert resp.status_code == 200
    assert len(sent) == 2
    assert resp.data["retry_after"] > 0


@CONFIGURED
def test_invalid_phone_is_a_field_error(api_client, db, sent):
    resp = _request(api_client, "12345")
    assert resp.status_code == 400
    assert "phone" in resp.data["error"]["details"]
    assert sent == []


@CONFIGURED
def test_deactivated_account_cannot_request_a_code(api_client, sent):
    user = User.objects.create_user(email="off@example.com", password=PWD,
                                    phone="01011112222", is_active=False)
    resp = _request(api_client, "01011112222")
    assert resp.status_code == 200
    assert sent == []
    assert not PasswordResetCode.objects.filter(user=user).exists()


@CONFIGURED
def test_two_accounts_on_one_number_get_no_code(api_client, sent):
    User.objects.create_user(email="a@example.com", password=PWD, phone=PHONE)
    User.objects.create_user(email="b@example.com", password=PWD, phone=PHONE)
    resp = _request(api_client)
    assert resp.status_code == 200
    assert sent == []
    assert not PasswordResetCode.objects.exists()


# --- Channel state ----------------------------------------------------------

@NOT_CONFIGURED
def test_not_configured_fails_closed_with_a_clear_error(api_client, account,
                                                        sent):
    resp = _request(api_client)
    assert resp.status_code == 503
    assert resp.data["error"]["code"] == "whatsapp_unavailable"
    assert sent == []
    assert not PasswordResetCode.objects.exists()
    # Same answer for an unknown number: the error is not an oracle.
    unknown = _request(api_client, "01099999999")
    assert unknown.status_code == 503
    assert unknown.data == resp.data


@CONFIGURED
def test_template_failure_trips_the_channel_down_flag(api_client, account,
                                                      monkeypatch):
    def _boom(phone, code):
        raise whatsapp.WhatsAppDeliveryError(
            "template missing", meta_code=132001, configuration=True)

    monkeypatch.setattr(whatsapp, "send_reset_code", _boom)
    resp = _request(api_client)
    assert resp.status_code == 503
    assert resp.data["error"]["code"] == "whatsapp_unavailable"
    assert password_reset.channel_down()
    assert AuditLog.objects.filter(
        action="PASSWORD_RESET_CODE_REQUESTED", result="FAILURE").exists()
    # Every later request answers the same way without calling Meta.
    assert _request(api_client, "01099999999").status_code == 503


@CONFIGURED
def test_recipient_failure_stays_generic(api_client, account, monkeypatch):
    def _boom(phone, code):
        raise whatsapp.WhatsAppDeliveryError(
            "not on whatsapp", meta_code=131026, configuration=False)

    monkeypatch.setattr(whatsapp, "send_reset_code", _boom)
    resp = _request(api_client)
    assert resp.status_code == 200
    assert set(resp.data) == {"detail", "retry_after"}
    assert not password_reset.channel_down()


def test_payload_is_an_authentication_template_with_the_code_twice():
    with override_settings(WHATSAPP_RESET_TEMPLATE_NAME="password_reset_code",
                           WHATSAPP_RESET_TEMPLATE_LANG="ar"):
        payload = whatsapp.build_reset_code_payload(PHONE, "123456")
    assert payload["to"] == "201012345678"
    template = payload["template"]
    assert template["name"] == "password_reset_code"
    assert template["language"]["code"] == "ar"
    body, button = template["components"]
    assert body["parameters"][0]["text"] == "123456"
    assert button["sub_type"] == "url" and button["index"] == "0"
    assert button["parameters"][0]["text"] == "123456"


# --- Step 2: the code -------------------------------------------------------

@CONFIGURED
def test_verify_returns_a_single_use_token(api_client, account, sent):
    _request(api_client)
    code = sent[0][1]
    resp = _verify(api_client, code)
    assert resp.status_code == 200
    assert resp.data["reset_token"]
    assert resp.data["expires_in"] > 0
    record = PasswordResetCode.objects.get(user=account)
    assert record.verified_at is not None
    # The token is stored only as a hash.
    assert record.reset_token_hash != resp.data["reset_token"]
    # Replaying the same code now fails: it was burned.
    assert _verify(api_client, code).status_code == 400
    assert AuditLog.objects.filter(
        action="PASSWORD_RESET_CODE_VERIFIED").exists()


@CONFIGURED
def test_wrong_code_counts_down_the_attempts(api_client, account, sent):
    _request(api_client)
    resp = _verify(api_client, "000000")
    assert resp.status_code == 400
    assert resp.data["error"]["code"] == "invalid_code"
    assert resp.data["error"]["details"]["attempts_remaining"] == 4


@CONFIGURED
def test_attempt_cap_kills_the_code(api_client, account, sent):
    _request(api_client)
    code = sent[0][1]
    for _ in range(5):
        resp = _verify(api_client, "000000")
    assert resp.data["error"]["code"] == "too_many_attempts"
    # The real code is dead too: a new one is needed.
    assert _verify(api_client, code).data["error"]["code"] == "too_many_attempts"


@CONFIGURED
def test_expired_code_is_rejected(api_client, account, sent):
    _request(api_client)
    code = sent[0][1]
    PasswordResetCode.objects.filter(user=account).update(
        expires_at=timezone.now() - timedelta(seconds=1))
    resp = _verify(api_client, code)
    assert resp.data["error"]["code"] == "expired_code"


@CONFIGURED
def test_a_new_code_invalidates_the_previous_one(api_client, account, sent):
    _request(api_client)
    old_code = sent[0][1]
    cache.clear()  # drop the cooldown marker, keep the same code history
    _request(api_client)
    new_code = sent[1][1]
    assert old_code != new_code
    assert _verify(api_client, old_code).status_code == 400
    assert _verify(api_client, new_code).status_code == 200


@CONFIGURED
def test_unknown_number_and_wrong_code_answer_the_same(api_client, account,
                                                       sent):
    _request(api_client)
    wrong = _verify(api_client, "000000")
    unknown = _verify(api_client, "000000", phone="01099999999")
    assert unknown.status_code == wrong.status_code == 400
    assert unknown.data == wrong.data


# --- Step 3: the new password ----------------------------------------------

@CONFIGURED
def test_confirm_sets_the_password_and_spends_the_token(api_client, account,
                                                        sent):
    _request(api_client)
    token = _verify(api_client, sent[0][1]).data["reset_token"]
    resp = _confirm(api_client, token)
    assert resp.status_code == 204
    account.refresh_from_db()
    assert account.check_password(NEW_PWD)
    assert PasswordResetCode.objects.get(user=account).consumed_at is not None
    # Single use: the same token cannot be replayed.
    again = _confirm(api_client, token, "Third!Passphrase-99")
    assert again.status_code == 400
    assert again.data["error"]["code"] == "used_token"
    account.refresh_from_db()
    assert account.check_password(NEW_PWD)


@CONFIGURED
def test_confirm_enforces_the_password_policy_and_keeps_the_token(
        api_client, account, sent):
    _request(api_client)
    token = _verify(api_client, sent[0][1]).data["reset_token"]
    weak = _confirm(api_client, token, "12345678")
    assert weak.status_code == 400
    assert "new_password" in weak.data["error"]["details"]
    account.refresh_from_db()
    assert account.check_password(PWD)  # unchanged
    # The token was not spent, so a strong password still works.
    assert _confirm(api_client, token).status_code == 204


@CONFIGURED
def test_expired_token_is_rejected(api_client, account, sent):
    _request(api_client)
    token = _verify(api_client, sent[0][1]).data["reset_token"]
    PasswordResetCode.objects.filter(user=account).update(
        token_expires_at=timezone.now() - timedelta(seconds=1))
    resp = _confirm(api_client, token)
    assert resp.status_code == 400
    assert resp.data["error"]["code"] == "expired_token"


@CONFIGURED
def test_garbage_token_is_rejected(api_client, db):
    resp = _confirm(api_client, "not-a-real-token")
    assert resp.status_code == 400
    assert resp.data["error"]["code"] == "invalid_token"


@CONFIGURED
def test_reset_revokes_other_sessions_and_clears_the_lockout(
        api_client, account, sent):
    other = APIClient()
    assert other.post("/api/v1/auth/login/",
                      {"email": account.email, "password": PWD},
                      format="json").status_code == 200
    assert other.get("/api/v1/auth/me/").status_code == 200
    _request(api_client)
    token = _verify(api_client, sent[0][1]).data["reset_token"]
    assert _confirm(api_client, token).status_code == 204
    # The other session is gone, and the new password signs in cleanly.
    assert other.get("/api/v1/auth/me/").status_code in (401, 403)
    fresh = APIClient()
    assert fresh.post("/api/v1/auth/login/",
                      {"email": account.email, "password": NEW_PWD},
                      format="json").status_code == 200
    assert AuditLog.objects.filter(action="PASSWORD_RESET").exists()


@CONFIGURED
def test_every_step_is_throttled(api_client, account, sent):
    """The scopes exist and are wired to the views (rate limits are DRF's)."""
    assert WhatsAppResetRequestView.throttle_scope == "password_reset_whatsapp"
    assert (WhatsAppResetVerifyView.throttle_scope
            == "password_reset_whatsapp_verify")
    assert WhatsAppResetConfirmView.throttle_scope == "password_reset"
    for view in (WhatsAppResetRequestView, WhatsAppResetVerifyView,
                 WhatsAppResetConfirmView):
        assert view.throttle_classes
