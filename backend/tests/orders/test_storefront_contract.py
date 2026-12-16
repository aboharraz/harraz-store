"""Phase 2 storefront contract tests (2026-12-07).

The genuinely new slice the storefront integration depends on —
everything else (server totals, idempotency, oversell, wholesale,
webhook signatures) is already covered by test_orders.py /
test_payments.py and is NOT duplicated here:

* anonymous catalog reads expose ACTIVE products only, while staff
  sessions also see drafts (the storefront's public mapping relies on
  this);
* anonymous checkout / cart / address / order calls are rejected
  (the storefront's login gate relies on this);
* governorates are public (the checkout address form relies on this);
* a customer session can complete the exact storefront sequence:
  address → cart → checkout, and the response carries the server
  order number + shipping fee the WhatsApp message is built from.
"""
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model

from apps.catalog.models import Product, ProductStatus
from apps.shipping.models import ShippingRate

pytestmark = pytest.mark.django_db


def test_public_catalog_shows_active_only(api_client, stocked_product, category):
    Product.objects.create(
        name="Draft Item", slug="draft-item", sku="DRAFT-001",
        category=category, base_price=Decimal("10.00"),
        status=ProductStatus.DRAFT,
    )
    resp = api_client.get("/api/v1/catalog/products/")
    assert resp.status_code == 200
    slugs = [p["slug"] for p in resp.data["results"]]
    assert stocked_product.slug in slugs
    assert "draft-item" not in slugs


def test_staff_catalog_includes_drafts(api_client, staff, stocked_product, category):
    Product.objects.create(
        name="Draft Item", slug="draft-item", sku="DRAFT-001",
        category=category, base_price=Decimal("10.00"),
        status=ProductStatus.DRAFT,
    )
    api_client.force_authenticate(staff)
    resp = api_client.get("/api/v1/catalog/products/")
    slugs = [p["slug"] for p in resp.data["results"]]
    assert "draft-item" in slugs


def test_anonymous_commerce_endpoints_rejected(api_client):
    for method, url in [
        ("get", "/api/v1/cart/"),
        ("post", "/api/v1/checkout/"),
        ("get", "/api/v1/orders/"),
        ("get", "/api/v1/customers/addresses/"),
        ("get", "/api/v1/auth/me/"),
    ]:
        resp = getattr(api_client, method)(url, {}, format="json") if method == "post" else getattr(api_client, method)(url)
        assert resp.status_code in (401, 403), (url, resp.status_code)


def test_governorates_are_public(api_client, governorate):
    resp = api_client.get("/api/v1/shipping/governorates/")
    assert resp.status_code == 200
    names = [g["name"] for g in resp.data]
    assert governorate.name in names


def test_storefront_sequence_end_to_end(api_client, customer, stocked_product,
                                       governorate, city):
    ShippingRate.objects.create(governorate=governorate, fee=Decimal("45.00"))
    api_client.force_authenticate(customer)
    addr = api_client.post("/api/v1/customers/addresses/", {
        "recipient_name": "Storefront Customer", "phone": "01012345678",
        "governorate": governorate.pk, "city": city.pk,
        "street": "1 Contract Street", "label": "Home",
    }, format="json")
    assert addr.status_code == 201, addr.data
    add = api_client.post("/api/v1/cart/items/", {
        "product": stocked_product.pk, "quantity": 2,
    }, format="json")
    assert add.status_code in (200, 201), add.data
    resp = api_client.post("/api/v1/checkout/", {
        "idempotency_key": "storefront-contract-1",
        "delivery_method": "DELIVERY", "address": addr.data["id"],
        "customer_notes": "",
    }, format="json")
    assert resp.status_code == 201, resp.data
    # Server numbers the WhatsApp message must use verbatim:
    assert resp.data["number"].startswith("HZ-")
    assert Decimal(resp.data["shipping_fee"]) == Decimal("27.00")  # 60% of 45
    assert Decimal(resp.data["shipping_store_share"]) == Decimal("18.00")
    assert Decimal(resp.data["total"]) == Decimal(resp.data["subtotal"]) + Decimal("27.00")
    # Duplicate submit with the same key returns the SAME order (200).
    again = api_client.post("/api/v1/checkout/", {
        "idempotency_key": "storefront-contract-1",
        "delivery_method": "DELIVERY", "address": addr.data["id"],
        "customer_notes": "",
    }, format="json")
    assert again.status_code == 200
    assert again.data["number"] == resp.data["number"]
    assert get_user_model() is not None  # (sanity: auth model wired)
