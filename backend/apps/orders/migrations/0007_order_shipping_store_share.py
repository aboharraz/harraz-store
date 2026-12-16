# Shipping shared 40% store / 60% customer (Ahmed 2026-12-16).
# Additive only: existing orders keep shipping_store_share=0 (their
# shipping_fee was the full fee charged at the time — history is
# never rewritten). New orders snapshot both shares.
from decimal import Decimal

from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("orders", "0006_order_collected_amount")]
    operations = [
        migrations.AddField(
            model_name="order", name="shipping_store_share",
            field=models.DecimalField(
                decimal_places=2, default=Decimal("0"), max_digits=12)),
    ]
