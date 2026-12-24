"""Price-segment classification system (owner brief, 2026-12-24).

Ranges per category slug from cost_price only: inside [min, max]
MID, above max HIGH, below min BELOW_RANGE, None/0/negative cost
or unconfigured category UNCLASSIFIED. Screens: >=30 HIGH, below
MID, never BELOW_RANGE. quality_class is read-only (client values
safely ignored), supplier_name/cost_price never leak publicly, and
the price-range endpoints are OWNER-only.
"""
from decimal import Decimal

import pytest

from apps.catalog import classification
from apps.catalog.models import (
    Category, CategoryPriceRange, ClassificationChange, Product,
    ProductStatus, QualityClass,
)

pytestmark = pytest.mark.django_db

CENT = Decimal("0.01")


def _category(slug):
    return Category.objects.create(name=slug.title(), slug=slug)


def _product(category, sku, cost=None, **kw):
    return Product.objects.create(
        name=f"Item {sku}", slug=f"item-{sku.lower()}", sku=sku,
        category=category, base_price=kw.pop("base_price", Decimal("1000")),
        cost_price=Decimal(cost) if cost is not None else None,
        status=ProductStatus.ACTIVE, **kw)


# ---------------------------------------------------------------------------
# Boundaries for every configured category
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "slug,mid_min,mid_max,high_inclusive",
    [(slug, *values) for slug, values in
     classification.DEFAULT_RANGES.items()])
def test_every_configured_category_boundaries(
        slug, mid_min, mid_max, high_inclusive):
    category = _category(slug)
    if high_inclusive:
        # Screen-protector shape: below max MID (no BELOW_RANGE),
        # at/above max HIGH.
        cases = [
            (mid_max - CENT, QualityClass.MID),
            (Decimal("0.01"), QualityClass.MID),
            (mid_max, QualityClass.HIGH),
            (mid_max + CENT, QualityClass.HIGH),
        ]
    else:
        cases = [
            (mid_min - CENT, QualityClass.BELOW_RANGE),
            (mid_min, QualityClass.MID),
            (mid_max, QualityClass.MID),
            (mid_max + CENT, QualityClass.HIGH),
        ]
    for i, (cost, expected) in enumerate(cases):
        product = _product(category, f"{slug}-{i}", str(cost))
        assert product.quality_class == expected, (slug, cost)
        # The pure function agrees with the DB-driven save path.
        assert classification.classify_cost(
            cost, mid_min, mid_max, high_inclusive) == expected


def test_migration_seeded_default_ranges():
    rows = {r.category_slug: r for r in CategoryPriceRange.objects.all()}
    for slug, (mid_min, mid_max, high_inclusive) in (
            classification.DEFAULT_RANGES.items()):
        assert slug in rows, slug
        assert rows[slug].mid_min == mid_min
        assert rows[slug].mid_max == mid_max
        assert rows[slug].high_inclusive == high_inclusive
    assert rows["screen-protectors"].mid_min == Decimal("0")
    assert rows["screen-protectors"].mid_max == Decimal("30")
    assert rows["screen-protectors"].high_inclusive is True


def test_missing_zero_negative_cost_and_unconfigured_category(
        api_client, staff):
    chargers = _category("chargers")
    assert _product(chargers, "N-1", None).quality_class == "UNCLASSIFIED"
    assert _product(chargers, "N-2", "0").quality_class == "UNCLASSIFIED"
    # Negative cost reaching the ORM directly classifies as
    # UNCLASSIFIED (documented); the API rejects it with 400.
    negative = _product(chargers, "N-3", "-5")
    assert negative.quality_class == "UNCLASSIFIED"
    api_client.force_authenticate(staff)
    resp = api_client.patch(
        f"/api/v1/catalog/products/{negative.pk}/",
        {"cost_price": "-1"}, format="json")
    assert resp.status_code == 400

    unconfigured = _category("some-new-category")
    assert _product(unconfigured, "N-4", "500").quality_class == (
        "UNCLASSIFIED")


def test_cost_and_category_change_reclassify_and_log():
    chargers = _category("chargers")          # 35-100
    cases = _category("mobile-cases")         # 15-45
    product = _product(chargers, "C-1", "50")
    assert product.quality_class == "MID"

    product.cost_price = Decimal("150")
    product.save()
    assert product.quality_class == "HIGH"

    # Same cost, different category range -> different segment.
    product.category = cases
    product.save()
    assert product.quality_class == "HIGH"    # 150 > 45
    product.cost_price = Decimal("20")
    product.save()
    assert product.quality_class == "MID"     # 15 <= 20 <= 45
    product.category = chargers
    product.save()
    assert product.quality_class == "BELOW_RANGE"  # 20 < 35

    changes = list(product.classification_changes.order_by("id"))
    assert [(c.old_value, c.new_value, c.category_slug)
            for c in changes] == [
        ("MID", "HIGH", "chargers"),
        ("HIGH", "MID", "mobile-cases"),
        ("MID", "BELOW_RANGE", "chargers"),
    ]
    # A save that does not move the segment logs nothing.
    product.name = "Renamed"
    product.save()
    assert product.classification_changes.count() == 3


