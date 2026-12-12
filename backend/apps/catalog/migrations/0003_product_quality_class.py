# Quality classification + two verified price corrections
# (2026-12-13, Ahmed: quality + price + credibility).
#
# Seed rule (verified against the live catalog, 604 ACTIVE products):
# products whose brand_name EXACTLY matches ECONOMICAL_BRANDS become
# ECONOMICAL (496 products); everything else stays UNVERIFIED (108) —
# including ANKER/ANKAR/Apple/JBL/JOYROOM/oraimo/Celebrat and the
# 22 no-brand products. ORIGINAL/OEM/HIGH_COPY are seeded for NOBODY:
# a stronger class is only ever set by staff with verified evidence,
# never guessed from a brand name printed on a box.
#
# Price corrections (only these two SKUs; every other product was
# verified cheaper/in-market and is untouched). New retail stays above
# cost in both cases (HZ-0042 cost 480 -> 629; HZ-0041 cost 685 -> 879,
# still above market — cost review flagged to the owner, never priced
# below cost). Wholesale prices are NOT changed.

from decimal import Decimal

from django.db import migrations, models

ECONOMICAL_BRANDS = [
    "UGOU", "Hi-CLASS", "HD PRO", "Super X", "H1X", "FOX", "PLOKAMA",
    "PANDA", "BDT", "Sing-e", "KAKUSIGA", "X-SCOOT", "VRS", "HURRYLEE",
    "GUOI / Hi-CLASS", "JOKADE", "جوكر", "SKY DOLPHIN", "AD PRO",
    "ALK", "BASS BOOSTER", "Condor", "Falcon / Hi-CLASS", "GFUZ",
    "HID / Hi-CLASS", "HKVIPER", "Kisonli", "Music BASS",
    "SODO / Hi-CLASS", "Super X / Hi-CLASS", "TL07", "UGOU / Hi-CLASS",
    "Dongle", "WASP FEELERS", "XERTMT",
]

# sku -> (new base_price, new compare_at_price, old base, old compare)
PRICE_CORRECTIONS = {
    "HZ-0042": (Decimal("629.00"), Decimal("720.00"),
                Decimal("720.00"), Decimal("1000.00")),
    "HZ-0041": (Decimal("879.00"), Decimal("1027.50"),
                Decimal("1027.50"), Decimal("1334.42")),
}


def seed_quality_and_prices(apps, schema_editor):
    Product = apps.get_model("catalog", "Product")
    Product.objects.filter(brand__name__in=ECONOMICAL_BRANDS).update(
        quality_class="ECONOMICAL")
    for sku, (base, compare, _old_base, _old_compare) in (
            PRICE_CORRECTIONS.items()):
        product = Product.objects.filter(sku=sku).first()
        if product is None:
            continue
        # Never price at/below cost: if the recorded cost ever
        # contradicts the verified correction, leave the price alone
        # for the owner to review instead of selling at a loss.
        if product.cost_price is not None and base <= product.cost_price:
            continue
        product.base_price = base
        product.compare_at_price = compare
        product.save(update_fields=["base_price", "compare_at_price"])


def unseed_quality_and_prices(apps, schema_editor):
    Product = apps.get_model("catalog", "Product")
    Product.objects.filter(brand__name__in=ECONOMICAL_BRANDS).update(
        quality_class="UNVERIFIED")
    for sku, (_base, _compare, old_base, old_compare) in (
            PRICE_CORRECTIONS.items()):
        Product.objects.filter(sku=sku).update(
            base_price=old_base, compare_at_price=old_compare)


class Migration(migrations.Migration):

    dependencies = [
        ("catalog", "0002_product_track_stock"),
    ]

    operations = [
        migrations.AddField(
            model_name="product",
            name="quality_class",
            field=models.CharField(
                choices=[
                    ("ORIGINAL", "أصلي"),
                    ("OEM", "OEM"),
                    ("HIGH_COPY", "هاي كوبي"),
                    ("ECONOMICAL", "اقتصادي"),
                    ("UNVERIFIED", "غير موثق"),
                ],
                db_index=True,
                default="UNVERIFIED",
                help_text="Honest quality class shown publicly. Default "
                          "UNVERIFIED; ORIGINAL/OEM/HIGH_COPY only with "
                          "verified evidence, never guessed.",
                max_length=16,
            ),
        ),
        migrations.AddIndex(
            model_name="product",
            index=models.Index(
                fields=["status", "quality_class"],
                name="catalog_pro_status_quality_idx"),
        ),
        migrations.RunPython(
            seed_quality_and_prices, unseed_quality_and_prices),
    ]
