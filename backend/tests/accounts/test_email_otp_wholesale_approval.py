"""Email OTP verification + wholesale approval (2026-12-12 08:20).

OTP on: registration (retail + wholesale) creates an inactive
account, emails a 6-digit code, no session until verified.
OTP off: previous behaviour exactly (active + session), wholesale
lands pending. Wholesale prices only for APPROVED accounts.
"""
import re
from datetime import timedelta
from decimal import Decimal
from unittest import mock

import pytest
from django.core import mail
from django.core.cache import cache
from django.test import RequestFactory, override_settings
from django.utils import timezone

from apps.accounts.models import EmailVerificationCode, Role, User
from apps.audit.models import AuditLog
from apps.catalog.models import Product, ProductStatus
from apps.catalog.pricing import resolve_unit_price

pytestmark = pytest.mark.django_db

PWD = "Str0ng!Passphrase-42"
OTP_ON = override_settings(
    EMAIL_OTP_REQUIRED=True,
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
)
OTP_OFF = override_settings(
    EMAIL_OTP_REQUIRED=False,
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
)


@pytest.fixture(autouse=True)
def _clear_cache():
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def moq_product(db, category):
    return Product.objects.create(
        name="Charger 25W", slug="charger-25w-otp", sku="CHG-OTP",
        category=category, base_price=Decimal("200.00"),
        wholesale_price=Decimal("150.00"), cost_price=Decimal("100.00"),
        min_wholesale_qty=30, status=ProductStatus.ACTIVE,
    )


def _mailed_code():
    assert mail.outbox, "expected an OTP email"
    match = re.search(r"\b(\d{6})\b", mail.outbox[-1].body)
    assert match, mail.outbox[-1].body
    return match.group(1)


def _wrong(code):
    return "000000" if code != "000000" else "111111"


def _register_retail(client, email="otp@example.com"):
    return client.post("/api/v1/auth/register/", {
        "email": email, "password": PWD,
        "first_name": "Otp", "last_name": "User",
    }, format="json")


def _register_wholesale(client, email="shop@example.com"):
    return client.post("/api/v1/auth/wholesale/register/", {
        "email": email, "password": PWD, "first_name": "Shop Owner",
        "phone": "01012345678", "business_name": "Harraz Shop",
    }, format="json")


def _keys_recursive(data):
    if isinstance(data, dict):
        for k, v in data.items():
            yield k
            yield from _keys_recursive(v)
    elif isinstance(data, (list, tuple)):
        for v in data:
            yield from _keys_recursive(v)


# --- OTP on: retail --------------------------------------------------------

@OTP_ON
def test_otp_retail_register_inactive_then_verify(api_client):
    resp = _register_retail(api_client)
    assert resp.status_code == 201, resp.data
    assert resp.data["verification_required"] is True
    assert resp.data["email"] == "otp@example.com"
    user = User.objects.get(email="otp@example.com")
    assert user.is_active is False and user.email_verified is False
    # No session before verification.
    assert api_client.get("/api/v1/auth/me/").status_code in (401, 403)
    code = _mailed_code()
    # Stored hashed, never plain.
    record = EmailVerificationCode.objects.get(user=user)
    assert record.code_hash != code and code not in record.code_hash

    bad = api_client.post("/api/v1/auth/verify-email-code/", {
        "email": "otp@example.com", "code": _wrong(code)}, format="json")
    assert bad.status_code == 400
    assert bad.data["error"]["code"] == "invalid_code"

    ok = api_client.post("/api/v1/auth/verify-email-code/", {
        "email": "OTP@example.com", "code": code}, format="json")
    assert ok.status_code == 200, ok.data
    assert ok.data["email"] == "otp@example.com"
    assert ok.data["wholesale_status"] == "none"
    user.refresh_from_db()
    assert user.is_active is True and user.email_verified is True
    # Session started by verification; code consumed.
    assert api_client.get("/api/v1/auth/me/").status_code == 200
    record.refresh_from_db()
    assert record.consumed_at is not None
    again = api_client.post("/api/v1/auth/verify-email-code/", {
        "email": "otp@example.com", "code": code}, format="json")
    assert again.status_code == 400
    assert again.data["error"]["code"] == "invalid_code"


