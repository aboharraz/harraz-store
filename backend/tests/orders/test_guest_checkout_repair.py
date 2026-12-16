"""Repair batch 2026-12-12: guest checkout, track_stock, P1 fixes."""
import hashlib
from datetime import timedelta
from decimal import Decimal

import pytest
from django.core.cache import cache
from django.core.management import call_command
from django.utils import timezone

from apps.accounts.models import Role, User
from apps.audit.models import AuditLog
from apps.catalog.models import Product, ProductVariant
from apps.inventory.models import StockLevel
from apps.inventory.services import adjust_stock
from apps.orders.models import Order
from apps.orders.services import expire_reservations
from apps.payments.models import PaymentAttempt, PaymentTransaction

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _clear_throttles():
    cache.clear()
    yield
    cache.clear()


def _guest(api_client, product, governorate, key="g-1", qty=2,
           phone="+20 101 234 5678", variant_id=None, use_area=True):
    item = {"product_id": product.pk, "quantity": qty}
    if variant_id:
        item["variant_id"] = variant_id
    payload = {
        "idempotency_key": key.ljust(16, "0"), "recipient_name": "Guest Buyer",
        "phone": phone, "governorate_id": governorate.pk,
        "address": "12 Nile St", "notes": "call first", "items": [item],
    }
    if use_area:
        # Dakahlia checkout requires a delivery area (Al-Dahshan
        # areas, 2026-12-13): pick the seeded جديلة (30 EGP).
        from apps.shipping.models import DeliveryArea

        area = DeliveryArea.objects.filter(
            governorate=governorate, name_ar="جديلة").first()
        if area is not None:
            payload["delivery_area_id"] = area.pk
    return api_client.post("/api/v1/orders/guest-checkout/", payload,
                           format="json")


def test_guest_checkout_untracked_no_shipping_rate(api_client, product,
                                                   governorate):
    # Unknown-fee path is for governorates WITHOUT delivery areas and
    # without a rate (Dakahlia now has areas and requires picking
    # one), so this uses Cairo.
    from apps.shipping.models import Governorate

    cairo, _ = Governorate.objects.get_or_create(
        name="Cairo", defaults={"name_ar": "القاهرة"})
    resp = _guest(api_client, product, cairo, qty=10)  # guest per-line cap (finding 4)
    assert resp.status_code == 201, resp.data
    # Retail always for guests (200, never wholesale 150), fee unknown.
    assert Decimal(resp.data["subtotal"]) == Decimal("2000.00")
    assert resp.data["is_wholesale"] is False
    assert resp.data["shipping_fee_known"] is False
    assert Decimal(resp.data["shipping_fee"]) == Decimal("0")
    assert Decimal(resp.data["deposit_amount"]) == Decimal("1000.00")
    assert resp.data["stock_state"] == "NONE"  # untracked, no reservation
    order = Order.objects.get(number=resp.data["number"])
    assert order.user_id is None and order.phone == "01012345678"
    token = resp.data["guest_lookup_token"]
    assert order.guest_lookup_token_hash == hashlib.sha256(
        token.encode()).hexdigest()
    assert token not in order.guest_lookup_token_hash
    attempt = PaymentAttempt.objects.get(order=order)
    assert attempt.method == "COD" and attempt.amount == order.total
    assert AuditLog.objects.filter(action="GUEST_ORDER_PLACED").exists()
    assert not StockLevel.objects.filter(product=product).exists()


def test_guest_checkout_with_rate_and_idempotent_retry(
        api_client, product, governorate, shipping_rate):
    first = _guest(api_client, product, governorate, qty=1,
                   use_area=False)
    assert first.status_code == 201
    assert first.data["shipping_fee_known"] is True
    assert Decimal(first.data["total"]) == Decimal("230.00")  # 200 + 60% of 50 shipping
    assert Decimal(first.data["shipping_store_share"]) == Decimal("20.00")
    assert first.data["availability_confirmed"] is False
    assert first.data["deposit_due_now"] is False
    second = _guest(api_client, product, governorate, qty=1,
                    phone="01012345678",
                    use_area=False)  # same normalized phone + key
    assert second.status_code == 200
    assert second.data["number"] == first.data["number"]
    assert second.data["guest_lookup_token"] == first.data["guest_lookup_token"]
    assert Order.objects.count() == 1
    assert PaymentAttempt.objects.count() == 1


