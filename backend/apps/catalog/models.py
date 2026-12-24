from decimal import Decimal

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models, transaction

from apps.core.models import TimeStampedModel

from . import classification


class Category(TimeStampedModel):
    name = models.CharField(max_length=120)
    name_ar = models.CharField(max_length=120, blank=True)
    slug = models.SlugField(unique=True)
    parent = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.PROTECT,
        related_name="children",
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]
        verbose_name_plural = "categories"

    def __str__(self):
        return self.name


class Brand(TimeStampedModel):
    name = models.CharField(max_length=120, unique=True)
    slug = models.SlugField(unique=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class ProductStatus(models.TextChoices):
    DRAFT = "DRAFT", "Draft"
    ACTIVE = "ACTIVE", "Active"
    ARCHIVED = "ARCHIVED", "Archived"


class QualityClass(models.TextChoices):
    """Price-segment classification (owner brief, 2026-12-24).

    The field keeps its historical name ``quality_class`` for
    compatibility, but the value is a PRICE SEGMENT derived only
    from ``cost_price`` against the category's configured range
    (see ``apps.catalog.classification``) — it is not a quality
    guarantee and is never set by hand: Product.save recomputes it
    on every save, and write serializers ignore any client-sent
    value. HIGH = cost above the category's mid range, MID = cost
    inside it, BELOW_RANGE = cost under it, UNCLASSIFIED = no cost
    or no configured range for the category (never guessed).
    """

    # Customer-facing labels are quality wording (Ahmed's
    # correction, 2026-12-24 22:24); the computation behind them
    # stays cost-vs-range, internal only.
    HIGH = "HIGH", "جودة عالية"
    MID = "MID", "جودة متوسطة"
    BELOW_RANGE = "BELOW_RANGE", "أقل من النطاق"
    UNCLASSIFIED = "UNCLASSIFIED", "غير مصنّف"


class CategoryPriceRange(TimeStampedModel):
    """Owner-configured MID cost range for one category slug.

    Central source of truth for classification (seeded from
    ``classification.DEFAULT_RANGES`` by migration 0008, editable
    by the owner through /catalog/price-ranges/). A category slug
    with no row here is unconfigured: its products classify as
    UNCLASSIFIED. ``high_inclusive`` is the screen-protector shape:
    reaching ``mid_max`` already counts as HIGH and there is no
    BELOW_RANGE.
    """

    category_slug = models.SlugField(unique=True, db_index=True)
    mid_min = models.DecimalField(
        max_digits=12, decimal_places=2,
        validators=[MinValueValidator(Decimal("0"))])
    mid_max = models.DecimalField(
        max_digits=12, decimal_places=2,
        validators=[MinValueValidator(Decimal("0"))])
    high_inclusive = models.BooleanField(default=False)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ["category_slug"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(mid_min__gte=0)
                & models.Q(mid_max__gt=models.F("mid_min")),
                name="catalog_price_range_min_lt_max"),
        ]

    def __str__(self):
        return (f"{self.category_slug}: {self.mid_min}–{self.mid_max}"
                f"{' (high inclusive)' if self.high_inclusive else ''}")


class ClassificationChange(models.Model):
    """Audit trail of price-segment changes.

    Written whenever a product's segment actually moves: from
    Product.save (cost/category edit) and from bulk reclassification
    (range edit / reset). Initial classification on creation is not
    a change and is not logged.
    """

    product = models.ForeignKey(
        "Product", on_delete=models.CASCADE,
        related_name="classification_changes")
    old_value = models.CharField(max_length=16, choices=QualityClass.choices)
    new_value = models.CharField(max_length=16, choices=QualityClass.choices)
    cost_price = models.DecimalField(
        max_digits=12, decimal_places=2, null=True, blank=True)
    category_slug = models.SlugField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return (f"{self.product_id}: {self.old_value} -> "
                f"{self.new_value}")


class SupplierCode(models.TextChoices):
    """Two-letter supplier/company code (Ahmed, 2026-12-23).

    The code alone is shown on the product page; the company name
    stays in admin only and is never sent by the public API.
    Products without an assigned code keep "" (no code shown) —
    never invent a supplier for existing products.
    """

    FX = "FX", "فوكس"
    TP = "TP", "توب"
    ST = "ST", "استرونج"
    HI = "HI", "هاي كلاس"
    NF = "NF", "النفاض"
    GS = "GS", "جراب واسكرينة"
    AC = "AC", "اكشن"
    TM = "TM", "طاهر المحمدي"


