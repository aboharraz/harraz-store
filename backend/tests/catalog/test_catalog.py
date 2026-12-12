from decimal import Decimal

import pytest

from apps.catalog.models import Category, Product, ProductStatus, UsedIPhone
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


def test_public_categories_hide_empty_and_staff_sees_all(
        api_client, product, category, customer, staff):
    """Public: only active categories with >=1 ACTIVE product.
    Staff: everything, including empty/inactive (admin visibility)."""
    Category.objects.create(name="Empty", slug="empty")
    draft_only = Category.objects.create(name="Draft Only", slug="draft-only")
    Product.objects.create(
        name="Hidden Draft", slug="hidden-draft", sku="DRAFT-2",
        category=draft_only, base_price=Decimal("10.00"),
        status=ProductStatus.DRAFT)
    inactive = Category.objects.create(
        name="Inactive", slug="inactive", is_active=False)
    Product.objects.create(
        name="In Inactive", slug="in-inactive", sku="INACT-1",
        category=inactive, base_price=Decimal("10.00"),
        status=ProductStatus.ACTIVE)

    resp = api_client.get("/api/v1/catalog/categories/")
    assert resp.status_code == 200
    slugs = [row["slug"] for row in resp.data["results"]]
    assert slugs == [category.slug]  # only Cases has an ACTIVE product
    assert api_client.get("/api/v1/catalog/categories/empty/").status_code == 404

    # Authenticated non-staff gets the same public view.
    api_client.force_authenticate(customer)
    resp = api_client.get("/api/v1/catalog/categories/")
    assert [r["slug"] for r in resp.data["results"]] == [category.slug]

    api_client.force_authenticate(staff)
    resp = api_client.get("/api/v1/catalog/categories/")
    staff_slugs = {row["slug"] for row in resp.data["results"]}
    assert staff_slugs == {category.slug, "empty", "draft-only", "inactive"}
    assert api_client.get("/api/v1/catalog/categories/empty/").status_code == 200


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


def test_wholesale_requires_wholesale_account_and_moq(product, customer, make_user):
    """OWNER RULE (2026-12-12, superseding 2026-12-07 quantity-alone):
    wholesale pricing needs a wholesale account AND quantity >= MOQ."""
    from apps.accounts.models import Role

    # Regular retail customer AT/ABOVE MOQ -> retail.
    price, wholesale = resolve_unit_price(user=customer, product=product, quantity=10)
    assert price == Decimal("200.00") and wholesale is False
    # Guest at MOQ -> retail.
    price, wholesale = resolve_unit_price(user=None, product=product, quantity=5)
    assert price == Decimal("200.00") and wholesale is False
    # Unapproved wholesale-role account at MOQ -> retail.
    unapproved = make_user(role=Role.WHOLESALE_CUSTOMER, is_wholesale_approved=False)
    price, wholesale = resolve_unit_price(user=unapproved, product=product, quantity=10)
    assert price == Decimal("200.00") and wholesale is False
    # Approved wholesale customer at/above MOQ -> wholesale.
    approved = make_user(role=Role.WHOLESALE_CUSTOMER, is_wholesale_approved=True)
    price, wholesale = resolve_unit_price(user=approved, product=product, quantity=10)
    assert price == Decimal("150.00") and wholesale is True
    # Approved wholesale customer below MOQ -> retail.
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