@OTP_ON
def test_otp_login_before_verify_email_not_verified(api_client):
    _register_retail(api_client, "pending-login@example.com")
    resp = api_client.post("/api/v1/auth/login/", {
        "email": "pending-login@example.com", "password": PWD},
        format="json")
    assert resp.status_code == 400
    assert resp.data["error"]["code"] == "email_not_verified"
    # Wrong password: generic, no enumeration.
    resp = api_client.post("/api/v1/auth/login/", {
        "email": "pending-login@example.com",
        "password": "Wrong!Pass123"}, format="json")
    assert resp.data["error"]["code"] == "invalid_credentials"
    # Re-register while unverified: existing-email error (use resend).
    resp = _register_retail(api_client, "pending-login@example.com")
    assert resp.status_code == 400
    assert "already exists" in str(resp.data)


@OTP_ON
def test_otp_expired_code(api_client):
    _register_retail(api_client, "expired@example.com")
    code = _mailed_code()
    EmailVerificationCode.objects.update(
        expires_at=timezone.now() - timedelta(minutes=1))
    resp = api_client.post("/api/v1/auth/verify-email-code/", {
        "email": "expired@example.com", "code": code}, format="json")
    assert resp.status_code == 400
    assert resp.data["error"]["code"] == "expired_code"


@OTP_ON
def test_otp_too_many_attempts(api_client):
    _register_retail(api_client, "attempts@example.com")
    code = _mailed_code()
    for _ in range(5):
        resp = api_client.post("/api/v1/auth/verify-email-code/", {
            "email": "attempts@example.com", "code": _wrong(code)},
            format="json")
    assert resp.data["error"]["code"] == "too_many_attempts"
    # Even the correct code is refused now.
    resp = api_client.post("/api/v1/auth/verify-email-code/", {
        "email": "attempts@example.com", "code": code}, format="json")
    assert resp.data["error"]["code"] == "too_many_attempts"
    assert User.objects.get(
        email="attempts@example.com").is_active is False


@OTP_ON
def test_otp_resend_generic_and_invalidates_old(api_client):
    # Unknown email: generic 200, no mail (no enumeration).
    resp = api_client.post("/api/v1/auth/resend-email-code/", {
        "email": "nobody@example.com"}, format="json")
    assert resp.status_code == 200
    assert not mail.outbox
    _register_retail(api_client, "resend@example.com")
    old_code = _mailed_code()
    resp = api_client.post("/api/v1/auth/resend-email-code/", {
        "email": "resend@example.com"}, format="json")
    assert resp.status_code == 200
    new_code = _mailed_code()
    if new_code != old_code:
        bad = api_client.post("/api/v1/auth/verify-email-code/", {
            "email": "resend@example.com", "code": old_code},
            format="json")
        assert bad.data["error"]["code"] == "invalid_code"
    ok = api_client.post("/api/v1/auth/verify-email-code/", {
        "email": "resend@example.com", "code": new_code}, format="json")
    assert ok.status_code == 200


# --- OTP off: unchanged registration ---------------------------------------

@OTP_OFF
def test_otp_off_retail_register_active_with_session(api_client):
    resp = _register_retail(api_client, "nootp@example.com")
    assert resp.status_code == 201, resp.data
    assert resp.data["email"] == "nootp@example.com"
    assert User.objects.get(email="nootp@example.com").is_active is True
    assert api_client.get("/api/v1/auth/me/").status_code == 200
    assert not mail.outbox


# --- Wholesale: pending, approval, rejection, reapply ----------------------

@OTP_ON
def test_otp_wholesale_register_verify_lands_pending(
        api_client, moq_product):
    resp = _register_wholesale(api_client)
    assert resp.status_code == 201, resp.data
    assert resp.data["verification_required"] is True
    assert resp.data["wholesale_status"] == "pending"
    user = User.objects.get(email="shop@example.com")
    assert user.is_active is False
    assert user.wholesale_status == "pending"
    assert api_client.get("/api/v1/auth/me/").status_code in (401, 403)
    # Wholesale login before verification: email_not_verified.
    resp = api_client.post("/api/v1/auth/wholesale/login/", {
        "email": "shop@example.com", "password": PWD}, format="json")
    assert resp.data["error"]["code"] == "email_not_verified"

    ok = api_client.post("/api/v1/auth/verify-email-code/", {
        "email": "shop@example.com", "code": _mailed_code()},
        format="json")
    assert ok.status_code == 200, ok.data
    assert ok.data["wholesale_status"] == "pending"
    assert ok.data["is_wholesale"] is False
    # Pending: no wholesale price visible, retail pricing at MOQ.
    resp = api_client.get(f"/api/v1/catalog/products/{moq_product.pk}/")
    assert "wholesale_price" not in set(_keys_recursive(resp.data))
    user.refresh_from_db()
    assert resolve_unit_price(
        user=user, product=moq_product, quantity=30,
    ) == (Decimal("200.00"), False)


