# Wholesale approval status + email OTP codes (2026-12-12 08:20 EET).
#
# Additive: User.wholesale_status (none|pending|approved|rejected),
# EmailVerificationCode table, WholesaleRequest proxy (admin queue).
# Backfill preserves existing accounts: approved flag -> approved
# (existing approved wholesale accounts stay approved); wholesale
# role without approval -> pending; everyone else -> none.

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


def backfill_wholesale_status(apps, schema_editor):
    User = apps.get_model("accounts", "User")
    User.objects.filter(is_wholesale_approved=True).update(
        wholesale_status="approved")
    User.objects.filter(
        role="WHOLESALE_CUSTOMER", is_wholesale_approved=False,
    ).update(wholesale_status="pending")


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0003_user_phone_business_name"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="wholesale_status",
            field=models.CharField(
                choices=[
                    ("none", "None"),
                    ("pending", "Pending"),
                    ("approved", "Approved"),
                    ("rejected", "Rejected"),
                ],
                db_index=True,
                default="none",
                help_text="Wholesale application state; set only "
                          "through apps.accounts.services.",
                max_length=16,
            ),
        ),
        migrations.RunPython(
            backfill_wholesale_status, migrations.RunPython.noop),
        migrations.CreateModel(
            name="EmailVerificationCode",
            fields=[
                ("id", models.BigAutoField(
                    auto_created=True, primary_key=True,
                    serialize=False, verbose_name="ID")),
                ("code_hash", models.CharField(max_length=256)),
                ("expires_at", models.DateTimeField()),
                ("attempts", models.PositiveSmallIntegerField(default=0)),
                ("max_attempts",
                 models.PositiveSmallIntegerField(default=5)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("consumed_at",
                 models.DateTimeField(blank=True, null=True)),
                ("user", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name="email_codes",
                    to=settings.AUTH_USER_MODEL)),
            ],
            options={
                "ordering": ["-created_at"],
                "indexes": [
                    models.Index(
                        fields=["user", "consumed_at"],
                        name="accounts_em_user_id_otp_idx"),
                ],
            },
        ),
        migrations.CreateModel(
            name="WholesaleRequest",
            fields=[],
            options={
                "verbose_name": "Wholesale request",
                "verbose_name_plural": "Wholesale requests",
                "proxy": True,
                "indexes": [],
                "constraints": [],
            },
            bases=("accounts.user",),
        ),
    ]
