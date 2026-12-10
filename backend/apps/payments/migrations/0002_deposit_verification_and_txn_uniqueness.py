# Deposit verification + transaction uniqueness fix (authorized
# 2026-12-07): creates DepositVerification, denormalizes
# PaymentTransaction.provider from attempt.method (backfilled BEFORE
# the stricter global constraint is added), and replaces the
# per-attempt provider-transaction constraint with a global one so a
# single provider transaction can never confirm two orders. Reversing
# drops the new table/column and restores the weaker constraint.

import django.core.validators
import django.db.models.deletion
from decimal import Decimal
from django.conf import settings
from django.db import migrations, models


def backfill_transaction_provider(apps, schema_editor):
    PaymentTransaction = apps.get_model("payments", "PaymentTransaction")
    for txn in PaymentTransaction.objects.select_related("attempt").all().iterator():
        txn.provider = txn.attempt.method
        txn.save(update_fields=["provider"])


class Migration(migrations.Migration):

    dependencies = [
        ('orders', '0002_order_deposit_fields'),
        ('payments', '0001_initial'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='DepositVerification',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('channel', models.CharField(choices=[('VODAFONE_CASH', 'Vodafone Cash'), ('INSTAPAY', 'InstaPay'), ('BANK_TRANSFER', 'Bank transfer'), ('OTHER', 'Other')], max_length=24)),
                ('status', models.CharField(choices=[('PENDING', 'Pending review'), ('EVIDENCE_SUBMITTED', 'Evidence submitted'), ('VERIFIED', 'Verified'), ('REJECTED', 'Rejected')], default='EVIDENCE_SUBMITTED', max_length=24)),
                ('amount', models.DecimalField(decimal_places=2, max_digits=12, validators=[django.core.validators.MinValueValidator(Decimal('0'))])),
                ('payment_reference', models.CharField(blank=True, max_length=120)),
                ('evidence_reference', models.CharField(blank=True, max_length=300)),
                ('note', models.CharField(blank=True, max_length=500)),
                ('verified_at', models.DateTimeField(blank=True, null=True)),
                ('rejection_reason', models.TextField(blank=True)),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
        migrations.RemoveConstraint(
            model_name='paymenttransaction',
            name='uniq_provider_txn_per_attempt',
        ),
        migrations.AddField(
            model_name='paymenttransaction',
            name='provider',
            field=models.CharField(blank=True, max_length=40),
        ),
        migrations.RunPython(backfill_transaction_provider,
                             migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name='paymenttransaction',
            constraint=models.UniqueConstraint(condition=models.Q(('provider_transaction_id__gt', '')), fields=('provider', 'provider_transaction_id'), name='uniq_provider_txn_global'),
        ),
        migrations.AddField(
            model_name='depositverification',
            name='order',
            field=models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='deposit_verifications', to='orders.order'),
        ),
        migrations.AddField(
            model_name='depositverification',
            name='submitted_by',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='deposit_evidence_submitted', to=settings.AUTH_USER_MODEL),
        ),
        migrations.AddField(
            model_name='depositverification',
            name='verified_by',
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='deposit_verifications_done', to=settings.AUTH_USER_MODEL),
        ),
        migrations.AddConstraint(
            model_name='depositverification',
            constraint=models.UniqueConstraint(condition=models.Q(('payment_reference__gt', '')), fields=('channel', 'payment_reference'), name='uniq_deposit_reference_per_channel'),
        ),
    ]
