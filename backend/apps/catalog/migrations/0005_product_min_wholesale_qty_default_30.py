# Audit 2026-12-16: binding wholesale MOQ is 30 per product.
# Default-only change (no data rewrite): existing rows keep their
# stored value. Before deploying, verify no live product sits below
# 30 (SELECT ... WHERE min_wholesale_qty < 30) and correct any such
# row deliberately — the write serializer now refuses values < 30.
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("catalog", "0004_quality_two_tier"),
    ]

    operations = [
        migrations.AlterField(
            model_name="product",
            name="min_wholesale_qty",
            field=models.PositiveIntegerField(default=30),
        ),
    ]