class Product(TimeStampedModel):
    """A mobile accessory / electronics product.

    Policy: mobile phones are NOT sold in the general catalog. Phone
    handsets exist only as used iPhones in the separate UsedIPhone
    model. This is a merchandising rule enforced by catalog
    management, documented in docs/PROJECT_ARCHITECTURE.md.
    """

    name = models.CharField(max_length=200)
    name_ar = models.CharField(max_length=200, blank=True)
    slug = models.SlugField(unique=True)
    sku = models.CharField(max_length=64, unique=True)
    category = models.ForeignKey(
        Category, on_delete=models.PROTECT, related_name="products"
    )
    brand = models.ForeignKey(
        Brand, null=True, blank=True, on_delete=models.SET_NULL,
        related_name="products",
    )
    description = models.TextField(blank=True)
    # Money: EGP, always Decimal — never float.
    base_price = models.DecimalField(max_digits=12, decimal_places=2,
                                     validators=[MinValueValidator(Decimal("0"))])
    compare_at_price = models.DecimalField(
        max_digits=12, decimal_places=2, null=True, blank=True,
        validators=[MinValueValidator(Decimal("0"))],
        help_text="Optional higher reference price for display discount.",
    )
    wholesale_price = models.DecimalField(
        max_digits=12, decimal_places=2, null=True, blank=True,
        validators=[MinValueValidator(Decimal("0"))],
    )
    cost_price = models.DecimalField(
        max_digits=12, decimal_places=2, null=True, blank=True,
        validators=[MinValueValidator(Decimal("0"))],
        help_text="Internal only. Never exposed by the public API. "
                  "Profit analytics use it only where present.",
    )
    # Binding wholesale MOQ: 30 units per product (variants aggregate).
    min_wholesale_qty = models.PositiveIntegerField(default=30)
    status = models.CharField(max_length=16, choices=ProductStatus.choices,
                              default=ProductStatus.DRAFT)
    # Imported catalog products have no StockLevel rows: stock is NOT
    # tracked (availability confirmed manually on order) until staff
    # explicitly enable tracking / adjust stock. Default False so an
    # untracked product can never fail checkout for missing stock.
    track_stock = models.BooleanField(default=False)
    is_featured = models.BooleanField(default=False)
    supplier_code = models.CharField(
        max_length=2, choices=SupplierCode.choices,
        blank=True, default="", db_index=True,
        help_text="Two-letter supplier code shown on the product "
                  "page only; blank = unassigned, nothing shown.",
    )
    supplier_name = models.CharField(
        max_length=120, blank=True, default="",
        help_text="Internal only (admin). Never exposed by the "
                  "public API, exactly like cost_price.",
    )
    quality_class = models.CharField(
        max_length=16, choices=QualityClass.choices,
        default=QualityClass.UNCLASSIFIED, db_index=True,
        help_text="Price segment derived from cost_price against "
                  "the category's configured range (HIGH / MID / "
                  "BELOW_RANGE / UNCLASSIFIED). Read-only: "
                  "recomputed on every save, never set by hand.",
    )

    def _category_slug(self):
        if self.category_id is None:
            return ""
        cached = self.__dict__.get("category")
        if cached is not None and cached.pk == self.category_id:
            return cached.slug
        return (Category.objects.filter(pk=self.category_id)
                .values_list("slug", flat=True).first() or "")

    def compute_quality_class(self, category_slug=None):
        """The segment this product should have right now, from
        cost_price + the category's configured range only."""
        slug = (self._category_slug() if category_slug is None
                else category_slug)
        return classification.classify(slug, self.cost_price)

    def save(self, *args, **kwargs):
        # Classification is derived, never manual: recompute on
        # EVERY save (cost or category may have changed), ignoring
        # whatever quality_class was assigned in memory / sent by a
        # client. A negative cost_price is rejected by serializer
        # validation; if one reaches the ORM directly it classifies
        # as UNCLASSIFIED rather than guessing a segment.
        slug = self._category_slug()
        new_value = classification.classify(slug, self.cost_price)
        old_value = None
        if self.pk is not None:
            old_value = (Product.objects.filter(pk=self.pk)
                         .values_list("quality_class", flat=True)
                         .first())
        self.quality_class = new_value
        update_fields = kwargs.get("update_fields")
        if update_fields is not None:
            kwargs["update_fields"] = set(update_fields) | {"quality_class"}
        with transaction.atomic():
            super().save(*args, **kwargs)
            if old_value is not None and old_value != new_value:
                ClassificationChange.objects.create(
                    product=self, old_value=old_value,
                    new_value=new_value, cost_price=self.cost_price,
                    category_slug=slug)

    class Meta:
        ordering = ["name"]
        indexes = [models.Index(fields=["status", "is_featured"]),
                   models.Index(fields=["status", "quality_class"],
                                name="catalog_pro_status_quality_idx")]

    def __str__(self):
        return f"{self.name} ({self.sku})"