@OTP_OFF
def test_wholesale_pending_then_approve_sees_prices(
        api_client, owner, moq_product):
    resp = _register_wholesale(api_client, "approve-me@example.com")
    assert resp.status_code == 201
    assert resp.data["wholesale_status"] == "pending"
    user = User.objects.get(email="approve-me@example.com")
    # Pending login (dedicated) works and shows status.
    api_client.logout()
    resp = api_client.post("/api/v1/auth/wholesale/login/", {
        "email": "approve-me@example.com", "password": PWD},
        format="json")
    assert resp.status_code == 200
    assert resp.data["wholesale_status"] == "pending"

    # Admin queue lists the pending request with shop/owner/contact.
    api_client.force_authenticate(owner)
    resp = api_client.get("/api/v1/admin/wholesale-requests/")
    assert resp.status_code == 200
    rows = [r for r in resp.data if r["id"] == user.pk]
    assert rows and rows[0]["business_name"] == "Harraz Shop"
    assert rows[0]["owner_name"] == "Shop Owner"
    assert rows[0]["phone"] == "01012345678"
    assert rows[0]["date_joined"]

    resp = api_client.post(
        f"/api/v1/admin/wholesale-requests/{user.pk}/approve/")
    assert resp.status_code == 200, resp.data
    assert resp.data["wholesale_status"] == "approved"
    user.refresh_from_db()
    assert user.is_wholesale is True
    assert AuditLog.objects.filter(
        action="WHOLESALE_APPROVED", actor=owner,
        target_id=str(user.pk)).exists()
    # Approved: wholesale price visible + applied at MOQ.
    api_client.force_authenticate(user)
    resp = api_client.get(f"/api/v1/catalog/products/{moq_product.pk}/")
    assert Decimal(resp.data["wholesale_price"]) == Decimal("150.00")
    assert resolve_unit_price(
        user=user, product=moq_product, quantity=30,
    ) == (Decimal("150.00"), True)
    # Double approve: not pending anymore.
    api_client.force_authenticate(owner)
    resp = api_client.post(
        f"/api/v1/admin/wholesale-requests/{user.pk}/approve/")
    assert resp.status_code == 400
    assert resp.data["error"]["code"] == "wholesale_not_pending"


@OTP_OFF
def test_wholesale_reject_then_reapply(api_client, owner, moq_product):
    _register_wholesale(api_client, "reject-me@example.com")
    user = User.objects.get(email="reject-me@example.com")
    api_client.force_authenticate(owner)
    resp = api_client.post(
        f"/api/v1/admin/wholesale-requests/{user.pk}/reject/")
    assert resp.status_code == 200
    assert resp.data["wholesale_status"] == "rejected"
    assert AuditLog.objects.filter(
        action="WHOLESALE_REJECTED", actor=owner,
        target_id=str(user.pk)).exists()
    user.refresh_from_db()
    assert user.is_wholesale is False
    assert resolve_unit_price(
        user=user, product=moq_product, quantity=30,
    ) == (Decimal("200.00"), False)

    # Rejected account reapplies (authenticated) -> pending again.
    api_client.force_authenticate(user)
    resp = api_client.post("/api/v1/auth/wholesale/reapply/", {
        "business_name": "Harraz Shop 2", "phone": "01098765432"},
        format="json")
    assert resp.status_code == 200, resp.data
    assert resp.data["wholesale_status"] == "pending"
    assert resp.data["business_name"] == "Harraz Shop 2"
    assert AuditLog.objects.filter(
        action="WHOLESALE_APPLICATION_SUBMITTED", actor=user).exists()


@OTP_OFF
def test_non_staff_cannot_list_or_approve(
        api_client, customer, staff, make_user):
    _register_wholesale(api_client, "guarded@example.com")
    user = User.objects.get(email="guarded@example.com")
    for actor in (customer, user):
        api_client.force_authenticate(actor)
        assert api_client.get(
            "/api/v1/admin/wholesale-requests/").status_code == 403
        assert api_client.post(
            f"/api/v1/admin/wholesale-requests/{user.pk}/approve/"
        ).status_code == 403
    # STAFF role may view the queue but not decide.
    api_client.force_authenticate(staff)
    assert api_client.get(
        "/api/v1/admin/wholesale-requests/").status_code == 200
    assert api_client.post(
        f"/api/v1/admin/wholesale-requests/{user.pk}/approve/"
    ).status_code == 403
    user.refresh_from_db()
    assert user.wholesale_status == "pending"


