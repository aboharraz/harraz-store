from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("catalog", "0005_product_min_wholesale_qty_default_30"),
    ]

    operations = [
        migrations.AddField(
            model_name="product",
            name="supplier_code",
            field=models.CharField(
                blank=True,
                choices=[
                    ("FX", "فوكس"),
                    ("TP", "توب"),
                    ("ST", "استرونج"),
                    ("HI", "هاي كلاس"),
                    ("NF", "النفاض"),
                    ("GS", "جراب واسكرينة"),
                    ("AC", "اكشن"),
                    ("TM", "طاهر المحمدي"),
                ],
                db_index=True,
                default="",
                help_text="Two-letter supplier code shown on the product page only; blank = unassigned, nothing shown.",
                max_length=2,
            ),
        ),
    ]
