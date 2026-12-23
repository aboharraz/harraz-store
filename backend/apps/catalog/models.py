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
    """Two-tier quality classification (Ahmed, 2026-12-13).

    Exactly two customer-facing labels: HIGH (جودة عالية) and MID
    (جودة متوسطة). HIGH is assigned only where the brand is an
    established manufacturer with a verifiable identity in the
    product data; everything else is MID. This is a quality tier,
    not an originality claim. For FUTURE products Ahmed decides
    High/Mid at intake; if he did not say, ASK him — never
    default or guess (admin create form enforces an explicit
    choice; the DB default MID is only a safety net).
    """

    HIGH = "HIGH", "جودة عالية"
    MID = "MID", "جودة متوسطة"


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
    quality_class = models.CharField(
        max_length=16, choices=QualityClass.choices,
        default=QualityClass.MID, db_index=True,
        help_text="Two-tier quality shown publicly: HIGH or MID. "
                  "Future products: Ahmed decides at intake; if "
                  "unspecified, ask him, never guess.",
    )

    # Quality rule (Ahmed, 2026-12-23): screen protectors costing
    # >= 30 EGP and any product costing >= 350 EGP are High Quality,
    # current and future products. The rule only RAISES to High —
    # a previous High decision by Ahmed below the threshold (e.g.
    # X-SCOOT headphones) is never lowered by it.
    SCREEN_CATEGORY_SLUG = "screen-protectors"
    SCREEN_HIGH_MIN_COST = Decimal("30")
    HIGH_MIN_COST = Decimal("350")

    def apply_quality_rule(self):
        cost = self.cost_price
        if cost is None:
            return
        is_screen = (
            self.category_id is not None
            and getattr(self.category, "slug", None)
            == self.SCREEN_CATEGORY_SLUG)
        if cost >= self.HIGH_MIN_COST or (
                is_screen and cost >= self.SCREEN_HIGH_MIN_COST):
            self.quality_class = QualityClass.HIGH

    def save(self, *args, **kwargs):
        self.apply_quality_rule()
        update_fields = kwargs.get("update_fields")
        if update_fields is not None:
            kwargs["update_fields"] = set(update_fields) | {"quality_class"}
        super().save(*args, **kwargs)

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