@OTP_OFF
def test_owner_apply_pending_no_prices_self_approve_prices(
        api_client, owner, moq_product):
    """Ahmed's flow: owner account applies, stays OWNER, priced
    retail while pending, approves himself, then wholesale."""
    api_client.force_authenticate(owner)
    resp = api_client.post("/api/v1/auth/wholesale/apply/", {
        "business_name": "Ahmed Shop", "phone": "01012345678"},
        format="json")
    assert resp.status_code == 200, resp.data
    assert resp.data["role"] == Role.OWNER  # role kept
    assert resp.data["wholesale_status"] == "pending"
    assert resp.data["is_wholesale"] is False
    owner.refresh_from_db()
    assert owner.role == Role.OWNER
    # Applied pricing is retail while pending (catalog visibility
    # for staff roles is the catalog-management exception).
    assert resolve_unit_price(
        user=owner, product=moq_product, quantity=30,
    ) == (Decimal("200.00"), False)
    # Applying again while pending is a clear error.
    resp = api_client.post("/api/v1/auth/wholesale/apply/", {
        "business_name": "Ahmed Shop", "phone": "01012345678"},
        format="json")
    assert resp.status_code == 400
    assert resp.data["error"]["code"] == "wholesale_pending"

    # Owner approves himself in Requests.
    resp = api_client.post(
        f"/api/v1/admin/wholesale-requests/{owner.pk}/approve/")
    assert resp.status_code == 200, resp.data
    assert resp.data["wholesale_status"] == "approved"
    assert resp.data["role"] == Role.OWNER
    owner.refresh_from_db()
    assert owner.is_wholesale is True
    assert resolve_unit_price(
        user=owner, product=moq_product, quantity=30,
    ) == (Decimal("150.00"), True)
    assert AuditLog.objects.filter(
        action="WHOLESALE_APPROVED", actor=owner,
        target_id=str(owner.pk)).exists()


@OTP_OFF
def test_retail_apply_and_admin_cannot_self_approve(
        api_client, customer, administrator):
    api_client.force_authenticate(customer)
    resp = api_client.post("/api/v1/auth/wholesale/apply/", {
        "business_name": "Retail Shop", "phone": "01012345678"},
        format="json")
    assert resp.status_code == 200
    assert resp.data["wholesale_status"] == "pending"
    assert resp.data["role"] == Role.CUSTOMER
    # Apply requires shop name + valid phone.
    api_client.force_authenticate(administrator)
    resp = api_client.post("/api/v1/auth/wholesale/apply/", {
        "business_name": "  ", "phone": "123"}, format="json")
    assert resp.status_code == 400
    resp = api_client.post("/api/v1/auth/wholesale/apply/", {
        "business_name": "Admin Shop", "phone": "01012345678"},
        format="json")
    assert resp.status_code == 200
    # Administrator may NOT approve themselves (owner-only exception).
    resp = api_client.post(
        f"/api/v1/admin/wholesale-requests/{administrator.pk}/approve/")
    assert resp.status_code == 403
    administrator.refresh_from_db()
    assert administrator.wholesale_status == "pending"


def test_django_admin_requests_queue(owner, make_user):
    from django.contrib.admin.sites import AdminSite

    from apps.accounts.admin import WholesaleRequestAdmin
    from apps.accounts.models import WholesaleRequest

    pending = make_user()
    User.objects.filter(pk=pending.pk).update(
        wholesale_status="pending", business_name="Queue Shop",
        phone="01012345678")
    make_user()  # retail, not in queue
    admin_obj = WholesaleRequestAdmin(WholesaleRequest, AdminSite())
    request = RequestFactory().get("/admin/accounts/wholesalerequest/")
    request.user = owner
    assert admin_obj.has_view_permission(request) is True
    assert list(admin_obj.get_queryset(request).values_list(
        "pk", flat=True)) == [pending.pk]
    with mock.patch.object(admin_obj, "message_user"):
        admin_obj.approve_requests(
            request, admin_obj.get_queryset(request))
    pending.refresh_from_db()
    assert pending.wholesale_status == "approved"
    assert pending.is_wholesale is True
    assert AuditLog.objects.filter(
        action="WHOLESALE_APPROVED", actor=owner,
        target_id=str(pending.pk)).exists()
