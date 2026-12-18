# Traffic source + device buckets (owner request 2026-12-18).
# Additive only: existing rows get "unknown" — history is never
# back-filled with guesses. No referrer URL, UTM value, IP or
# user-agent string is stored anywhere.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('analytics', '0001_store_event'),
    ]

    operations = [
        migrations.AddField(
            model_name='storeevent',
            name='traffic_source',
            field=models.CharField(
                choices=[
                    ('unknown', 'Unknown'), ('direct', 'Direct'),
                    ('google', 'Google'), ('facebook', 'Facebook'),
                    ('instagram', 'Instagram'), ('tiktok', 'TikTok'),
                    ('whatsapp', 'WhatsApp'), ('youtube', 'YouTube'),
                    ('x', 'X'), ('search', 'Other search'),
                    ('social', 'Other social'),
                    ('referral', 'Other referral'),
                    ('campaign', 'Campaign')],
                db_index=True, default='unknown', max_length=20),
        ),
        migrations.AddField(
            model_name='storeevent',
            name='device_type',
            field=models.CharField(
                choices=[
                    ('unknown', 'Unknown'), ('mobile', 'Mobile'),
                    ('tablet', 'Tablet'), ('desktop', 'Desktop')],
                db_index=True, default='unknown', max_length=10),
        ),
    ]
