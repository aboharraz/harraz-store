"""Quality classification + verified price corrections (2026-12-13).

Honesty contract: two tiers only HIGH/MID (Ahmed 2026-12-13), default MID,
public API exposes quality_class (never cost/wholesale to anon), the
?quality= filter validates its input, and staff can reclassify via
PATCH while customers cannot.
"""
from decimal import Decimal

import pytest
from django.apps import apps as django_apps

from apps.catalog.models import Brand, Product, ProductStatus, QualityClass

pytestmark = pytest.mark.django_db


def _product(category, sku, brand=None, **kw):
    return Product.objects.create(
        name=f"Item {sku}", slug=f"item-{sku.lower()}", sku=sku,
        category=category, brand=brand,
        base_price=kw.pop("base_price", Decimal("100.00")),
        status=ProductStatus.ACTIVE, **kw)


def test_default_is_mid_and_public_api_exposes_it(
        api_client, product):
    assert product.quality_class == QualityClass.MID
    resp = api_client.get(f"/api/v1/catalog/products/{product.pk}/")
    assert resp.status_code == 200
    assert resp.data["quality_class"] == "MID"
    # Credibility never leaks internals: anon sees neither price field.
    assert "cost_price" not in resp.data
    assert "wholesale_price" not in resp.data


def test_quality_filter_and_invalid_value(api_client, category):
    ugou = Brand.objects.create(name="UGOU", slug="ugou")
    anker = Brand.objects.create(name="ANKER", slug="anker")
    _product(category, "Q-1", ugou, quality_class=QualityClass.MID)
    _product(category, "Q-2", anker, quality_class=QualityClass.HIGH)
    _product(category, "Q-3", None)   # no brand -> MID

    resp = api_client.get("/api/v1/catalog/products/?quality=MID")
    assert {r["sku"] for r in resp.data["results"]} == {"Q-1", "Q-3"}
    resp = api_client.get("/api/v1/catalog/products/?quality=high")
    assert {r["sku"] for r in resp.data["results"]} == {"Q-2"}
    resp = api_client.get("/api/v1/catalog/products/?quality=ECONOMICAL")
    assert resp.status_code == 400  # legacy labels are gone
    resp = api_client.get("/api/v1/catalog/products/?quality=FAKE")
    assert resp.status_code == 400


def test_staff_can_reclassify_customer_cannot(
        api_client, product, staff, customer):
    url = f"/api/v1/catalog/products/{product.pk}/"
    api_client.force_authenticate(customer)
    resp = api_client.patch(
        url, {"quality_class": "HIGH"}, format="json")
    assert resp.status_code == 403
    product.refresh_from_db()
    assert product.quality_class == QualityClass.MID

    api_client.force_authenticate(staff)
    resp = api_client.patch(
        url, {"quality_class": "HIGH"}, format="json")
    assert resp.status_code == 200
    product.refresh_from_db()
    assert product.quality_class == QualityClass.HIGH

    resp = api_client.patch(
        url, {"quality_class": "TOTALLY-ORIGINAL"}, format="json")
    assert resp.status_code == 400


def test_admin_products_row_and_filter(api_client, category, staff):
    ugou = Brand.objects.create(name="UGOU", slug="ugou")
    _product(category, "Q-9", ugou, quality_class=QualityClass.MID)
    api_client.force_authenticate(staff)
    resp = api_client.get("/api/v1/admin/products/?quality=MID")
    assert resp.status_code == 200
    assert [r["sku"] for r in resp.data["results"]] == ["Q-9"]
    assert resp.data["results"][0]["quality_class"] == "MID"
    resp = api_client.get("/api/v1/admin/products/?quality=NOPE")
    assert resp.status_code == 400


