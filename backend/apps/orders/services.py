"""Cart, checkout and order lifecycle services.

Checkout is the trust boundary of the whole system:
- prices come ONLY from apps.catalog.pricing (server-side),
- stock is reserved atomically per item (overselling impossible),
- the shipping fee comes ONLY from the owner-configured rate for
  the address governorate (no rate -> checkout is refused, never
  an invented fee),
- an idempotency key per user makes duplicate submissions return
  the original order instead of creating a second one.
"""
from decimal import ROUND_CEILING, Decimal

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction

from apps.catalog.models import ProductStatus
from apps.catalog.pricing import product_quantities, resolve_unit_price
from apps.inventory import services as stock
from apps.shipping.models import ShippingRate

from .models import Cart, CartItem, DeliveryMethod, Order, OrderItem, OrderStatus, StockState

ALLOWED_TRANSITIONS = {
    OrderStatus.PLACED: {OrderStatus.CONFIRMED, OrderStatus.CANCELLED},
    OrderStatus.CONFIRMED: {OrderStatus.PREPARING, OrderStatus.CANCELLED},
    OrderStatus.PREPARING: {OrderStatus.SHIPPED, OrderStatus.CANCELLED},
    OrderStatus.SHIPPED: {OrderStatus.DELIVERED, OrderStatus.RETURNED},
    OrderStatus.DELIVERED: {OrderStatus.RETURNED},
    OrderStatus.CANCELLED: set(),
    OrderStatus.RETURNED: set(),
}


def deposit_split_for(total: Decimal) -> tuple[Decimal, Decimal]:
    """The approved deposit rule, server-side: deposit = 50% of the
    complete order total (shipping included), rounded UP to the
    nearest piastre (0.01) — the exact Decimal equivalent of the
    frontend integer-piastre rule — and remaining = total − deposit,
    so deposit + remaining always equals the total exactly."""
    deposit = (total * Decimal("0.5")).quantize(
        Decimal("0.01"), rounding=ROUND_CEILING)
    return deposit, total - deposit


def get_or_create_cart(user) -> Cart:
    cart, _ = Cart.objects.get_or_create(user=user)
    return cart


@transaction.atomic
def add_to_cart(*, user, product, variant=None, quantity: int) -> CartItem:
    if quantity <= 0 or quantity > 1000:
        raise ValidationError("Quantity must be between 1 and 1000.")
    if product.status != ProductStatus.ACTIVE:
        raise ValidationError("Product is not available for purchase.")
    if variant is not None and variant.product_id != product.pk:
        raise ValidationError("Variant does not belong to this product.")
    cart = get_or_create_cart(user)
    item, created = CartItem.objects.get_or_create(
        cart=cart, product=product, variant=variant,
        defaults={"quantity": quantity},
    )
    if not created:
        if item.quantity + quantity > 1000:
            raise ValidationError("Quantity must be between 1 and 1000.")
        item.quantity += quantity
        item.save(update_fields=["quantity", "updated_at"])
    return item