class ProductVariant(TimeStampedModel):
    product = models.ForeignKey(Product, on_delete=models.CASCADE,
                                related_name="variants")
    sku = models.CharField(max_length=64, unique=True)
    name = models.CharField(max_length=120, help_text="e.g. colour or size label")
    price = models.DecimalField(
        max_digits=12, decimal_places=2, null=True, blank=True,
        validators=[MinValueValidator(Decimal("0"))],
        help_text="Overrides the product base price when set.",
    )
    wholesale_price = models.DecimalField(
        max_digits=12, decimal_places=2, null=True, blank=True,
        validators=[MinValueValidator(Decimal("0"))],
    )
    cost_price = models.DecimalField(
        max_digits=12, decimal_places=2, null=True, blank=True,
        validators=[MinValueValidator(Decimal("0"))],
        help_text="Internal only; never exposed publicly.",
    )

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return f"{self.product.sku} / {self.name}"


class ProductImage(TimeStampedModel):
    product = models.ForeignKey(Product, on_delete=models.CASCADE,
                                related_name="images")
    image = models.ImageField(upload_to="products/")
    alt_text = models.CharField(max_length=200, blank=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "id"]


class Specification(TimeStampedModel):
    product = models.ForeignKey(Product, on_delete=models.CASCADE,
                                related_name="specifications")
    key = models.CharField(max_length=80)
    value = models.CharField(max_length=200)

    class Meta:
        ordering = ["key"]
        unique_together = [("product", "key")]


class IPhoneCondition(models.TextChoices):
    LIKE_NEW = "LIKE_NEW", "Like new"
    EXCELLENT = "EXCELLENT", "Excellent"
    GOOD = "GOOD", "Good"
    FAIR = "FAIR", "Fair"


class UsedIPhoneStatus(models.TextChoices):
    AVAILABLE = "AVAILABLE", "Available"
    RESERVED = "RESERVED", "Reserved"
    SOLD = "SOLD", "Sold"


class UsedIPhone(TimeStampedModel):
    """A single used iPhone unit — deliberately separate from Product."""

    title = models.CharField(max_length=200)
    model_name = models.CharField(max_length=120, help_text="e.g. iPhone 13")
    storage_gb = models.PositiveIntegerField()
    color = models.CharField(max_length=60, blank=True)
    condition = models.CharField(max_length=16, choices=IPhoneCondition.choices)
    battery_health = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(100)],
        help_text="Battery health percentage, 1–100.",
    )
    price = models.DecimalField(max_digits=12, decimal_places=2,
                                validators=[MinValueValidator(Decimal("0"))])
    cost_price = models.DecimalField(
        max_digits=12, decimal_places=2, null=True, blank=True,
        validators=[MinValueValidator(Decimal("0"))],
        help_text="Internal only; never exposed publicly.",
    )
    status = models.CharField(max_length=16, choices=UsedIPhoneStatus.choices,
                              default=UsedIPhoneStatus.AVAILABLE)
    description = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.title


class UsedIPhoneImage(TimeStampedModel):
    phone = models.ForeignKey(UsedIPhone, on_delete=models.CASCADE,
                              related_name="images")
    image = models.ImageField(upload_to="used-iphones/")
    alt_text = models.CharField(max_length=200, blank=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "id"]
