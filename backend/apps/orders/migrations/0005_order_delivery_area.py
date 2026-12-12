# Delivery-area snapshot on orders (Al-Dahshan areas, 2026-12-13):
# additive only — nullable FK (SET_NULL) + blank name snapshot.
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("orders", "0004_order_completion_decided_at_and_more"),
        ("shipping", "0003_deliveryarea"),
    ]

    operations = [
        migrations.AddField(
            model_name="order",
            name="delivery_area",
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="orders", to="shipping.deliveryarea"),
        ),
        migrations.AddField(
            model_name="order",
            name="delivery_area_name",
            field=models.CharField(blank=True, max_length=120),
        ),
    ]
