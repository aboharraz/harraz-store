"""Seed Egyptian governorates and major cities (names only, no fees)."""
from django.db import migrations


def seed(apps, schema_editor):
    from apps.shipping.seed_data import CITIES, GOVERNORATES

    Governorate = apps.get_model("shipping", "Governorate")
    City = apps.get_model("shipping", "City")
    for name, name_ar in GOVERNORATES:
        gov, _ = Governorate.objects.get_or_create(
            name=name, defaults={"name_ar": name_ar}
        )
        for city_name in CITIES.get(name, []):
            City.objects.get_or_create(governorate=gov, name=city_name)


def unseed(apps, schema_editor):
    Governorate = apps.get_model("shipping", "Governorate")
    Governorate.objects.all().delete()


class Migration(migrations.Migration):
    dependencies = [("shipping", "0001_initial")]
    operations = [migrations.RunPython(seed, unseed)]
