"""WhatsApp password-reset codes (2026-12-14).

Adds PasswordResetCode and indexes User.phone (the reset flow looks an
account up by phone). Purely additive: no existing column changes.
"""
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0004_wholesale_status_email_otp"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AlterField(
            model_name="user",
            name="phone",
            field=models.CharField(blank=True, db_index=True, default="",
                                   max_length=20),
        ),
        migrations.CreateModel(
            name="PasswordResetCode",
            fields=[
                ("id", models.BigAutoField(auto_created=True,
                                           primary_key=True,
                                           serialize=False,
                                           verbose_name="ID")),
                ("code_hash", models.CharField(max_length=256)),
                ("expires_at", models.DateTimeField()),
                ("attempts", models.PositiveSmallIntegerField(default=0)),
                ("max_attempts", models.PositiveSmallIntegerField(default=5)),
                ("verified_at", models.DateTimeField(blank=True, null=True)),
                ("reset_token_hash", models.CharField(blank=True, default="",
                                                      max_length=64)),
                ("token_expires_at", models.DateTimeField(blank=True, null=True)),
                ("consumed_at", models.DateTimeField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("user", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name="password_reset_codes",
                    to=settings.AUTH_USER_MODEL)),
            ],
            options={
                "ordering": ["-created_at"],
                "indexes": [
                    models.Index(fields=["user", "consumed_at"],
                                 name="accounts_pwreset_user_idx"),
                    models.Index(fields=["reset_token_hash"],
                                 name="accounts_pwreset_token_idx"),
                ],
            },
        ),
    ]
