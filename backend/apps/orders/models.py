from decimal import Decimal

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models

from apps.catalog.models import Product, ProductVariant
from apps.core.models import TimeStampedModel


class Cart(TimeStampedModel):
    user = models.OneToOneField(settings.AUTH_USER_MODEL,
                                on_delete=models.CASCADE, related_name="cart")

    def __str__(self):
        return f"Cart of {self.user.email}"


class CartItem(TimeStampedModel):
    cart = models.ForeignKey(Cart, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, on_delete=models.CASCADE)
    variant = models.ForeignKey(ProductVariant, null=True, blank=True,
                                on_delete=models.CASCADE)
    quantity = models.PositiveIntegerField(validators=[MinValueValidator(1)])

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["cart", "product", "variant"], name="uniq_cart_item"
            )
        ]


class OrderStatus(models.TextChoices):
    PLACED = "PLACED", "Placed"
    CONFIRMED = "CONFIRMED", "Confirmed"
    PREPARING = "PREPARING", "Preparing"
    SHIPPED = "SHIPPED", "Shipped"
    DELIVERED = "DELIVERED", "Delivered"
    CANCELLED = "CANCELLED", "Cancelled"
    RETURNED = "RETURNED", "Returned"


class DepositStatus(models.TextChoices):
    """Deposit lifecycle for an order (Phase: deposit persistence).

    Single source of truth for deposit state — deliberately separate
    from OrderStatus (fulfilment). "Remaining-balance pending" is not
    a value of its own: it is VERIFIED with remaining_amount > 0.
    FULLY_PAID means confirmed payments cover the whole total.
    """

    PENDING = "PENDING", "Deposit pending"
    EVIDENCE_SUBMITTED = "EVIDENCE_SUBMITTED", "Evidence submitted"
    VERIFIED = "VERIFIED", "Deposit verified"
    REJECTED = "REJECTED", "Deposit rejected"
    FULLY_PAID = "FULLY_PAID", "Fully paid"


class StockState(models.TextChoices):
    NONE = "NONE", "None"
    RESERVED = "RESERVED", "Reserved"
    COMMITTED = "COMMITTED", "Committed"
    RELEASED = "RELEASED", "Released"
    RESTOCKED = "RESTOCKED", "Restocked"


class CompletionDecision(models.TextChoices):
    """Owner decision in «إتمام الطلبات»: ✓ completed / ✗ not completed.
    Empty = still awaiting the owner's decision (order PLACED)."""
    COMPLETED = "COMPLETED", "Completed"
    NOT_COMPLETED = "NOT_COMPLETED", "Not completed"


class DeliveryMethod(models.TextChoices):
    DELIVERY = "DELIVERY", "Delivery"
    PICKUP = "PICKUP", "Pickup"