def test_guest_checkout_validation(api_client, product, governorate, category):
    assert _guest(api_client, product, governorate, phone="123").status_code == 400
    assert _guest(api_client, product, governorate, qty=1001).status_code == 400
    draft = Product.objects.create(
        name="D", slug="d1", sku="D-1", category=category,
        base_price="10.00", status="DRAFT")
    assert _guest(api_client, draft, governorate, key="g-d").status_code == 400
    other = Product.objects.create(
        name="O", slug="o1", sku="O-1", category=category,
        base_price="10.00", status="ACTIVE")
    variant = ProductVariant.objects.create(product=other, sku="O-1-A", name="X")
    resp = _guest(api_client, product, governorate, key="g-v",
                  variant_id=variant.pk)
    assert resp.status_code == 400
    resp = api_client.post("/api/v1/orders/guest-checkout/", {
        "idempotency_key": "g-many-000000000", "recipient_name": "G",
        "phone": "01012345678", "governorate_id": governorate.pk,
        "address": "S",
        "items": [{"product_id": product.pk, "quantity": 1}] * 51,
    }, format="json")
    assert resp.status_code == 400
    assert Order.objects.count() == 0


def test_guest_tracking_token(api_client, product, governorate):
    created = _guest(api_client, product, governorate, qty=1)
    token = created.data["guest_lookup_token"]
    ok = api_client.post("/api/v1/orders/guest-track/", {
        "order_number": created.data["number"],
        "guest_lookup_token": token, "phone": "+201012345678"}, format="json")
    assert ok.status_code == 200 and ok.data["number"] == created.data["number"]
    assert "guest_lookup_token" not in ok.data
    for bad in ({"order_number": created.data["number"],
                 "guest_lookup_token": "wrong"},
                {"order_number": "HZ-99999999", "guest_lookup_token": token},
                {"order_number": created.data["number"],
                 "guest_lookup_token": token, "phone": "01099999999"}):
        assert api_client.post("/api/v1/orders/guest-track/", bad,
                               format="json").status_code == 404


def test_logged_checkout_untracked_product_succeeds(
        api_client, customer, product, address, shipping_rate):
    api_client.force_authenticate(customer)
    api_client.post("/api/v1/cart/items/",
                    {"product": product.pk, "quantity": 3}, format="json")
    resp = api_client.post("/api/v1/checkout/", {
        "idempotency_key": "u-1", "delivery_method": "DELIVERY",
        "address": address.pk}, format="json")
    assert resp.status_code == 201, resp.data
    assert resp.data["stock_state"] == "NONE"
    # Confirm + cancel untracked: no stock rows touched, no failure.
    resp = api_client.post(f"/api/v1/orders/{resp.data['id']}/cancel/", {},
                           format="json")
    assert resp.status_code == 200 and resp.data["stock_state"] == "NONE"


def test_tracked_product_reserves_and_catalog_availability(
        api_client, product, governorate, staff):
    adjust_stock(actor=staff, product=product, delta=5, reason="init")
    product.refresh_from_db()
    assert product.track_stock is True  # adjust = opt-in to tracking
    resp = api_client.get(f"/api/v1/catalog/products/{product.pk}/")
    assert resp.data["availability"] == {
        "state": "in_stock", "track_stock": True, "available_quantity": 5}
    created = _guest(api_client, product, governorate, qty=2)
    assert created.status_code == 201
    assert created.data["stock_state"] == "RESERVED"
    assert StockLevel.objects.get(product=product).reserved == 2
    assert _guest(api_client, product, governorate, key="g-over",
                  qty=4).status_code == 400  # only 3 available


def test_catalog_availability_untracked_is_honest(api_client, product):
    resp = api_client.get(f"/api/v1/catalog/products/{product.pk}/")
    assert resp.data["track_stock"] is False
    assert resp.data["availability"] == {
        "state": "confirm_on_order", "track_stock": False,
        "available_quantity": None}
    assert "wholesale_price" not in resp.data


def test_cart_patch_quantity_cap(api_client, customer, product):
    api_client.force_authenticate(customer)
    api_client.post("/api/v1/cart/items/",
                    {"product": product.pk, "quantity": 1}, format="json")
    item_id = api_client.get("/api/v1/cart/").data["items"][0]["id"]
    resp = api_client.patch(f"/api/v1/cart/items/{item_id}/",
                            {"quantity": 1001}, format="json")
    assert resp.status_code == 400
    resp = api_client.patch(f"/api/v1/cart/items/{item_id}/",
                            {"quantity": 1000}, format="json")
    assert resp.status_code == 200


def test_role_flag_sync_on_save(make_user):
    user = make_user()
    for role, staff_flag, super_flag in [
            (Role.STAFF, True, False), (Role.ADMINISTRATOR, True, False),
            (Role.OWNER, True, True), (Role.CUSTOMER, False, False),
            (Role.WHOLESALE_CUSTOMER, False, False)]:
        user.role = role
        user.save(update_fields=["role"])
        user.refresh_from_db()
        assert (user.is_staff, user.is_superuser) == (staff_flag, super_flag)


