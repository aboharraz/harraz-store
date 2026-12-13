# Two-tier quality classification (Ahmed, 2026-12-13 voice note):
# exactly High Quality / Mid Quality, replacing
# Original/OEM/High Copy/Economical/Unverified in customer UI.
#
# Honest assignment from existing data: HIGH only where brand_name
# EXACTLY matches an established manufacturer brand with verifiable
# identity in the catalog data (ANKER, Celebrat, oraimo, JOYROOM,
# Kingston, REMAX, soundcore by Anker = 36 of 604 ACTIVE). Lookalike
# or authenticity-unverified labels (ANKAR, Apple, JBL-labelled,
# Samsung, spigen-on-box, JEYROOM, mixed JOYROOM/Hi-CLASS, no-brand)
# and all former ECONOMICAL brands become MID (568). This is a
# quality tier, not an originality claim. Staff can reclassify in
# admin. FUTURE products: Ahmed decides High/Mid at intake; if he
# did not say, ASK him — never default/guess.

from django.db import migrations, models

HIGH_BRANDS = [
    "ANKER", "Celebrat", "oraimo", "JOYROOM", "Kingston", "REMAX",
    "soundcore by Anker",
]


def to_two_tier(apps, schema_editor):
    Product = apps.get_model("catalog", "Product")
    Product.objects.all().update(quality_class="MID")
    Product.objects.filter(brand__name__in=HIGH_BRANDS).update(
        quality_class="HIGH")


def back_to_unverified(apps, schema_editor):
    Product = apps.get_model("catalog", "Product")
    Product.objects.all().update(quality_class="UNVERIFIED")


class Migration(migrations.Migration):

    dependencies = [
        ("catalog", "0003_product_quality_class"),
    ]

    operations = [
        migrations.AlterField(
            model_name="product",
            name="quality_class",
            field=models.CharField(
                choices=[
                    ("HIGH", "جودة عالية"),
                    ("MID", "جودة متوسطة"),
                ],
                db_index=True,
                default="MID",
                help_text="Two-tier quality shown publicly: HIGH or "
                          "MID. Future products: Ahmed decides at "
                          "intake; if unspecified, ask him, never "
                          "guess.",
                max_length=16,
            ),
        ),
        migrations.RunPython(to_two_tier, back_to_unverified),
    ]
