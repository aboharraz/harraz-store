from django.conf import settings
from django.db import models

from apps.catalog.models import Product, ProductVariant
from apps.core.models import TimeStampedModel


class Warehouse(TimeStampedModel):
    name = models.CharField(max_length=120)
    code = models.CharField(max_length=32, unique=True)
    is_default = models.BooleanField(default=False)

    def __str__(self):
        return self.name


class StockLevel(TimeStampedModel):
    """Current stock for one product/variant in one warehouse.

    Invariants enforced by database constraints:
    quantity >= 0, reserved >= 0, reserved <= quantity.
    Available stock = quantity - reserved. All mutations go through
    apps.inventory.services, which lock the row (select_for_update)
    inside a transaction — overselling is prevented at the service
    and constraint layers, never by trusting client quantities.
    """

    product = models.ForeignKey(Product, on_delete=models.CASCADE,
                                related_name="stock_levels")
    variant = models.ForeignKey(ProductVariant, null=True, blank=True,
                                on_delete=models.CASCADE,
                                related_name="stock_levels")
    warehouse = models.ForeignKey(Warehouse, on_delete=models.PROTECT,
                                  related_name="stock_levels")
    quantity = models.IntegerField(default=0)
    reserved = models.IntegerField(default=0)
    low_stock_threshold = models.PositiveIntegerField(default=5)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["product", "variant", "warehouse"],
                name="uniq_stock_level",
            ),
            models.CheckConstraint(condition=models.Q(quantity__gte=0),
                                   name="stock_quantity_non_negative"),
            models.CheckConstraint(condition=models.Q(reserved__gte=0),
                                   name="stock_reserved_non_negative"),
            models.CheckConstraint(
                condition=models.Q(reserved__lte=models.F("quantity")),
                name="stock_reserved_not_above_quantity",
            ),
        ]

    @property
    def available(self) -> int:
        return self.quantity - self.reserved

    @property
    def is_low_stock(self) -> bool:
        return self.available <= self.low_stock_threshold

    def __str__(self):
        return f"{self.product.sku} @ {self.warehouse.code}: {self.available} avail"


class MovementType(models.TextChoices):
    IN = "IN", "Stock in"
    OUT = "OUT", "Stock out"
    ADJUST = "ADJUST", "Adjustment"
    RESERVE = "RESERVE", "Reserved"
    RELEASE = "RELEASE", "Reservation released"
    COMMIT = "COMMIT", "Reservation committed (sold)"


class StockMovement(TimeStampedModel):
    """Append-only ledger entry for every stock change."""

    stock_level = models.ForeignKey(StockLevel, on_delete=models.PROTECT,
                                    related_name="movements")
    type = models.CharField(max_length=16, choices=MovementType.choices)
    quantity_delta = models.IntegerField(
        help_text="Change applied to on-hand quantity (0 for reserve/release)."
    )
    reserved_delta = models.IntegerField(default=0)
    reason = models.CharField(max_length=200, blank=True)
    reference = models.CharField(
        max_length=100, blank=True,
        help_text="e.g. order number this movement belongs to.",
    )
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True,
                              on_delete=models.SET_NULL, related_name="stock_movements")

    class Meta:
        ordering = ["-created_at"]