@transaction.atomic
def checkout(*, user, idempotency_key: str, delivery_method: str,
             address=None, customer_notes: str = "") -> tuple[Order, bool]:
    """Returns (order, created). Duplicate keys return the original."""
    existing = Order.objects.filter(user=user,
                                    idempotency_key=idempotency_key).first()
    if existing is not None:
        return existing, False

    cart = get_or_create_cart(user)
    items = list(cart.items.select_related("product", "variant").all())
    if not items:
        raise ValidationError("Cart is empty.")

    if delivery_method == DeliveryMethod.DELIVERY:
        if address is None:
            raise ValidationError("A shipping address is required for delivery.")
        if address.user_id != user.pk:
            raise PermissionDenied("Address does not belong to this customer.")
        rate = ShippingRate.objects.filter(
            governorate_id=address.governorate_id, is_active=True
        ).first()
        if rate is None:
            raise ValidationError(
                "Delivery is not configured for this governorate yet. "
                "Choose pickup or contact the store."
            )
        shipping_fee = rate.fee
    else:
        shipping_fee = Decimal("0")

    # Wholesale thresholds are per PRODUCT: aggregate the quantity of
    # every item of the same product (its variants are separate items)
    # before resolving prices. Different products never combine.
    qty_by_product = product_quantities(items)
    subtotal = Decimal("0")
    priced_items = []
    any_wholesale = False
    for item in items:
        if item.product.status != ProductStatus.ACTIVE:
            raise ValidationError(f"{item.product.name} is no longer available.")
        unit_price, wholesale = resolve_unit_price(
            user=user, product=item.product, variant=item.variant,
            quantity=qty_by_product[item.product_id],
        )
        any_wholesale = any_wholesale or wholesale
        line_total = unit_price * item.quantity
        subtotal += line_total
        priced_items.append((item, unit_price, line_total))

    order_total = subtotal + shipping_fee
    deposit_amount, remaining_amount = deposit_split_for(order_total)
    order = Order.objects.create(
        user=user,
        delivery_method=delivery_method,
        recipient_name=address.recipient_name if address else "",
        phone=address.phone if address else "",
        governorate_name=address.governorate.name if address else "",
        city_name=(address.city.name
                   if address and address.city_id else ""),
        street=address.street if address else "",
        building=address.building if address else "",
        apartment=address.apartment if address else "",
        landmark=address.landmark if address else "",
        subtotal=subtotal,
        shipping_fee=shipping_fee,
        total=order_total,
        deposit_amount=deposit_amount,
        remaining_amount=remaining_amount,
        is_wholesale=any_wholesale,
        idempotency_key=idempotency_key,
        customer_notes=customer_notes,
        stock_state=StockState.RESERVED,
    )
    for item, unit_price, line_total in priced_items:
        OrderItem.objects.create(
            order=order, product=item.product, variant=item.variant,
            sku_snapshot=item.variant.sku if item.variant else item.product.sku,
            name_snapshot=(
                f"{item.product.name} — {item.variant.name}"
                if item.variant else item.product.name
            ),
            unit_price=unit_price, quantity=item.quantity,
            line_total=line_total,
        )
        # Atomic reservation; raises ValidationError on insufficient
        # stock, which rolls back the whole checkout transaction.
        stock.reserve_stock(
            product=item.product, variant=item.variant,
            quantity=item.quantity, reference=order.number,
        )
    cart.items.all().delete()
    return order, True


@transaction.atomic
def transition_order(*, actor, order: Order, new_status: str) -> Order:
    order = Order.objects.select_for_update().get(pk=order.pk)
    if new_status not in OrderStatus.values:
        raise ValidationError(f"Unknown order status: {new_status}")
    if new_status not in ALLOWED_TRANSITIONS[order.status]:
        raise ValidationError(
            f"Cannot move order from {order.status} to {new_status}."
        )
    is_staff = actor.role in ("STAFF", "ADMINISTRATOR", "OWNER")
    if not is_staff:
        # Customers may only cancel their own PLACED order.
        if not (actor.pk == order.user_id
                and new_status == OrderStatus.CANCELLED
                and order.status == OrderStatus.PLACED):
            raise PermissionDenied("Customers cannot perform this transition.")

    if new_status == OrderStatus.CONFIRMED and order.stock_state == StockState.RESERVED:
        for item in order.items.all():
            stock.commit_stock(product=item.product, variant=item.variant,
                               quantity=item.quantity, reference=order.number)
        order.stock_state = StockState.COMMITTED
    elif new_status == OrderStatus.CANCELLED:
        if order.stock_state == StockState.RESERVED:
            for item in order.items.all():
                stock.release_stock(product=item.product, variant=item.variant,
                                    quantity=item.quantity, reference=order.number)
            order.stock_state = StockState.RELEASED
        elif order.stock_state == StockState.COMMITTED:
            for item in order.items.all():
                stock.adjust_stock(actor=actor, product=item.product,
                                   variant=item.variant, delta=item.quantity,
                                   reason=f"Restock from cancelled {order.number}")
            order.stock_state = StockState.RESTOCKED
    order.status = new_status
    order.save(update_fields=["status", "stock_state", "updated_at"])
    return order
