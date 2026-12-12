# Additive only: wholesale registration contact fields (2026-12-12).
# Account type itself needs no migration: role=WHOLESALE_CUSTOMER +
# is_wholesale_approved already exist (0001_initial).

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0002_user_email_verified"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="phone",
            field=models.CharField(blank=True, default="", max_length=20),
        ),
        migrations.AddField(
            model_name="user",
            name="business_name",
            field=models.CharField(blank=True, default="", max_length=200),
        ),
    ]
