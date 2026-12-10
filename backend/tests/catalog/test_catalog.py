from decimal import Decimal

import pytest

from apps.catalog.models import Product, ProductStatus, UsedIPhone
from apps.catalog.pricing import resolve_unit_price

pytestmark = pytest.mark.django_db


def test_public_sees_only_active_products(api_client, product, category):
    Product.objects.create(
        name="Draft Item", slug="draft-item", sku="DRAFT-1", category=category,
        base_price=Decimal("10.00"), status=ProductStatus.DRAFT,
    )
    resp = api_client.get("/api/v1/catalog/products/")
    names = [row["name"] for row in resp.data["results"]]
    assert "Silicone Case" in names
    assert "Draft Item" not in names


def test_cost_price_never_exposed(api_client, product):
    resp = api_client.get(f"/api/v1/catalog/products/{product.pk}/")
    assert resp.status_code == 200
    assert "cost_price" not in resp.data


def test_customer_cannot_create_product(api_client, customer, category):
    api_client.force_authenticate(customer)
    resp = api_client.post("/api/v1/catalog/products/", {
        "name": "Fake", "slug": "fake", "sku": "FAKE-1",
        "category": category.pk, "base_price": "10.00", "status": "ACTIVE",
    }, format="json")
    assert resp.status_code == 403


def test_search_and_filter(api_client, product, category):
    Product.objects.create(
        name="Glass Protector", slug="glass", sku="GLS-1", category=category,
        base_price=Decimal("80.00"), status=ProductStatus.ACTIVE,
    )
    resp = api_client.get("/api/v1/catalog/products/?search=glass")
    assert [r["name"] for r in resp.data["results"]] == ["Glass Protector"]
    resp = api_client.get(f"/api/v1/catalog/products/?category={category.slug}")
    assert len(resp.data["results"]) == 2


def test_retail_price_resolution_below_moq(product, customer):
    # Below the product's own MOQ (5) every customer pays retail.
    price, wholesale = resolve_unit_price(user=customer, product=product, quantity=2)
    assert price == Decimal("200.00") and wholesale is False


def test_quantity_alone_unlocks_wholesale_for_any_customer(product, customer, make_user):
    """OWNER RULE (final, 2026-12-07 22:20): quantity alone unlocks
    wholesale pricing — account status is irrelevant to eligibility.
    These tests replace the pre-22:20 gate tests, which encoded the
    superseded approved-account requirement."""
    from apps.accounts.models import Role

    # Regular retail customer AT/ABOVE MOQ -> wholesale.
    price, wholesale = resolve_unit_price(user=customer, product=product, quantity=10)
    assert price == Decimal("150.00") and wholesale is True
    # Guest (no user at all) at MOQ -> wholesale.
    price, wholesale = resolve_unit_price(user=None, product=product, quantity=5)
    assert price == Decimal("150.00") and wholesale is True
    # Unapproved wholesale-role account at MOQ -> wholesale (no gate).
    unapproved = make_user(role=Role.WHOLESALE_CUSTOMER, is_wholesale_approved=False)
    price, wholesale = resolve_unit_price(user=unapproved, product=product, quantity=10)
    assert price == Decimal("150.00") and wholesale is True
    # Approved wholesale customer below MOQ -> retail (threshold rules).
    approved = make_user(role=Role.WHOLESALE_CUSTOMER, is_wholesale_approved=True)
    price, wholesale = resolve_unit_price(user=approved, product=product, quantity=2)
    assert price == Decimal("200.00") and wholesale is False


def test_used_iphones_are_separate(api_client):
    UsedIPhone.objects.create(
        title="iPhone 12 — 128GB", model_name="iPhone 12", storage_gb=128,
        condition="GOOD", battery_health=87, price=Decimal("15000.00"),
    )
    resp = api_client.get("/api/v1/catalog/used-iphones/")
    assert resp.status_code == 200
    assert resp.data["results"][0]["battery_health"] == 87
    assert "cost_price" not in resp.data["results"][0]
    # And it never leaks into the general catalog.
    resp = api_client.get("/api/v1/catalog/products/?search=iPhone")
    assert resp.data["results"] == []