# ---------------------------------------------------------------------------
# Price-range endpoints (OWNER only)
# ---------------------------------------------------------------------------

def test_price_ranges_list_owner_only(
        api_client, owner, administrator, staff, customer, category):
    chargers = _category("chargers")
    _product(chargers, "L-1", "50")
    _product(chargers, "L-2", "500")
    url = "/api/v1/catalog/price-ranges/"

    assert api_client.get(url).status_code in (401, 403)
    for user in (customer, staff, administrator):
        api_client.force_authenticate(user)
        assert api_client.get(url).status_code == 403

    api_client.force_authenticate(owner)
    resp = api_client.get(url)
    assert resp.status_code == 200
    rows = {row["category_slug"]: row for row in resp.data["results"]}
    # DB category with a configured range + product counts.
    assert rows["chargers"]["mid_min"] == "35.00"
    assert rows["chargers"]["mid_max"] == "100.00"
    assert rows["chargers"]["high_inclusive"] is False
    assert rows["chargers"]["is_default"] is True
    assert rows["chargers"]["counts"]["MID"] == 1
    assert rows["chargers"]["counts"]["HIGH"] == 1
    assert rows["chargers"]["updated_at"] is not None
    # Brief slug whose category does not exist yet is still listed.
    assert rows["feature-phones"]["category_exists"] is False
    assert rows["feature-phones"]["mid_min"] == "200.00"
    assert rows["feature-phones"]["mid_max"] == "450.00"
    # DB category with no configured range: limits are null.
    assert rows["cases"]["category_exists"] is True
    assert rows["cases"]["configured"] is False
    assert rows["cases"]["mid_min"] is None
    assert rows["cases"]["mid_max"] is None
    assert rows["cases"]["default"] is None
    # Screens keep their special shape.
    assert rows["screen-protectors"]["high_inclusive"] is True


def test_price_range_update_reclassifies_and_validates(
        api_client, owner, staff):
    chargers = _category("chargers")
    product = _product(chargers, "U-1", "150")
    assert product.quality_class == "HIGH"
    url = "/api/v1/catalog/price-ranges/chargers/"

    api_client.force_authenticate(staff)
    assert api_client.put(
        url, {"mid_min": "35", "mid_max": "200"},
        format="json").status_code == 403

    api_client.force_authenticate(owner)
    resp = api_client.put(
        url, {"mid_min": "35", "mid_max": "200"}, format="json")
    assert resp.status_code == 200
    assert resp.data["mid_max"] == "200.00"
    assert resp.data["is_default"] is False
    assert resp.data["reclassification"] == {
        "total": 1, "changed": 1,
        "counts": {"HIGH": 0, "MID": 1, "BELOW_RANGE": 0,
                   "UNCLASSIFIED": 0}}
    product.refresh_from_db()
    assert product.quality_class == "MID"
    change = ClassificationChange.objects.get(product=product)
    assert (change.old_value, change.new_value) == ("HIGH", "MID")
    assert CategoryPriceRange.objects.get(
        category_slug="chargers").updated_by == owner

    # PATCH merges with the stored row.
    resp = api_client.patch(url, {"mid_min": "160"}, format="json")
    assert resp.status_code == 200
    assert resp.data["mid_min"] == "160.00"
    assert resp.data["mid_max"] == "200.00"
    product.refresh_from_db()
    assert product.quality_class == "BELOW_RANGE"

    # Validation: max <= min, negative, unknown field, missing PUT
    # field, non-boolean high_inclusive.
    for payload in (
            {"mid_min": "200", "mid_max": "200"},
            {"mid_min": "-1", "mid_max": "200"},
            {"mid_min": "1", "mid_max": "2", "surprise": True},
            {"mid_min": "1"},
            {"mid_min": "1", "mid_max": "2", "high_inclusive": "yes"}):
        assert api_client.put(
            url, payload, format="json").status_code == 400, payload


def test_price_range_for_new_slug_then_products_use_it(api_client, owner):
    api_client.force_authenticate(owner)
    resp = api_client.put(
        "/api/v1/catalog/price-ranges/gaming/",
        {"mid_min": "100", "mid_max": "300"}, format="json")
    assert resp.status_code == 201
    gaming = _category("gaming")
    assert _product(gaming, "G-1", "50").quality_class == "BELOW_RANGE"
    assert _product(gaming, "G-2", "200").quality_class == "MID"
    assert _product(gaming, "G-3", "400").quality_class == "HIGH"


