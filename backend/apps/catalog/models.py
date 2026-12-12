from decimal import Decimal

from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from apps.core.models import TimeStampedModel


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
    """Honest quality classification (2026-12-13, Ahmed).

    ORIGINAL is claimed ONLY with a verified source (agent/distributor
    documentation); OEM = manufactured for a brand; HIGH_COPY = high
    quality imitation declared explicitly as such; ECONOMICAL = a
    practical budget tier with no global-brand claim; UNVERIFIED = the
    source has not been verified yet, so nothing is claimed. The
    default is UNVERIFIED — never guess a stronger class.
    """

    ORIGINAL = "ORIGINAL", "أصلي"
    OEM = "OEM", "OEM"
    HIGH_COPY = "HIGH_COPY", "هاي كوبي"
    ECONOMICAL = "ECONOMICAL", "اقتصادي"
    UNVERIFIED = "UNVERIFIED", "غير موثق"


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
    min_wholesale_qty = models.PositiveIntegerField(default=1)
    status = models.CharField(max_length=16, choices=ProductStatus.choices,
                              default=ProductStatus.DRAFT)
    # Imported catalog products have no StockLevel rows: stock is NOT
    # tracked (availability confirmed manually on order) until staff
    # explicitly enable tracking / adjust stock. Default False so an
    # untracked product can never fail checkout for missing stock.
    track_stock = models.BooleanField(default=False)
    is_featured = models.BooleanField(default=False)
    quality_class = models.CharField(
        max_length=16, choices=QualityClass.choices,
        default=QualityClass.UNVERIFIED, db_index=True,
        help_text="Honest quality class shown publicly. Default "
                  "UNVERIFIED; ORIGINAL/OEM/HIGH_COPY only with "
                  "verified evidence, never guessed.",
    )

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