def test_seed_migration_brand_list_and_price_corrections(category):
    """Run the 0003 data function against seeded rows: exact-brand
    ECONOMICAL only, suspicious/global brands stay UNVERIFIED, and
    only HZ-0041/HZ-0042 prices move (never below cost)."""
    import importlib

    migration = importlib.import_module(
        "apps.catalog.migrations.0003_product_quality_class")
    brands = {}
    for name in ("UGOU", "GUOI / Hi-CLASS", "جوكر", "ANKER", "ANKAR",
                 "JOYROOM / Hi-CLASS", "Apple"):
        brands[name] = Brand.objects.create(
            name=name, slug=name.lower().replace(" ", "-").replace("/", ""))
    for i, name in enumerate(brands):
        _product(category, f"S-{i}", brands[name])
    _product(category, "S-NOBRAND", None)
    _product(category, "HZ-0042", brands["ANKER"],
             base_price=Decimal("720.00"),
             compare_at_price=Decimal("1000.00"),
             wholesale_price=Decimal("482.00"),
             cost_price=Decimal("480.00"))
    _product(category, "HZ-0041", brands["ANKER"],
             base_price=Decimal("1027.50"),
             compare_at_price=Decimal("1334.42"),
             wholesale_price=Decimal("687.00"),
             cost_price=Decimal("685.00"))
    other = _product(category, "S-OTHER", brands["ANKER"],
                     base_price=Decimal("500.00"),
                     compare_at_price=Decimal("700.00"))

    migration.seed_quality_and_prices(django_apps, None)

    by_brand = {}
    for p in Product.objects.select_related("brand"):
        by_brand.setdefault(
            p.brand.name if p.brand else None, set()).add(p.quality_class)
    assert by_brand["UGOU"] == {"ECONOMICAL"}
    assert by_brand["GUOI / Hi-CLASS"] == {"ECONOMICAL"}
    assert by_brand["جوكر"] == {"ECONOMICAL"}
    for name in ("ANKAR", "JOYROOM / Hi-CLASS", "Apple", None):
        assert by_brand[name] == {"MID"}, name
    # ANKER rows with cost >= 350 are HIGH by Ahmed's 2026-12-23
    # cost rule; the no-cost ANKER rows stay MID.
    assert by_brand["ANKER"] == {"HIGH", "MID"}
    assert not Product.objects.filter(
        quality_class__in=["ORIGINAL", "OEM", "HIGH_COPY"]).exists()

    hz42 = Product.objects.get(sku="HZ-0042")
    assert hz42.base_price == Decimal("629.00")
    assert hz42.compare_at_price == Decimal("720.00")
    assert hz42.wholesale_price == Decimal("482.00")  # untouched
    assert hz42.base_price > hz42.cost_price
    hz41 = Product.objects.get(sku="HZ-0041")
    assert hz41.base_price == Decimal("879.00")
    assert hz41.compare_at_price == Decimal("1027.50")
    assert hz41.wholesale_price == Decimal("687.00")  # untouched
    assert hz41.base_price > hz41.cost_price
    other.refresh_from_db()
    assert other.base_price == Decimal("500.00")  # no other price moves


def test_two_tier_migration_high_brands_only(category):
    """0004: HIGH only for established manufacturer brands; lookalike/
    unverified/no-brand/economical all MID."""
    import importlib
    migration = importlib.import_module(
        "apps.catalog.migrations.0004_quality_two_tier")
    names = ["ANKER", "JOYROOM", "ANKAR", "Apple", "UGOU",
             "JOYROOM / Hi-CLASS"]
    for i, name in enumerate(names):
        brand = Brand.objects.create(
            name=name, slug=f"b{i}-" + name.lower().replace(" ", "-").replace("/", ""))
        _product(category, f"T-{i}", brand)
    _product(category, "T-NOBRAND", None)
    migration.to_two_tier(django_apps, None)
    got = {p.sku: p.quality_class for p in Product.objects.all()}
    assert got["T-0"] == "HIGH" and got["T-1"] == "HIGH"
    for sku in ("T-2", "T-3", "T-4", "T-5", "T-NOBRAND"):
        assert got[sku] == "MID", sku
    assert set(QualityClass.values) == {"HIGH", "MID"}
