from rest_framework import serializers

from apps.catalog.pricing import product_quantities, resolve_unit_price
from apps.customers.models import normalize_egyptian_phone

from .models import Cart, CartItem, Order, OrderItem


class CartItemSerializer(serializers.ModelSerializer):
    unit_price = serializers.SerializerMethodField()
    line_total = serializers.SerializerMethodField()
    product_name = serializers.CharField(source="product.name", read_only=True)
    variant_name = serializers.CharField(source="variant.name", read_only=True,
                                         default=None)

    class Meta:
        model = CartItem
        fields = [
            "id", "product", "product_name", "variant", "variant_name",
            "quantity", "unit_price", "line_total",
        ]

    def _price(self, obj):
        user = self.context["request"].user
        # Display pricing must match checkout: the wholesale threshold is
        # per product, so aggregate this product's quantity across all
        # cart items (its variants) before resolving the unit price.
        cache = getattr(self, "_qty_cache", None)
        if cache is None or cache[0] != obj.cart_id:
            totals = product_quantities(obj.cart.items.all())
            cache = (obj.cart_id, totals)
            self._qty_cache = cache
        price, _ = resolve_unit_price(
            user=user, product=obj.product, variant=obj.variant,
            quantity=cache[1].get(obj.product_id, obj.quantity),
        )
        return price

    def get_unit_price(self, obj):
        return self._price(obj)

    def get_line_total(self, obj):
        return self._price(obj) * obj.quantity


class CartSerializer(serializers.ModelSerializer):
    items = CartItemSerializer(many=True, read_only=True)

    class Meta:
        model = Cart
        fields = ["id", "items"]


class AddToCartSerializer(serializers.Serializer):
    product = serializers.IntegerField()
    variant = serializers.IntegerField(required=False, allow_null=True)
    quantity = serializers.IntegerField(min_value=1, max_value=1000)


class UpdateCartItemSerializer(serializers.Serializer):
    quantity = serializers.IntegerField(min_value=1, max_value=1000)


class CheckoutSerializer(serializers.Serializer):
    idempotency_key = serializers.CharField(max_length=80)
    delivery_method = serializers.ChoiceField(choices=["DELIVERY", "PICKUP"])
    address = serializers.IntegerField(required=False, allow_null=True)
    # Delivery area id ONLY — the fee is read from the area row
    # server-side; any client-sent fee/total field is ignored.
    delivery_area_id = serializers.IntegerField(
        required=False, allow_null=True, default=None)
    customer_notes = serializers.CharField(required=False, allow_blank=True,
                                           max_length=1000)


class OrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderItem
        fields = [
            "id", "product", "variant", "sku_snapshot", "name_snapshot",
            "unit_price", "quantity", "line_total",
        ]


class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    # Availability-before-deposit (Ahmed 2026-12-16): a PLACED order
    # is waiting for the store to confirm the items are available;
    # the deposit is only due after that confirmation (CONFIRMED+).
    availability_confirmed = serializers.SerializerMethodField()
    deposit_due_now = serializers.SerializerMethodField()
    # Online buyer invoice (2026-12-18): signed link path, issued to
    # whoever may already see this order (buyer at checkout/track,
    # staff in admin). The token itself is never stored.
    invoice_path = serializers.SerializerMethodField()

    def get_invoice_path(self, obj):
        # Local import: services imports serializers' neighbours;
        # keep module load order cycle-free.
        from .services import invoice_path
        return invoice_path(obj)

    def get_availability_confirmed(self, obj):
        return obj.status in ("CONFIRMED", "PREPARING", "SHIPPED",
                              "DELIVERED", "RETURNED")

    def get_deposit_due_now(self, obj):
        return (self.get_availability_confirmed(obj)
                and obj.deposit_status in ("PENDING", "REJECTED"))

    class Meta:
        model = Order
        fields = [
            "id", "number", "status", "stock_state", "is_wholesale", "items",
            "delivery_method", "recipient_name", "phone", "governorate_name",
            "city_name", "delivery_area", "delivery_area_name",
            "street", "building", "apartment", "landmark",
            "subtotal", "shipping_fee", "shipping_store_share",
            "shipping_fee_known", "total",
            "deposit_amount", "remaining_amount", "deposit_status",
            "availability_confirmed", "deposit_due_now", "invoice_path",
            "customer_notes",
            "created_at", "updated_at",
        ]


class TransitionSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=["CONFIRMED", "PREPARING", "SHIPPED", "DELIVERED",
                 "CANCELLED", "RETURNED"]
    )


class GuestCheckoutItemSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    variant_id = serializers.IntegerField(required=False, allow_null=True)
    quantity = serializers.IntegerField(min_value=1, max_value=1000)


class GuestCheckoutSerializer(serializers.Serializer):
    """Guest payload: no prices/totals accepted — server pricing only."""
    # Phone + this key returns the guest order and its lookup token
    # on retry, so the key must be unguessable (frontend: UUID).
    idempotency_key = serializers.CharField(min_length=16, max_length=80)
    recipient_name = serializers.CharField(max_length=120)
    phone = serializers.CharField(max_length=25)
    governorate_id = serializers.IntegerField()
    # Delivery area id ONLY (fee resolved server-side, never sent).
    delivery_area_id = serializers.IntegerField(
        required=False, allow_null=True, default=None)
    address = serializers.CharField(max_length=200)
    notes = serializers.CharField(required=False, allow_blank=True,
                                  max_length=1000, default="")
    items = GuestCheckoutItemSerializer(many=True)

    def validate_phone(self, value):
        normalized = normalize_egyptian_phone(value)
        if normalized is None:
            raise serializers.ValidationError(
                "Enter a valid Egyptian mobile number (e.g. 01012345678).")
        return normalized

    def validate_recipient_name(self, value):
        if not value.strip():
            raise serializers.ValidationError("Recipient name is required.")
        return value.strip()

    def validate_address(self, value):
        if not value.strip():
            raise serializers.ValidationError("Address is required.")
        return value.strip()

    def validate_items(self, value):
        if not 1 <= len(value) <= 50:
            raise serializers.ValidationError(
                "Between 1 and 50 item lines are required.")
        return value


class GuestTrackSerializer(serializers.Serializer):
    order_number = serializers.CharField(max_length=24)
    guest_lookup_token = serializers.CharField(max_length=128)
    phone = serializers.CharField(required=False, allow_blank=True,
                                  max_length=25, default="")


class InvoiceSerializer(OrderSerializer):
    """Buyer-facing online invoice: the order snapshot plus the
    money summary a buyer needs — paid so far and still due.
    Paid = owner-recorded collected amount when present, else the
    deposit once verified; never assumed before verification."""
    invoice_number = serializers.SerializerMethodField()
    amount_paid = serializers.SerializerMethodField()
    amount_due = serializers.SerializerMethodField()

    def _paid(self, obj):
        from decimal import Decimal
        if obj.collected_amount and obj.collected_amount > 0:
            return min(obj.collected_amount, obj.total)
        if obj.deposit_status == "FULLY_PAID":
            return obj.total
        if obj.deposit_status == "VERIFIED":
            return obj.deposit_amount
        return Decimal("0")

    def get_invoice_number(self, obj):
        return f"INV-{obj.number}"

    def get_amount_paid(self, obj):
        return str(self._paid(obj))

    def get_amount_due(self, obj):
        return str(obj.total - self._paid(obj))

    class Meta(OrderSerializer.Meta):
        fields = OrderSerializer.Meta.fields + [
            "invoice_number", "amount_paid", "amount_due",
            "collected_amount",
        ]
