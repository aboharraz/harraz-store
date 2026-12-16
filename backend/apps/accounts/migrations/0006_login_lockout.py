"""DB-backed login lockout counters (security audit 2026-12-16).

Purely additive: one new table, no existing column changes.
"""
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0005_password_reset_code"),
    ]

    operations = [
        migrations.CreateModel(
            name="LoginLockout",
            fields=[
                ("id", models.BigAutoField(auto_created=True,
                                           primary_key=True,
                                           serialize=False,
                                           verbose_name="ID")),
                ("email_digest", models.CharField(db_index=True,
                                                  max_length=64)),
                ("client_ip", models.CharField(blank=True, default="",
                                               max_length=64)),
                ("failures", models.PositiveIntegerField(default=0)),
                ("window_started_at", models.DateTimeField()),
                ("locked_until", models.DateTimeField(blank=True,
                                                      null=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={
                "indexes": [
                    models.Index(fields=["email_digest", "locked_until"],
                                 name="accounts_lockout_lookup_idx"),
                ],
                "constraints": [
                    models.UniqueConstraint(
                        fields=["email_digest", "client_ip"],
                        name="accounts_login_lockout_unique"),
                ],
            },
        ),
    ]
