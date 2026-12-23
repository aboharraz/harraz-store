"""Quality cost rule (Ahmed, 2026-12-23): screens cost >= 30 EGP
and any product cost >= 350 EGP are High; raise-only, previous
High below the threshold stays High."""
from decimal import Decimal

import pytest

from apps.catalog.models import Category, Product, ProductStatus, QualityClass

pytestmark = pytest.mark.django_db


def _make(category, sku, cost, quality=QualityClass.MID):
    return Product.objects.create(
        name=f"Item {sku}", slug=f"item-{sku.lower()}", sku=sku,
        category=category, base_price=Decimal("1000.00"),
        cost_price=Decimal(cost), status=ProductStatus.ACTIVE,
        quality_class=quality)


@pytest.fixture
def screens(db):
    return Category.objects.create(
        name="Screen Protectors", slug="screen-protectors")


def test_screen_boundary(screens):
    assert _make(screens, "S-1", "29.99").quality_class == QualityClass.MID
    assert _make(screens, "S-2", "30").quality_class == QualityClass.HIGH
    assert _make(screens, "S-3", "30.00").quality_class == QualityClass.HIGH


def test_product_boundary(category):
    assert _make(category, "P-1", "349.99").quality_class == QualityClass.MID
    assert _make(category, "P-2", "350").quality_class == QualityClass.HIGH


def test_previous_high_below_threshold_stays(category, screens):
    assert _make(category, "P-3", "10", QualityClass.HIGH).quality_class == QualityClass.HIGH
    assert _make(screens, "S-4", "5", QualityClass.HIGH).quality_class == QualityClass.HIGH


def test_cost_edit_raises_and_no_cost_keeps(category):
    p = _make(category, "P-4", "100")
    assert p.quality_class == QualityClass.MID
    p.cost_price = Decimal("400")
    p.save(update_fields=["cost_price"])
    p.refresh_from_db()
    assert p.quality_class == QualityClass.HIGH
    q = Product.objects.create(
        name="No cost", slug="no-cost", sku="P-5", category=category,
        base_price=Decimal("100.00"), status=ProductStatus.ACTIVE)
    assert q.quality_class == QualityClass.MID
