# «المحصّل فعليًا» per order (Ahmed 2026-12-13), additive.
# Backfill only from already-verified states: FULLY_PAID -> total,
# VERIFIED deposit -> deposit_amount. Everything else stays 0.
import django.db.models.deletion
from decimal import Decimal
from django.conf import settings
from django.db import migrations, models


def backfill(apps, schema_editor):
    Order = apps.get_model("orders", "Order")
    for order in Order.objects.all().iterator():
        if order.deposit_status == "FULLY_PAID":
            order.collected_amount = order.total
        elif order.deposit_status == "VERIFIED":
            order.collected_amount = order.deposit_amount
        else:
            continue
        order.save(update_fields=["collected_amount"])


class Migration(migrations.Migration):
    dependencies = [("orders", "0005_order_delivery_area"),
                    migrations.swappable_dependency(settings.AUTH_USER_MODEL)]
    operations = [
        migrations.AddField(model_name="order", name="collected_amount",
            field=models.DecimalField(decimal_places=2, default=Decimal("0"), max_digits=12)),
        migrations.AddField(model_name="order", name="collected_updated_at",
            field=models.DateTimeField(blank=True, null=True)),
        migrations.AddField(model_name="order", name="collected_updated_by",
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="collected_updates", to=settings.AUTH_USER_MODEL)),
        migrations.RunPython(backfill, migrations.RunPython.noop),
    ]