class Order(TimeStampedModel):
    """Order with full snapshots: prices, names and the shipping
    address are copied at checkout time, so later catalog or address
    changes never rewrite history. All money values are computed
    server-side at checkout; client totals are never accepted.
    """

    number = models.CharField(max_length=24, unique=True, editable=False)
    # Null for persistent guest orders (identified by phone +
    # guest_lookup_token_hash, never by a fabricated account).
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True,
                             on_delete=models.PROTECT, related_name="orders")
    # SHA-256 hash of the guest lookup token; the token itself is
    # derived (HMAC) and returned to the guest, never stored raw.
    guest_lookup_token_hash = models.CharField(max_length=64, blank=True,
                                               default="")
    # False when no ShippingRate is configured for the governorate:
    # shipping_fee is then 0 and total/deposit are PROVISIONAL (known
    # subtotal only) — a fee is never invented.
    shipping_fee_known = models.BooleanField(default=True)
    status = models.CharField(max_length=16, choices=OrderStatus.choices,
                              default=OrderStatus.PLACED)
    stock_state = models.CharField(max_length=16, choices=StockState.choices,
                                   default=StockState.NONE)
    is_wholesale = models.BooleanField(default=False)
    delivery_method = models.CharField(max_length=16,
                                       choices=DeliveryMethod.choices,
                                       default=DeliveryMethod.DELIVERY)
    # Shipping snapshot (empty for pickup)
    recipient_name = models.CharField(max_length=120, blank=True)
    phone = models.CharField(max_length=20, blank=True)
    governorate_name = models.CharField(max_length=80, blank=True)
    city_name = models.CharField(max_length=80, blank=True)
    # Delivery-area snapshot (Al-Dahshan areas): name copied at
    # checkout so later fee edits / deactivation / deletion of the
    # area row never rewrite a placed order. FK is SET_NULL for the
    # same reason; the name + shipping_fee are the record.
    delivery_area = models.ForeignKey(
        "shipping.DeliveryArea", null=True, blank=True,
        on_delete=models.SET_NULL, related_name="orders")
    delivery_area_name = models.CharField(max_length=120, blank=True)
    street = models.CharField(max_length=200, blank=True)
    building = models.CharField(max_length=60, blank=True)
    apartment = models.CharField(max_length=60, blank=True)
    landmark = models.CharField(max_length=200, blank=True)
    # Money (EGP, Decimal, server-computed)
    subtotal = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0"))
    # Shipping is shared (Ahmed 2026-12-16): the customer pays 60%
    # of the configured fee and the store absorbs 40%. shipping_fee
    # is the CUSTOMER share (the amount inside total/deposit);
    # shipping_store_share is the store's 40% snapshot, so the full
    # configured fee = shipping_fee + shipping_store_share.
    shipping_fee = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0"))
    shipping_store_share = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0"))
    total = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0"))
    # Deposit snapshot (50% of total incl. shipping), computed
    # server-side at checkout and never recomputed afterwards, so a
    # later price/shipping change can never rewrite an order's terms.
    deposit_amount = models.DecimalField(max_digits=12, decimal_places=2,
                                         default=Decimal("0"))
    remaining_amount = models.DecimalField(max_digits=12, decimal_places=2,
                                           default=Decimal("0"))
    deposit_status = models.CharField(
        max_length=24, choices=DepositStatus.choices,
        default=DepositStatus.PENDING)
    # «المحصّل فعليًا» (Ahmed 2026-12-13): actual EGP collected for
    # THIS order, entered by the owner in admin Orders. Dashboard
    # collected = SUM of these real entries (never assumed).
    collected_amount = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0"))
    collected_updated_at = models.DateTimeField(null=True, blank=True)
    collected_updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name="collected_updates")
    completion_decision = models.CharField(
        max_length=16, choices=CompletionDecision.choices, blank=True,
        default="")
    completion_decided_at = models.DateTimeField(null=True, blank=True)
    completion_decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name="completion_decisions")
    idempotency_key = models.CharField(max_length=80)
    customer_notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "idempotency_key"], name="uniq_order_idempotency"
            ),
            models.UniqueConstraint(
                fields=["phone", "idempotency_key"],
                condition=models.Q(user__isnull=True),
                name="uniq_guest_order_idempotency",
            )
        ]

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        if not self.number:
            self.number = f"HZ-{self.pk:08d}"
            Order.objects.filter(pk=self.pk).update(number=self.number)

    def __str__(self):
        return self.number or f"Order {self.pk}"


class OrderItem(TimeStampedModel):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, on_delete=models.PROTECT)
    variant = models.ForeignKey(ProductVariant, null=True, blank=True,
                                on_delete=models.PROTECT)
    sku_snapshot = models.CharField(max_length=64)
    name_snapshot = models.CharField(max_length=240)
    unit_price = models.DecimalField(max_digits=12, decimal_places=2)
    quantity = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    line_total = models.DecimalField(max_digits=12, decimal_places=2)

    class Meta:
        ordering = ["id"]