def _reserved_order(api_client, product, governorate, staff, key, age_hours):
    adjust_stock(actor=staff, product=product, delta=10, reason="init")
    created = _guest(api_client, product, governorate, key=key, qty=2)
    assert created.status_code == 201
    Order.objects.filter(pk=created.data["id"]).update(
        created_at=timezone.now() - timedelta(hours=age_hours))
    return created.data["id"]


def test_expire_reservations(api_client, product, governorate, staff):
    old_id = _reserved_order(api_client, product, governorate, staff, "e-1", 72)
    fresh = _guest(api_client, product, governorate, key="e-2", qty=1)
    assert StockLevel.objects.get(product=product).reserved == 3
    assert expire_reservations(hours=48, dry_run=True) == [
        Order.objects.get(pk=old_id).number]
    call_command("expire_reservations", hours=48)
    old = Order.objects.get(pk=old_id)
    assert (old.status, old.stock_state) == ("CANCELLED", "RELEASED")
    assert Order.objects.get(pk=fresh.data["id"]).status == "PLACED"
    assert StockLevel.objects.get(product=product).reserved == 1
    assert expire_reservations(hours=48) == []  # idempotent
    assert AuditLog.objects.filter(
        action="ORDER_RESERVATION_EXPIRED").exists()


def test_expire_skips_verified_deposit(api_client, product, governorate, staff):
    old_id = _reserved_order(api_client, product, governorate, staff, "e-3", 72)
    Order.objects.filter(pk=old_id).update(deposit_status="VERIFIED")
    assert expire_reservations(hours=48) == []
    assert Order.objects.get(pk=old_id).status == "PLACED"


def _delivered_verified_order(api_client, customer, staff, product, address,
                              shipping_rate):
    api_client.force_authenticate(customer)
    api_client.post("/api/v1/cart/items/",
                    {"product": product.pk, "quantity": 1}, format="json")
    created = api_client.post("/api/v1/checkout/", {
        "idempotency_key": "r-1", "delivery_method": "DELIVERY",
        "address": address.pk}, format="json")
    order_id = created.data["id"]  # total 250, deposit 125, remaining 125
    Order.objects.filter(pk=order_id).update(deposit_status="VERIFIED")
    api_client.force_authenticate(staff)
    for target in ("CONFIRMED", "PREPARING", "SHIPPED", "DELIVERED"):
        resp = api_client.post(f"/api/v1/orders/{order_id}/transition/",
                               {"status": target}, format="json")
        assert resp.status_code == 200, resp.data
    return order_id


def test_collect_remaining_balance(api_client, customer, staff, product,
                                   address, shipping_rate):
    order_id = _delivered_verified_order(
        api_client, customer, staff, product, address, shipping_rate)
    # Full-total COD collection is refused after verified deposit.
    attempt = PaymentAttempt.objects.get(order_id=order_id)
    resp = api_client.post(
        f"/api/v1/payments/attempts/{attempt.pk}/collect-cod/", {},
        format="json")
    assert resp.status_code == 400
    resp = api_client.post(f"/api/v1/orders/{order_id}/collect-remaining/",
                           {}, format="json")
    assert resp.status_code == 200, resp.data
    assert resp.data["deposit_status"] == "FULLY_PAID"
    assert Decimal(resp.data["remaining_payment_attempt"]["amount"]) == Decimal("115.00")
    # Idempotent repeat: same attempt, one transaction.
    again = api_client.post(f"/api/v1/orders/{order_id}/collect-remaining/",
                            {}, format="json")
    assert again.status_code == 200
    assert again.data["remaining_payment_attempt"]["id"] == \
        resp.data["remaining_payment_attempt"]["id"]
    assert PaymentTransaction.objects.filter(
        provider_transaction_id__startswith="cod-remaining-").count() == 1
    # Customers cannot collect.
    api_client.force_authenticate(customer)
    assert api_client.post(f"/api/v1/orders/{order_id}/collect-remaining/",
                           {}, format="json").status_code == 403


def test_collect_remaining_requires_verified_deposit(
        api_client, customer, staff, product, address, shipping_rate):
    api_client.force_authenticate(customer)
    api_client.post("/api/v1/cart/items/",
                    {"product": product.pk, "quantity": 1}, format="json")
    created = api_client.post("/api/v1/checkout/", {
        "idempotency_key": "r-2", "delivery_method": "DELIVERY",
        "address": address.pk}, format="json")
    Order.objects.filter(pk=created.data["id"]).update(status="DELIVERED")
    api_client.force_authenticate(staff)
    resp = api_client.post(
        f"/api/v1/orders/{created.data['id']}/collect-remaining/", {},
        format="json")
    assert resp.status_code == 400
    assert Order.objects.get(pk=created.data["id"]).deposit_status == "PENDING"
