from decimal import Decimal

from django.db import migrations
from django.db.models import Q


def apply_quality_rule(apps, schema_editor):
    Product = apps.get_model("catalog", "Product")
    # Raise-only (Ahmed, 2026-12-23): screens cost >= 30 and any
    # product cost >= 350 become HIGH; existing HIGH below the
    # threshold is never lowered.
    Product.objects.filter(
        Q(cost_price__gte=Decimal("350"))
        | Q(category__slug="screen-protectors",
            cost_price__gte=Decimal("30"))
    ).exclude(quality_class="HIGH").update(quality_class="HIGH")


class Migration(migrations.Migration):
    dependencies = [
        ("catalog", "0006_product_supplier_code"),
    ]

    operations = [
        migrations.RunPython(apply_quality_rule, migrations.RunPython.noop),
    ]
