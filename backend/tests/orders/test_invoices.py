"""Online buyer invoice (2026-12-18): signed link, no login."""
from decimal import Decimal

import pytest
from django.core.cache import cache

from apps.orders.models import Order
from apps.orders.services import derive_invoice_token, invoice_path

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _clear_throttles():
    cache.clear()
    yield
    cache.clear()


def _guest_order(api_client, product, governorate, shipping_rate):
    resp = api_client.post("/api/v1/orders/guest-checkout/", {
        "idempotency_key": "invoice-test-0001",
        "recipient_name": "Guest Buyer", "phone": "01012345678",
        "governorate_id": governorate.pk, "address": "12 Nile St",
        "items": [{"product_id": product.pk, "quantity": 1}],
    }, format="json")
    assert resp.status_code == 201, resp.data
    return resp


def test_invoice_link_issued_at_checkout_and_opens_without_login(
        api_client, product, governorate, shipping_rate):
    resp = _guest_order(api_client, product, governorate, shipping_rate)
    path = resp.data["invoice_path"]
    order = Order.objects.get(number=resp.data["number"])
    assert path == invoice_path(order)
    assert derive_invoice_token(order) in path

    api_client.logout()
    inv = api_client.get(
        f"/api/v1/orders/invoice/{order.number}/"
        f"{derive_invoice_token(order)}/")
    assert inv.status_code == 200, inv.data
    assert inv.data["invoice_number"] == f"INV-{order.number}"
    assert Decimal(inv.data["total"]) == Decimal("230.00")
    assert Decimal(inv.data["deposit_amount"]) == Decimal("115.00")
    assert Decimal(inv.data["amount_paid"]) == Decimal("0")
    assert Decimal(inv.data["amount_due"]) == Decimal("230.00")
    assert inv.data["items"][0]["sku_snapshot"] == product.sku
    assert inv["Cache-Control"] == "no-store"
    assert "noindex" in inv["X-Robots-Tag"]


def test_invoice_wrong_token_or_number_is_generic_404(
        api_client, product, governorate, shipping_rate):
    resp = _guest_order(api_client, product, governorate, shipping_rate)
    number = resp.data["number"]
    assert api_client.get(
        f"/api/v1/orders/invoice/{number}/{'0' * 64}/").status_code == 404
    assert api_client.get(
        "/api/v1/orders/invoice/HZ-99999999/"
        f"{derive_invoice_token(Order.objects.get(number=number))}/"
    ).status_code == 404


def test_invoice_paid_reflects_verified_deposit_then_collection(
        api_client, product, governorate, shipping_rate):
    resp = _guest_order(api_client, product, governorate, shipping_rate)
    order = Order.objects.get(number=resp.data["number"])
    url = (f"/api/v1/orders/invoice/{order.number}/"
           f"{derive_invoice_token(order)}/")

    Order.objects.filter(pk=order.pk).update(deposit_status="VERIFIED")
    inv = api_client.get(url)
    assert Decimal(inv.data["amount_paid"]) == Decimal("115.00")
    assert Decimal(inv.data["amount_due"]) == Decimal("115.00")

    Order.objects.filter(pk=order.pk).update(
        collected_amount=Decimal("230.00"), deposit_status="FULLY_PAID")
    inv = api_client.get(url)
    assert Decimal(inv.data["amount_paid"]) == Decimal("230.00")
    assert Decimal(inv.data["amount_due"]) == Decimal("0")
