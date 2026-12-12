"""Seed the 226 Al-Dahshan delivery areas for Dakahlia.

Owner-supplied fees (2026-12-13), origin حي شرق (الجيش), Mansoura.
Ahmed correction 2026-12-13 01:05: نبروه 15 EGP overrides the
Dahshan نبروة 120 (renamed to his spelling, «سعر خاص» note), plus
his added القرى المجاورة لنبروه 30 EGP. If a نبروة 120 row was
already seeded, it is renamed/updated in place (never duplicated).
Otherwise idempotent: get_or_create per (governorate, name_ar) —
re-running never duplicates and never overwrites a fee the owner
later edited in the admin (defaults apply only on creation).
Additive only.
"""
from decimal import Decimal

from django.db import migrations


def seed(apps, schema_editor):
    from apps.shipping.areas_data import (
        DAHSHAN_DAKAHLIA_AREAS, SPECIAL_AREA_NOTES,
    )

    Governorate = apps.get_model("shipping", "Governorate")
    DeliveryArea = apps.get_model("shipping", "DeliveryArea")
    governorate, _ = Governorate.objects.get_or_create(
        name="Dakahlia", defaults={"name_ar": "الدقهلية"})
    # Ahmed's نبروه correction, applied even if نبروة 120 was
    # seeded by an earlier run.
    legacy = DeliveryArea.objects.filter(
        governorate=governorate, name_ar="نبروة").first()
    if legacy is not None:
        if DeliveryArea.objects.filter(
                governorate=governorate, name_ar="نبروه").exists():
            legacy.delete()
        else:
            legacy.name_ar = "نبروه"
            legacy.fee = Decimal("15")
            legacy.is_active = True
            legacy.note = SPECIAL_AREA_NOTES["نبروه"]
            legacy.save(update_fields=[
                "name_ar", "fee", "is_active", "note", "updated_at"])
    for name_ar, fee in DAHSHAN_DAKAHLIA_AREAS:
        DeliveryArea.objects.get_or_create(
            governorate=governorate, name_ar=name_ar,
            defaults={"fee": Decimal(fee), "is_active": True,
                      "note": SPECIAL_AREA_NOTES.get(name_ar, "")})
    # The two «سعر خاص» rows carry Ahmed's exact fee/note at seed
    # time even if a row pre-existed with the Dahshan figure.
    for name_ar, note in SPECIAL_AREA_NOTES.items():
        fee = dict(DAHSHAN_DAKAHLIA_AREAS)[name_ar]
        DeliveryArea.objects.filter(
            governorate=governorate, name_ar=name_ar).update(
                fee=Decimal(fee), is_active=True, note=note)


def unseed(apps, schema_editor):
    from apps.shipping.areas_data import DAHSHAN_DAKAHLIA_AREAS

    DeliveryArea = apps.get_model("shipping", "DeliveryArea")
    DeliveryArea.objects.filter(
        governorate__name="Dakahlia",
        name_ar__in=[name for name, _ in DAHSHAN_DAKAHLIA_AREAS],
    ).delete()


class Migration(migrations.Migration):
    dependencies = [("shipping", "0003_deliveryarea")]
    operations = [migrations.RunPython(seed, unseed)]
