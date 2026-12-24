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
owner can edit them; ``DEFAULT_RANGES`` below is what migrations
0008/0009 seed and what the reset endpoint restores. Classification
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
    # Completion ranges (owner brief, 2026-12-24 22:20) for the 21
    # categories that were still UNCLASSIFIED live (150 products).
    # Slugs are the exact live category slugs. Note
    # "audio-adapters-cables" (محولات ووصلة صوت) is a DIFFERENT
    # category from "audio-cables" (كابلات صوت, 15-50 above) — the
    # earlier seeding only covered audio-cables, which is why the
    # adapters category stayed unclassified. Both keep their own
    # independent range; neither is merged into the other.
    "speakers": (Decimal("70"), Decimal("250"), False),
    "holders-tripods": (Decimal("50"), Decimal("180"), False),
    "headphones": (Decimal("100"), Decimal("300"), False),
    "photography-lighting": (Decimal("40"), Decimal("150"), False),
    "watch-straps": (Decimal("15"), Decimal("50"), False),
    "otg-adapters": (Decimal("10"), Decimal("35"), False),
    "card-readers": (Decimal("15"), Decimal("50"), False),
    "batteries": (Decimal("10"), Decimal("35"), False),
    "phone-cooling": (Decimal("80"), Decimal("250"), False),
    "audio-adapters-cables": (Decimal("15"), Decimal("60"), False),
    "straps-phone-accessories": (Decimal("15"), Decimal("60"), False),
    "selfie-sticks": (Decimal("50"), Decimal("180"), False),
    "watch-accessories": (Decimal("20"), Decimal("80"), False),
    "selfie-lights": (Decimal("25"), Decimal("90"), False),
    "portable-fans": (Decimal("50"), Decimal("150"), False),
    "led-lights": (Decimal("25"), Decimal("100"), False),
    "phone-accessories": (Decimal("15"), Decimal("60"), False),
    "adapters-accessories": (Decimal("15"), Decimal("60"), False),
    "gaming-accessories": (Decimal("50"), Decimal("200"), False),
    "charging-accessories": (Decimal("15"), Decimal("60"), False),
    "neck-fans": (Decimal("100"), Decimal("300"), False),
}

# The 21 completion slugs above (owner brief, 2026-12-24 22:20).
# Migration 0009 seeds exactly these (without overwriting an
# owner-configured row) and reclassifies only the still-
# UNCLASSIFIED products inside them.
COMPLETION_RANGE_SLUGS = (
    "speakers", "holders-tripods", "headphones",
    "photography-lighting", "watch-straps", "otg-adapters",
    "card-readers", "batteries", "phone-cooling",
    "audio-adapters-cables", "straps-phone-accessories",
    "selfie-sticks", "watch-accessories", "selfie-lights",
    "portable-fans", "led-lights", "phone-accessories",
    "adapters-accessories", "gaming-accessories",
    "charging-accessories", "neck-fans",
)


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


def _scoped_products(queryset=None, category_slug=None, segment=None):
    Product, _, _ = _models()
    if queryset is None:
        queryset = Product.objects.all()
    if category_slug is not None:
        queryset = queryset.filter(category__slug=category_slug)
    if segment is not None:
        # Scope by the CURRENT stored segment (e.g. only the
        # UNCLASSIFIED backlog) so already-classified products
        # outside the scope are never touched.
        queryset = queryset.filter(quality_class=segment)
    return list(queryset.select_related("category").order_by("pk"))


def plan_reclassification(queryset=None, category_slug=None,
                          segment=None):
    """Compute what a bulk reclassification WOULD do. No writes.

    Returns ``{"total", "would_change", "unchanged",
    "missing_cost", "counts_before", "counts_after", "changes"}``
    where ``changes`` lists only products whose segment would move
    (product, category slug/names, cost_price, old/new segment).
    This is the exact computation the apply path re-runs, so a
    preview can never promise something apply would not do.
    """
    _, CategoryPriceRange, _ = _models()
    ranges = {row.category_slug: row
              for row in CategoryPriceRange.objects.all()}
    products = _scoped_products(queryset, category_slug, segment)

    counts_before = {s: 0 for s in SEGMENTS}
    counts_after = {s: 0 for s in SEGMENTS}
    changes = []
    missing_cost = 0
    for product in products:
        slug = product.category.slug if product.category_id else ""
        price_range = ranges.get(slug)
        if price_range is None:
            new_value = UNCLASSIFIED
        else:
            new_value = classify_cost(
                product.cost_price, price_range.mid_min,
                price_range.mid_max, price_range.high_inclusive)
        if product.cost_price is None or product.cost_price <= 0:
            missing_cost += 1
        counts_before[product.quality_class] = (
            counts_before.get(product.quality_class, 0) + 1)
        counts_after[new_value] += 1
        if new_value != product.quality_class:
            changes.append({
                "product": product,
                "product_id": product.pk,
                "sku": product.sku,
                "product_name": product.name,
                "product_name_ar": product.name_ar,
                "category_slug": slug,
                "category_name": (
                    product.category.name if product.category_id
                    else None),
                "category_name_ar": (
                    product.category.name_ar if product.category_id
                    else None),
                "cost_price": product.cost_price,
                "old_value": product.quality_class,
                "new_value": new_value,
            })
    return {
        "total": len(products),
        "would_change": len(changes),
        "unchanged": len(products) - len(changes),
        "missing_cost": missing_cost,
        "counts_before": counts_before,
        "counts_after": counts_after,
        "changes": changes,
    }


def apply_reclassification_plan(plan):
    """Apply a plan from ``plan_reclassification`` atomically.

    Only products whose segment actually moves are written, and
    every move gets a ClassificationChange audit row. Returns the
    number of products changed.
    """
    from django.db import transaction

    Product, _, ClassificationChange = _models()
    to_update = []
    change_rows = []
    for change in plan["changes"]:
        product = change["product"]
        change_rows.append(ClassificationChange(
            product=product,
            old_value=change["old_value"],
            new_value=change["new_value"],
            cost_price=change["cost_price"],
            category_slug=change["category_slug"],
        ))
        product.quality_class = change["new_value"]
        to_update.append(product)
    with transaction.atomic():
        if to_update:
            Product.objects.bulk_update(to_update, ["quality_class"])
        if change_rows:
            ClassificationChange.objects.bulk_create(change_rows)
    return len(change_rows)


def reclassify_products(queryset=None, category_slug=None,
                        segment=None):
    """Recompute the segment for many products and log every change.

    Returns ``{"total": n, "changed": n, "counts": {segment: n}}``
    where counts describe the resulting distribution of the
    reclassified set. Uses bulk updates (Product.save is bypassed on
    purpose — the segment is computed here, centrally) and writes a
    ClassificationChange row for each product whose segment moved.
    """
    plan = plan_reclassification(queryset, category_slug, segment)
    changed = apply_reclassification_plan(plan)
    return {
        "total": plan["total"],
        "changed": changed,
        "counts": plan["counts_after"],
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
