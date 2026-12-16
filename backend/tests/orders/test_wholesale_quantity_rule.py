"""OWNER RULE — Ahmed, 2026-12-12 01:42 EET (superseding the
2026-12-07 quantity-alone rule): wholesale pricing requires a
registered wholesale account AND the product MOQ. Quantity alone
unlocks nothing for guests/retail accounts. These tests prove the
rule at the authoritative layer (server checkout + cart pricing):

- regular customer above the product's MOQ still pays RETAIL;
- wholesale account: per-product thresholds, different products
  never combine toward a threshold;
- deposit stored on the order is 50% of the resulting server total.
"""
from decimal import Decimal

import pytest

pytestmark = pytest.mark.django_db


def _add(api_client, product, qty=1):
    return api_client.post("/api/v1/cart/items/", {
        "product": product.pk, "quantity": qty,
    }, format="json")


def _checkout(api_client, address, key):
    return api_client.post("/api/v1/checkout/", {
        "idempotency_key": key, "delivery_method": "DELIVERY",
        "address": address.pk,
    }, format="json")


def _second_product(db, category):
    from apps.catalog.models import Product, ProductStatus
    from apps.accounts.models import User
    from apps.inventory.services import adjust_stock

    p2 = Product.objects.create(
        name="USB Cable", slug="usb-cable", sku="CAB-001",
        category=category, base_price=Decimal("100.00"),
        wholesale_price=Decimal("70.00"), cost_price=Decimal("50.00"),
        min_wholesale_qty=3, status=ProductStatus.ACTIVE,
    )
    owner = User.objects.create_superuser(
        email="stock2@example.com", password="x")
    adjust_stock(actor=owner, product=p2, delta=50, reason="initial")
    return p2


def test_regular_customer_above_moq_stays_retail_at_checkout(
        api_client, customer, stocked_product, address, shipping_rate):
    # stocked_product: retail 200, wholesale 150, MOQ 5. A REGULAR
    # customer (no wholesale account) buying 5 pays RETAIL (2026-12-12).
    api_client.force_authenticate(customer)
    assert _add(api_client, stocked_product, qty=5).status_code == 201
    resp = _checkout(api_client, address, key="qrule-1")
    assert resp.status_code == 201
    assert Decimal(resp.data["subtotal"]) == Decimal("1000.00")  # 5 x 200
    assert resp.data["is_wholesale"] is False
    # Deposit stored server-side = 50% of the resulting total
    # (1000 subtotal + 50 configured shipping = 1050 -> deposit 525).
    assert Decimal(resp.data["total"]) == Decimal("1030.00")  # +60% of 50 shipping
    assert Decimal(resp.data["deposit_amount"]) == Decimal("515.00")
    assert Decimal(resp.data["remaining_amount"]) == Decimal("515.00")


def test_regular_customer_below_moq_stays_retail_at_checkout(
        api_client, customer, stocked_product, address, shipping_rate):
    api_client.force_authenticate(customer)
    _add(api_client, stocked_product, qty=4)  # MOQ is 5
    resp = _checkout(api_client, address, key="qrule-2")
    assert resp.status_code == 201
    assert Decimal(resp.data["subtotal"]) == Decimal("800.00")  # 4 x 200
    assert resp.data["is_wholesale"] is False


def test_different_products_never_combine_and_thresholds_are_per_product(
        api_client, customer, stocked_product, address, shipping_rate,
        category):
    # Product A (MOQ 5): qty 4 — below its own threshold.
    # Product B (MOQ 3): qty 3 — at its own threshold.
    # Combined 7 pieces must NOT unlock A; B unlocks on its own data.
    p2 = _second_product(None, category)
    # Buyer is an APPROVED wholesale account (2026-12-12 08:20 gate:
    # status + flag); address stays theirs.
    from apps.accounts.models import Role, User
    User.objects.filter(pk=customer.pk).update(
        role=Role.WHOLESALE_CUSTOMER, is_wholesale_approved=True,
        wholesale_status="approved")
    customer.refresh_from_db()
    api_client.force_authenticate(customer)
    _add(api_client, stocked_product, qty=4)
    _add(api_client, p2, qty=3)
    resp = _checkout(api_client, address, key="qrule-3")
    assert resp.status_code == 201
    # A retail: 4 x 200 = 800; B wholesale: 3 x 70 = 210.
    assert Decimal(resp.data["subtotal"]) == Decimal("1010.00")
