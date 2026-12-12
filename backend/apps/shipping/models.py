from decimal import Decimal

from django.core.validators import MinValueValidator
from django.db import models

from apps.core.models import TimeStampedModel


class Governorate(TimeStampedModel):
    name = models.CharField(max_length=80, unique=True)
    name_ar = models.CharField(max_length=80, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class City(TimeStampedModel):
    governorate = models.ForeignKey(Governorate, on_delete=models.CASCADE,
                                    related_name="cities")
    name = models.CharField(max_length=80)
    name_ar = models.CharField(max_length=80, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]
        unique_together = [("governorate", "name")]
        verbose_name_plural = "cities"

    def __str__(self):
        return f"{self.name}, {self.governorate.name}"


class ShippingRate(TimeStampedModel):
    """Owner-configured delivery fee per governorate.

    Fees are business data entered by the owner/administrator —
    the system ships NO invented default fees. Checkout to a
    governorate without an active rate is rejected (pickup remains
    available), so a fee is never fabricated.
    """

    governorate = models.OneToOneField(Governorate, on_delete=models.CASCADE,
                                       related_name="shipping_rate")
    fee = models.DecimalField(max_digits=10, decimal_places=2,
                              validators=[MinValueValidator(Decimal("0"))])
    estimated_days_min = models.PositiveSmallIntegerField(null=True, blank=True)
    estimated_days_max = models.PositiveSmallIntegerField(null=True, blank=True)
    is_active = models.BooleanField(default=True)

    def __str__(self):
        return f"{self.governorate.name}: {self.fee} EGP"


class DeliveryArea(TimeStampedModel):
    """Per-area delivery fee inside a governorate (Al-Dahshan areas
    for Dakahlia, owner-supplied 2026-12-13; origin حي شرق (الجيش),
    Mansoura). When a governorate has active areas, checkout requires
    picking one and the fee comes ONLY from this row server-side —
    a client-supplied fee is never read. Areas are editable business
    data (admin shipping page): fee edits / deactivation apply to new
    orders only; placed orders keep their snapshot."""

    governorate = models.ForeignKey(Governorate, on_delete=models.CASCADE,
                                    related_name="delivery_areas")
    name_ar = models.CharField(max_length=120)
    fee = models.DecimalField(max_digits=10, decimal_places=2,
                              validators=[MinValueValidator(Decimal("0"))])
    is_active = models.BooleanField(default=True)
    # Owner note shown in the admin editor, e.g. «سعر خاص» for
    # Ahmed's نبروه override (15 instead of Dahshan's نبروة 120).
    note = models.CharField(max_length=200, blank=True)

    class Meta:
        ordering = ["name_ar"]
        unique_together = [("governorate", "name_ar")]

    def __str__(self):
        return f"{self.name_ar} ({self.governorate.name}): {self.fee} EGP"


class ShipmentStatus(models.TextChoices):
    PENDING = "PENDING", "Pending"
    HANDED_TO_CARRIER = "HANDED_TO_CARRIER", "Handed to carrier"
    IN_TRANSIT = "IN_TRANSIT", "In transit"
    OUT_FOR_DELIVERY = "OUT_FOR_DELIVERY", "Out for delivery"
    DELIVERED = "DELIVERED", "Delivered"
    FAILED = "FAILED", "Delivery failed"
    RETURNED = "RETURNED", "Returned to origin"


class Shipment(TimeStampedModel):
    """A shipment record for an order.

    Carrier integration is an ARCHITECTURE, not a fabricated
    integration: `carrier` and `tracking_number` are recorded by
    staff when a real hand-off happens. No carrier API is called and
    no tracking data is invented.
    """

    order = models.OneToOneField("orders.Order", on_delete=models.PROTECT,
                                 related_name="shipment")
    carrier = models.CharField(max_length=80, blank=True)
    tracking_number = models.CharField(max_length=80, blank=True)
    status = models.CharField(max_length=24, choices=ShipmentStatus.choices,
                              default=ShipmentStatus.PENDING)
    shipped_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
