# Al-Dahshan delivery areas (2026-12-13): additive only — new table,
# no existing table or row is touched.
import django.core.validators
import django.db.models.deletion
from decimal import Decimal
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("shipping", "0002_seed_governorates"),
    ]

    operations = [
        migrations.CreateModel(
            name="DeliveryArea",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("name_ar", models.CharField(max_length=120)),
                ("fee", models.DecimalField(decimal_places=2, max_digits=10, validators=[django.core.validators.MinValueValidator(Decimal("0"))])),
                ("is_active", models.BooleanField(default=True)),
                ("note", models.CharField(blank=True, max_length=200)),
                ("governorate", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="delivery_areas", to="shipping.governorate")),
            ],
            options={
                "ordering": ["name_ar"],
                "unique_together": {("governorate", "name_ar")},
            },
        ),
    ]
