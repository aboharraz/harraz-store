"""Security batch 2026-12-14: refunds, admin, guest limits, OTP, misc."""
from datetime import timedelta
from decimal import Decimal

import pytest
from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.utils import timezone

from apps.accounts.models import Role, User
from apps.orders.models import Order
from apps.orders.services import expire_reservations
from apps.payments.models import PaymentAttempt
from apps.payments.services import mark_cod_collected, request_refund
from tests.orders.test_guest_checkout_repair import _guest
from tests.payments.test_payments import _delivered_order

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _clear_cache():
    cache.clear()
    yield
    cache.clear()


def test_refund_rejects_zero_negative_and_counts_open_refunds(
        api_client, customer, staff, stocked_product, address,
        shipping_rate):
    order = _delivered_order(api_client, customer, staff, stocked_product,
                             address, shipping_rate)
    mark_cod_collected(actor=staff, attempt=PaymentAttempt.objects.get(
        order=order))
    for bad in (Decimal("-5"), Decimal("0")):
        with pytest.raises(ValidationError):
            request_refund(actor=customer, order=order, amount=bad)
    request_refund(actor=customer, order=order, amount=Decimal("200"))
    # 200 is already promised; two more refunds cannot add up past paid.
    with pytest.raises(ValidationError):
        request_refund(actor=customer, order=order, amount=Decimal("200"))


def test_refund_api_rejects_negative_amount(api_client, customer, staff,
                                            stocked_product, address,
                                            shipping_rate):
    order = _delivered_order(api_client, customer, staff, stocked_product,
                             address, shipping_rate)
    mark_cod_collected(actor=staff, attempt=PaymentAttempt.objects.get(
        order=order))
    api_client.force_authenticate(customer)
    resp = api_client.post("/api/v1/payments/refunds/", {
        "order": order.pk, "amount": "-10.00"}, format="json")
    assert resp.status_code == 400


def test_django_admin_money_models_are_read_only(rf, owner):
    from django.contrib import admin

    from apps.orders.models import Order as O
    from apps.payments.models import Refund

    request = rf.get("/")
    request.user = owner
    for model in (O, Refund, PaymentAttempt):
        ma = admin.site._registry[model]
        assert not ma.has_add_permission(request)
        assert not ma.has_change_permission(request)
        assert not ma.has_delete_permission(request)


def test_staff_cannot_set_collected_or_edit_shipping(api_client, staff, owner,
                                                     product, governorate,
                                                     shipping_rate):
    api_client.force_authenticate(staff)
    resp = api_client.post("/api/v1/admin/orders/1/collected/",
                           {"collected_amount": "1.00"}, format="json")
    assert resp.status_code == 403
    resp = api_client.patch(
        f"/api/v1/admin/shipping-fees/{governorate.pk}/",
        {"fee": "1.00"}, format="json")
    assert resp.status_code == 403
    resp = api_client.post("/api/v1/admin/delivery-areas/", {}, format="json")
    assert resp.status_code == 403
    assert api_client.get("/api/v1/admin/delivery-areas/").status_code == 200
    api_client.force_authenticate(owner)
    resp = api_client.patch(
        f"/api/v1/admin/shipping-fees/{governorate.pk}/",
        {"fee": "55.00"}, format="json")
    assert resp.status_code == 200


def test_schema_is_owner_only(api_client, staff, owner):
    api_client.force_authenticate(staff)
    assert api_client.get("/api/schema/").status_code == 403
    api_client.force_authenticate(owner)
    assert api_client.get("/api/schema/").status_code == 200


def test_guest_unit_caps(api_client, stocked_product, governorate):
    resp = _guest(api_client, stocked_product, governorate, key="cap-1",
                  qty=11)
    assert resp.status_code == 400


def test_guest_open_order_limit_per_phone(api_client, stocked_product,
                                          governorate):
    for i in range(2):
        assert _guest(api_client, stocked_product, governorate,
                      key=f"lim-{i}", qty=1).status_code == 201
    assert _guest(api_client, stocked_product, governorate, key="lim-3",
                  qty=1).status_code == 400
    # A different phone is unaffected.
    assert _guest(api_client, stocked_product, governorate, key="lim-4",
                  qty=1, phone="01123456789").status_code == 201


def test_guest_reservation_expires_sooner_than_account_orders(
        api_client, stocked_product, governorate):
    assert _guest(api_client, stocked_product, governorate, key="exp-1",
                  qty=1).status_code == 201
    order = Order.objects.get(idempotency_key="exp-1".ljust(16, "0"))
    Order.objects.filter(pk=order.pk).update(
        created_at=timezone.now() - timedelta(hours=13))
    assert expire_reservations() == [order.number]


def test_email_code_does_not_reactivate_disabled_account(make_user):
    from apps.accounts.email_otp import issue_email_code, verify_email_code

    user = make_user()
    User.objects.filter(pk=user.pk).update(
        is_active=False, last_login=timezone.now(), email_verified=False)
    user.refresh_from_db()
    record = issue_email_code(user)
    ok, err = verify_email_code(user, "000000")
    assert not ok
    user.refresh_from_db()
    assert not user.is_active


def test_low_stock_filter_is_paginated_queryset(api_client, staff,
                                                stocked_product):
    api_client.force_authenticate(staff)
    resp = api_client.get("/api/v1/inventory/stock/?low_stock=1")
    assert resp.status_code == 200


def test_analytics_bad_date_is_400(api_client, owner):
    api_client.force_authenticate(owner)
    resp = api_client.get("/api/v1/analytics/overview/?from=not-a-date")
    assert resp.status_code == 400
