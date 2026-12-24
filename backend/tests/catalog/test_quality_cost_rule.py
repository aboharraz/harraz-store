"""Price-segment cost rules (owner brief, 2026-12-24), replacing
the 2026-12-23 quality cost rule.

Screens keep their rule (cost >= 30 HIGH, below MID). The old
"any product costing >= 350 EGP is HIGH, raise-only" rule is
ABOLISHED: classification now comes only from cost_price against
the category's configured range, in both directions, and a manual
quality_class never sticks.
"""
from decimal import Decimal

import pytest

from apps.catalog.models import (
    Category, ClassificationChange, Product, ProductStatus, QualityClass,
)

pytestmark = pytest.mark.django_db


def _make(category, sku, cost, quality=QualityClass.MID):
    return Product.objects.create(
        name=f"Item {sku}", slug=f"item-{sku.lower()}", sku=sku,
        category=category, base_price=Decimal("1000.00"),
        cost_price=Decimal(cost) if cost is not None else None,
        status=ProductStatus.ACTIVE,
        quality_class=quality)


@pytest.fixture
def screens(db):
    return Category.objects.create(
        name="Screen Protectors", slug="screen-protectors")


@pytest.fixture
def chargers(db):
    return Category.objects.create(name="Chargers", slug="chargers")


def test_screen_boundary(screens):
    assert _make(screens, "S-1", "29.99").quality_class == QualityClass.MID
    assert _make(screens, "S-2", "30").quality_class == QualityClass.HIGH
    assert _make(screens, "S-3", "30.00").quality_class == QualityClass.HIGH
    # Screens have no BELOW_RANGE, however cheap.
    assert _make(screens, "S-4", "0.01").quality_class == QualityClass.MID


def test_350_rule_abolished(category, chargers):
    # Unconfigured category ("cases"): even a huge cost is
    # UNCLASSIFIED, not HIGH — the >=350 rule no longer exists.
    assert _make(category, "P-1", "350").quality_class == (
        QualityClass.UNCLASSIFIED)
    assert _make(category, "P-2", "10000").quality_class == (
        QualityClass.UNCLASSIFIED)
    # Configured category (chargers 35-100): 350 is HIGH only
    # because it is above the category max, and 99 stays MID.
    assert _make(chargers, "P-3", "350").quality_class == QualityClass.HIGH
    assert _make(chargers, "P-4", "99").quality_class == QualityClass.MID


def test_previous_high_no_longer_sticks(category, screens, chargers):
    # No raise-only/manual preservation any more: the segment is
    # always recomputed from cost + category range.
    assert _make(category, "P-5", "10", QualityClass.HIGH).quality_class == (
        QualityClass.UNCLASSIFIED)
    assert _make(screens, "S-5", "5", QualityClass.HIGH).quality_class == (
        QualityClass.MID)
    assert _make(chargers, "P-6", "10", QualityClass.HIGH).quality_class == (
        QualityClass.BELOW_RANGE)


def test_cost_edit_reclassifies_both_ways_and_logs(chargers):
    p = _make(chargers, "P-7", "50")
    assert p.quality_class == QualityClass.MID
    p.cost_price = Decimal("400")
    p.save(update_fields=["cost_price"])
    p.refresh_from_db()
    assert p.quality_class == QualityClass.HIGH
    p.cost_price = Decimal("10")
    p.save(update_fields=["cost_price"])
    p.refresh_from_db()
    assert p.quality_class == QualityClass.BELOW_RANGE
    changes = list(ClassificationChange.objects.filter(product=p)
                   .order_by("id"))
    assert [(c.old_value, c.new_value) for c in changes] == [
        ("MID", "HIGH"), ("HIGH", "BELOW_RANGE")]
    assert changes[0].cost_price == Decimal("400")
    assert changes[0].category_slug == "chargers"


def test_no_cost_is_unclassified(category, chargers):
    q = Product.objects.create(
        name="No cost", slug="no-cost", sku="P-8", category=chargers,
        base_price=Decimal("100.00"), status=ProductStatus.ACTIVE)
    assert q.quality_class == QualityClass.UNCLASSIFIED
