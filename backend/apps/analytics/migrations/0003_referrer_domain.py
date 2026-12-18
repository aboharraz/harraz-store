# Exact referring site (owner request 2026-12-18): hostname only,
# e.g. "l.facebook.com" — never a path, query or full referrer URL.
# Additive only: existing rows keep "" and are never back-filled.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('analytics', '0002_traffic_source_device'),
    ]

    operations = [
        migrations.AddField(
            model_name='storeevent',
            name='referrer_domain',
            field=models.CharField(
                blank=True, db_index=True, default='', max_length=253),
        ),
    ]
