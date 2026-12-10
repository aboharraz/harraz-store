# Deposit persistence (authorized 2026-12-07): adds the deposit
# snapshot fields to Order and backfills them from each order's own
# stored total. No existing column or row data is altered; reversing
# drops the added columns (values are derivable from `total`).

from decimal import ROUND_CEILING, Decimal
from django.db import migrations, models


def backfill_deposit_fields(apps, schema_editor):
    Order = apps.get_model("orders", "Order")
    for order in Order.objects.all().iterator():
        deposit = (order.total * Decimal("0.5")).quantize(
            Decimal("0.01"), rounding=ROUND_CEILING)
        order.deposit_amount = deposit
        order.remaining_amount = order.total - deposit
        order.save(update_fields=["deposit_amount", "remaining_amount"])


class Migration(migrations.Migration):

    dependencies = [
        ('orders', '0001_initial'),
    ]

    operations = [
        migrations.AddField(
            model_name='order',
            name='deposit_amount',
            field=models.DecimalField(decimal_places=2, default=Decimal('0'), max_digits=12),
        ),
        migrations.AddField(
            model_name='order',
            name='deposit_status',
            field=models.CharField(choices=[('PENDING', 'Deposit pending'), ('EVIDENCE_SUBMITTED', 'Evidence submitted'), ('VERIFIED', 'Deposit verified'), ('REJECTED', 'Deposit rejected'), ('FULLY_PAID', 'Fully paid')], default='PENDING', max_length=24),
        ),
        migrations.AddField(
            model_name='order',
            name='remaining_amount',
            field=models.DecimalField(decimal_places=2, default=Decimal('0'), max_digits=12),
        ),
        migrations.RunPython(backfill_deposit_fields,
                             migrations.RunPython.noop),
    ]