def test_price_ranges_reset_restores_defaults_and_reclassifies(
        api_client, owner, staff):
    chargers = _category("chargers")
    product = _product(chargers, "R-1", "150")
    CategoryPriceRange.objects.filter(category_slug="chargers").update(
        mid_max=Decimal("200"))
    classification.reclassify_products(category_slug="chargers")
    product.refresh_from_db()
    assert product.quality_class == "MID"

    url = "/api/v1/catalog/price-ranges/reset/"
    api_client.force_authenticate(staff)
    assert api_client.post(url).status_code == 403

    api_client.force_authenticate(owner)
    resp = api_client.post(url)
    assert resp.status_code == 200
    assert resp.data["reclassification"]["changed"] >= 1
    row = CategoryPriceRange.objects.get(category_slug="chargers")
    assert (row.mid_min, row.mid_max) == (Decimal("35"), Decimal("100"))
    product.refresh_from_db()
    assert product.quality_class == "HIGH"
    rows = {r["category_slug"]: r for r in resp.data["results"]}
    assert rows["chargers"]["is_default"] is True


# ---------------------------------------------------------------------------
# Analytics (staff+)
# ---------------------------------------------------------------------------

def test_classification_analytics(api_client, staff, customer):
    chargers = _category("chargers")
    cases = _category("mobile-cases")
    _product(chargers, "A-1", "50")     # MID
    _product(chargers, "A-2", "150")    # HIGH
    _product(cases, "A-3", "10")        # BELOW_RANGE
    _product(cases, "A-4", None)        # UNCLASSIFIED
    moved = _product(chargers, "A-5", "50")
    moved.cost_price = Decimal("500")
    moved.save()                        # MID -> HIGH, logged

    url = "/api/v1/catalog/classification-analytics/"
    assert api_client.get(url).status_code in (401, 403)
    api_client.force_authenticate(customer)
    assert api_client.get(url).status_code == 403

    api_client.force_authenticate(staff)
    resp = api_client.get(url)
    assert resp.status_code == 200
    assert resp.data["total_products"] == 5
    assert resp.data["counts"] == {
        "HIGH": 2, "MID": 1, "BELOW_RANGE": 1, "UNCLASSIFIED": 1}
    # Average cost per segment (HIGH: (150+500)/2).
    assert resp.data["avg_cost_price"]["HIGH"] == "325.00"
    assert resp.data["avg_cost_price"]["MID"] == "50.00"
    assert resp.data["avg_cost_price"]["UNCLASSIFIED"] is None
    by_slug = {row["category_slug"]: row
               for row in resp.data["by_category"]}
    assert by_slug["chargers"]["total"] == 3
    assert by_slug["chargers"]["counts"]["HIGH"] == 2
    assert by_slug["mobile-cases"]["counts"]["BELOW_RANGE"] == 1
    recent = resp.data["recent_changes"]
    assert recent and recent[0]["sku"] == "A-5"
    assert recent[0]["old_value"] == "MID"
    assert recent[0]["new_value"] == "HIGH"
    assert recent[0]["cost_price"] == "500.00"


# ---------------------------------------------------------------------------
# No leaks + admin profit fields
# ---------------------------------------------------------------------------

def test_public_api_never_leaks_cost_or_supplier_name(
        api_client, staff, make_user):
    chargers = _category("chargers")
    product = _product(
        chargers, "S-1", "50", supplier_name="Secret Supplier",
        supplier_code="FX", wholesale_price=Decimal("600"))
    url = f"/api/v1/catalog/products/{product.pk}/"

    for user in (None, staff, make_user(is_wholesale_approved=True)):
        if user is None:
            api_client.force_authenticate(user=None)
        else:
            api_client.force_authenticate(user)
        resp = api_client.get(url)
        assert resp.status_code == 200
        assert "cost_price" not in resp.data
        assert "supplier_name" not in resp.data
        assert resp.data["quality_class"] == "MID"
        assert resp.data["price_segment"] == "MID"
        assert resp.data["supplier_code"] == "FX"

    api_client.force_authenticate(user=None)
    listing = api_client.get("/api/v1/catalog/products/?segment=MID")
    assert listing.status_code == 200
    for row in listing.data["results"]:
        assert "cost_price" not in row
        assert "supplier_name" not in row


def test_admin_products_supplier_name_profit_and_margin(
        api_client, staff):
    chargers = _category("chargers")
    _product(chargers, "P-1", "40", base_price=Decimal("100"),
             supplier_name="Fox Trading")
    _product(chargers, "P-2", None, base_price=Decimal("100"))
    api_client.force_authenticate(staff)
    resp = api_client.get("/api/v1/admin/products/?ordering=sku")
    assert resp.status_code == 200
    rows = {row["sku"]: row for row in resp.data["results"]}
    assert rows["P-1"]["supplier_name"] == "Fox Trading"
    assert rows["P-1"]["profit_per_unit"] == "60.00"
    assert rows["P-1"]["profit_margin_pct"] == 60.0
    assert rows["P-1"]["price_segment"] == "MID"
    assert "stock_quantity" in rows["P-1"]  # retained
    # Unknown cost -> profit is null, never invented.
    assert rows["P-2"]["profit_per_unit"] is None
    assert rows["P-2"]["profit_margin_pct"] is None
    assert rows["P-2"]["price_segment"] == "UNCLASSIFIED"
