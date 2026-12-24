# Completion price ranges (owner brief, 2026-12-24 22:20).
#
# Live state before this migration: 604 published products, 150 of
# them UNCLASSIFIED across 21 categories that had no configured
# CategoryPriceRange (speakers 70, holders-tripods 20, headphones
# 15, photography-lighting 9, watch-straps 8, otg-adapters 5,
# card-readers 4, batteries 3, phone-cooling 3,
# audio-adapters-cables 2, and 11 single-product categories).
#
# Root cause for audio-adapters-cables: migration 0008 seeded a
# range for "audio-cables" (كابلات صوت) but the live catalogue also
# has a separate category "audio-adapters-cables" (محولات ووصلة
# صوت) which never got a range. The two categories are distinct
# and keep independent ranges (15-50 vs 15-60); nothing is merged.
#
# Safety rules of this data migration:
# - Ranges are seeded with get_or_create: an owner-configured row
#   for one of these slugs is NEVER overwritten by the deploy.
# - Only products that are still UNCLASSIFIED inside these 21
#   categories are reclassified, using the range row actually in
#   the DB (owner row if present, seeded default otherwise).
#   Already-classified products are not touched.
# - Products with missing/zero/invalid cost_price stay
#   UNCLASSIFIED (never guessed).
# - Every segment move is logged in ClassificationChange.
# - Defaults are embedded here on purpose: a migration must never
#   import mutable application code. They mirror
#   apps.catalog.classification.DEFAULT_RANGES at this revision.

from decimal import Decimal

from django.db import migrations, models

# slug -> (mid_min, mid_max); all normal shape (high_inclusive
# False): inside [min, max] MID, above HIGH, below BELOW_RANGE.
COMPLETION_RANGES = {
    "speakers": (Decimal("70"), Decimal("250")),
    "holders-tripods": (Decimal("50"), Decimal("180")),
    "headphones": (Decimal("100"), Decimal("300")),
    "photography-lighting": (Decimal("40"), Decimal("150")),
    "watch-straps": (Decimal("15"), Decimal("50")),
    "otg-adapters": (Decimal("10"), Decimal("35")),
    "card-readers": (Decimal("15"), Decimal("50")),
    "batteries": (Decimal("10"), Decimal("35")),
    "phone-cooling": (Decimal("80"), Decimal("250")),
    "audio-adapters-cables": (Decimal("15"), Decimal("60")),
    "straps-phone-accessories": (Decimal("15"), Decimal("60")),
    "selfie-sticks": (Decimal("50"), Decimal("180")),
    "watch-accessories": (Decimal("20"), Decimal("80")),
    "selfie-lights": (Decimal("25"), Decimal("90")),
    "portable-fans": (Decimal("50"), Decimal("150")),
    "led-lights": (Decimal("25"), Decimal("100")),
    "phone-accessories": (Decimal("15"), Decimal("60")),
    "adapters-accessories": (Decimal("15"), Decimal("60")),
    "gaming-accessories": (Decimal("50"), Decimal("200")),
    "charging-accessories": (Decimal("15"), Decimal("60")),
    "neck-fans": (Decimal("100"), Decimal("300")),
}


def _classify(cost, mid_min, mid_max, high_inclusive):
    if cost is None or cost <= 0:
        return "UNCLASSIFIED"
    if high_inclusive:
        return "HIGH" if cost >= mid_max else "MID"
    if cost < mid_min:
        return "BELOW_RANGE"
    if cost > mid_max:
        return "HIGH"
    return "MID"


def seed_completion_ranges_and_reclassify(apps, schema_editor):
    CategoryPriceRange = apps.get_model("catalog", "CategoryPriceRange")
    ClassificationChange = apps.get_model(
        "catalog", "ClassificationChange")
    Product = apps.get_model("catalog", "Product")

    ranges = {}
    for slug, (mid_min, mid_max) in COMPLETION_RANGES.items():
        row, _created = CategoryPriceRange.objects.get_or_create(
            category_slug=slug,
            defaults={
                "mid_min": mid_min,
                "mid_max": mid_max,
                "high_inclusive": False,
            })
        # The row actually in the DB governs (owner-configured
        # values win over the brief's defaults).
        ranges[slug] = (row.mid_min, row.mid_max, row.high_inclusive)

    to_update = []
    changes = []
    products = (
        Product.objects
        .filter(category__slug__in=list(COMPLETION_RANGES),
                quality_class="UNCLASSIFIED")
        .select_related("category")
        .order_by("pk")
        .iterator(chunk_size=500))
    for product in products:
        slug = product.category.slug
        new_value = _classify(product.cost_price, *ranges[slug])
        if new_value != product.quality_class:
            changes.append(ClassificationChange(
                product_id=product.pk,
                old_value=product.quality_class,
                new_value=new_value,
                cost_price=product.cost_price,
                category_slug=slug,
            ))
            product.quality_class = new_value
            to_update.append(product)
    if to_update:
        Product.objects.bulk_update(
            to_update, ["quality_class"], batch_size=500)
    if changes:
        ClassificationChange.objects.bulk_create(
            changes, batch_size=500)


class Migration(migrations.Migration):

    dependencies = [
        ("catalog", "0008_price_segment_classification"),
    ]

    operations = [
        # Customer-facing labels back to quality wording (owner
        # correction, 2026-12-24 22:24). Codes and computation are
        # unchanged; only the human labels move.
        migrations.AlterField(
            model_name="classificationchange",
            name="new_value",
            field=models.CharField(
                choices=[("HIGH", "جودة عالية"),
                         ("MID", "جودة متوسطة"),
                         ("BELOW_RANGE", "أقل من النطاق"),
                         ("UNCLASSIFIED", "غير مصنّف")],
                max_length=16),
        ),
        migrations.AlterField(
            model_name="classificationchange",
            name="old_value",
            field=models.CharField(
                choices=[("HIGH", "جودة عالية"),
                         ("MID", "جودة متوسطة"),
                         ("BELOW_RANGE", "أقل من النطاق"),
                         ("UNCLASSIFIED", "غير مصنّف")],
                max_length=16),
        ),
        migrations.AlterField(
            model_name="product",
            name="quality_class",
            field=models.CharField(
                choices=[("HIGH", "جودة عالية"),
                         ("MID", "جودة متوسطة"),
                         ("BELOW_RANGE", "أقل من النطاق"),
                         ("UNCLASSIFIED", "غير مصنّف")],
                db_index=True, default="UNCLASSIFIED",
                help_text="Price segment derived from cost_price "
                          "against the category's configured range "
                          "(HIGH / MID / BELOW_RANGE / "
                          "UNCLASSIFIED). Read-only: recomputed on "
                          "every save, never set by hand.",
                max_length=16),
        ),
        # Reverse is a noop: seeded ranges and computed segments
        # are data; rolling back must not delete owner data or
        # silently unclassify products.
        migrations.RunPython(
            seed_completion_ranges_and_reclassify,
            migrations.RunPython.noop),
    ]
