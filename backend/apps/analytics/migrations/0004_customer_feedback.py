# Customer feedback / suggestions inbox (owner request 2026-12-18).
# Additive only: new table, existing rows untouched.

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ('analytics', '0003_referrer_domain'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='CustomerFeedback',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('kind', models.CharField(choices=[('opinion', 'Opinion'), ('error', 'Error report'), ('improvement', 'Improvement suggestion')], db_index=True, max_length=20)),
                ('message', models.TextField(max_length=2000)),
                ('name', models.CharField(blank=True, default='', max_length=80)),
                ('contact', models.CharField(blank=True, default='', max_length=120)),
                ('page_path', models.CharField(blank=True, default='', max_length=512)),
                ('status', models.CharField(choices=[('new', 'New'), ('read', 'Read'), ('done', 'Done')], db_index=True, default='new', max_length=10)),
                ('created_at', models.DateTimeField(auto_now_add=True, db_index=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('user', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='feedback', to=settings.AUTH_USER_MODEL)),
            ],
            options={
                'ordering': ['-created_at'],
                'indexes': [
                    models.Index(fields=['status', 'created_at'], name='fb_status_created_idx'),
                    models.Index(fields=['kind', 'created_at'], name='fb_kind_created_idx'),
                ],
            },
        ),
    ]
