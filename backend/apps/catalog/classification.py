"""Central price-segment classification for HARRAZ STORE.

Single source of truth for the classification rules (owner brief,
2026-12-24). A product's segment is derived ONLY from its
``cost_price`` (the supplier purchase cost) and the configured
per-category cost range:

- cost inside ``[mid_min, mid_max]``  -> ``MID``
- cost above ``mid_max``              -> ``HIGH``
- cost below ``mid_min``              -> ``BELOW_RANGE``
- cost is None / 0 / negative, or the category has no configured
  range                               -> ``UNCLASSIFIED``
  (never a silent guess)

Screen protectors keep their special rule: cost >= 30 EGP is HIGH,
anything below is MID, and there is no BELOW_RANGE for them. That is
expressed as ``mid_min=0, mid_max=30, high_inclusive=True`` —
``high_inclusive`` means reaching ``mid_max`` already counts as
HIGH (for normal categories ``mid_max`` itself is still MID).

The segment is a *price segment*, not a quality guarantee. The DB
field keeps its historical name ``quality_class`` for compatibility;
its values are HIGH / MID / BELOW_RANGE / UNCLASSIFIED. The old
"any product costing >= 350 EGP is HIGH" rule is abolished (the
screen-protector rule above is the only survivor).

Configured ranges live in the ``CategoryPriceRange`` model so the
owner can edit them; ``DEFAULT_RANGES`` below is what migration
0008 seeds and what the reset endpoint restores. Classification
reads the DB row: a category slug with no row is unconfigured and
its products are UNCLASSIFIED.

This module must not import ``.models`` at module level (models
imports the pure helpers here); the bulk-reclassification helpers
resolve models lazily through the app registry.
"""
from decimal import Decimal

HIGH = "HIGH"
MID = "MID"
BELOW_RANGE = "BELOW_RANGE"
UNCLASSIFIED = "UNCLASSIFIED"

SEGMENTS = (HIGH, MID, BELOW_RANGE, UNCLASSIFIED)

SCREEN_CATEGORY_SLUG = "screen-protectors"

# slug -> (mid_min, mid_max, high_inclusive). Costs in EGP.
DEFAULT_RANGES = {
    "mobile-cases": (Decimal("15"), Decimal("45"), False),
    "chargers": (Decimal("35"), Decimal("100"), False),
    "car-chargers": (Decimal("35"), Decimal("100"), False),
    "charging-cables": (Decimal("15"), Decimal("50"), False),
    "audio-cables": (Decimal("15"), Decimal("50"), False),
    "wired-earphones": (Decimal("20"), Decimal("75"), False),
    "earbuds": (Decimal("80"), Decimal("250"), False),
    "airpods-tws": (Decimal("80"), Decimal("250"), False),
    "neckband-earphones": (Decimal("60"), Decimal("200"), False),
    "smart-watches": (Decimal("150"), Decimal("450"), False),
    "flash-drives": (Decimal("50"), Decimal("150"), False),
    "memory-cards": (Decimal("60"), Decimal("180"), False),
    "power-banks": (Decimal("180"), Decimal("450"), False),
    "feature-phones": (Decimal("200"), Decimal("450"), False),
    # Screens: cost >= 30 HIGH, below MID, never BELOW_RANGE.
    SCREEN_CATEGORY_SLUG: (Decimal("0"), Decimal("30"), True),
}


def classify_cost(cost_price, mid_min, mid_max, high_inclusive=False):
    """Classify one cost against one range. Pure function.

    ``mid_min``/``mid_max`` of None mean "no configured range".
    """
    if cost_price is None or mid_min is None or mid_max is None:
        return UNCLASSIFIED
    cost = Decimal(str(cost_price))
    if cost <= 0:
        return UNCLASSIFIED
    if high_inclusive:
        # Screen-protector shape: reaching mid_max is HIGH, below it
        # is MID; there is no BELOW_RANGE.
        return HIGH if cost >= mid_max else MID
    if cost < mid_min:
        return BELOW_RANGE
    if cost > mid_max:
        return HIGH
    return MID


def _models():
    from django.apps import apps

    return (
        apps.get_model("catalog", "Product"),
        apps.get_model("catalog", "CategoryPriceRange"),
        apps.get_model("catalog", "ClassificationChange"),
    )


def range_for_slug(category_slug):
    """The configured CategoryPriceRange row for a slug, or None."""
    if not category_slug:
        return None
    _, CategoryPriceRange, _ = _models()
    return CategoryPriceRange.objects.filter(
        category_slug=category_slug).first()


def classify(category_slug, cost_price, price_range=None):
    """Classify (category slug, cost) using the configured range.

    Pass ``price_range`` to avoid a query when the caller already
    loaded the rows (bulk paths); otherwise the row is looked up.
    A slug with no configured row is UNCLASSIFIED.
    """
    if price_range is None:
        price_range = range_for_slug(category_slug)
    if price_range is None:
        return UNCLASSIFIED
    return classify_cost(
        cost_price, price_range.mid_min, price_range.mid_max,
        price_range.high_inclusive)


def reclassify_products(queryset=None, category_slug=None):
    """Recompute the segment for many products and log every change.

    Returns ``{"total": n, "changed": n, "counts": {segment: n}}``
    where counts describe the resulting distribution of the
    reclassified set. Uses bulk updates (Product.save is bypassed on
    purpose — the segment is computed here, centrally) and writes a
    ClassificationChange row for each product whose segment moved.
    """
    from django.db import transaction

    Product, CategoryPriceRange, ClassificationChange = _models()
    if queryset is None:
        queryset = Product.objects.all()
    if category_slug is not None:
        queryset = queryset.filter(category__slug=category_slug)
    ranges = {row.category_slug: row
              for row in CategoryPriceRange.objects.all()}

    counts = {segment: 0 for segment in SEGMENTS}
    to_update = []
    changes = []
    products = list(
        queryset.select_related("category").order_by("pk"))
    for product in products:
        slug = product.category.slug if product.category_id else ""
        price_range = ranges.get(slug)
        if price_range is None:
            new_value = UNCLASSIFIED
        else:
            new_value = classify_cost(
                product.cost_price, price_range.mid_min,
                price_range.mid_max, price_range.high_inclusive)
        counts[new_value] += 1
        if new_value != product.quality_class:
            changes.append(ClassificationChange(
                product=product,
                old_value=product.quality_class,
                new_value=new_value,
                cost_price=product.cost_price,
                category_slug=slug,
            ))
            product.quality_class = new_value
            to_update.append(product)
    with transaction.atomic():
        if to_update:
            Product.objects.bulk_update(to_update, ["quality_class"])
        if changes:
            ClassificationChange.objects.bulk_create(changes)
    return {
        "total": len(products),
        "changed": len(changes),
        "counts": counts,
    }


def reset_ranges(updated_by=None):
    """Restore DEFAULT_RANGES (upsert) and reclassify everything.

    Rows for slugs outside DEFAULT_RANGES are left in place (the
    owner may have configured an extra category deliberately);
    only the brief's slugs are reset to their defaults.
    """
    from django.db import transaction

    _, CategoryPriceRange, _ = _models()
    with transaction.atomic():
        for slug, (mid_min, mid_max, high_inclusive) in (
                DEFAULT_RANGES.items()):
            CategoryPriceRange.objects.update_or_create(
                category_slug=slug,
                defaults={
                    "mid_min": mid_min,
                    "mid_max": mid_max,
                    "high_inclusive": high_inclusive,
                    "updated_by": updated_by,
                })
        return reclassify_products()
