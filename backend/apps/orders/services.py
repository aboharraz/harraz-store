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
import hashlib
import hmac
from datetime import timedelta
from decimal import ROUND_CEILING, ROUND_HALF_UP, Decimal

from django.conf import settings
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from apps.audit.services import record_audit
from apps.catalog.models import Product, ProductStatus, ProductVariant
from apps.catalog.pricing import product_quantities, resolve_unit_price
from apps.customers.models import normalize_egyptian_phone
from apps.inventory import services as stock
from apps.shipping.models import DeliveryArea, Governorate, ShippingRate

from .models import (
    Cart, CartItem, CompletionDecision, DeliveryMethod, DepositStatus,
    Order, OrderItem, OrderStatus, StockState,
)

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


# Owner decisions 2026-12-16: shipping shared 40% store / 60%
# customer; change-of-mind returns deduct 10% of the item price
# (defect / non-conformity returns are never deducted).
SHIPPING_CUSTOMER_PERCENT = Decimal("60")
SHIPPING_STORE_PERCENT = Decimal("40")
RETURN_DEDUCTION_PERCENT = Decimal("10")


def shipping_split_for(full_fee: Decimal) -> tuple[Decimal, Decimal]:
    """(customer_share, store_share) for a configured shipping fee.

    Customer share = 60% rounded UP to the piastre; store share is
    the remainder, so the two always sum to the full fee exactly.
    Only the customer share enters the order total and deposit.
    """
    if full_fee <= 0:
        return Decimal("0"), Decimal("0")
    customer = (full_fee * SHIPPING_CUSTOMER_PERCENT / Decimal("100")).quantize(
        Decimal("0.01"), rounding=ROUND_CEILING)
    return customer, full_fee - customer


def return_refund_for(item_amount: Decimal, *, defective: bool = False) -> tuple[Decimal, Decimal]:
    """(refund, deduction) for a returned item amount.

    Change-of-mind: 10% of the item price is deducted (Ahmed
    2026-12-16). Defective / non-conforming items: full refund, no
    deduction and no return-shipping cost to the customer.
    """
    if item_amount <= 0 or defective:
        return max(item_amount, Decimal("0")), Decimal("0")
    deduction = (item_amount * RETURN_DEDUCTION_PERCENT / Decimal("100")).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP)
    return item_amount - deduction, deduction


def resolve_shipping_fee(governorate, delivery_area_id=None):
    """Server-side shipping fee: (fee, fee_known, area_or_None).

    Precedence (Al-Dahshan areas, 2026-12-13):
    1. A chosen delivery area — validated to belong to the governorate
       and be active; the fee is the area row's fee, NEVER a
       client-supplied amount (no fee field is even accepted).
    2. Governorate with active areas but no area chosen and no
       governorate rate: refused — the customer must pick their area
       so the real fee is known before confirming. (A configured
       governorate rate stays a legacy fallback for API clients that
       predate areas; the storefront always asks for the area.)
    3. The owner-configured governorate ShippingRate, if active.
    4. Otherwise unknown: fee 0 + fee_known=False — «رسوم الشحن
       تُؤكد على واتساب», total/deposit are on the known amount only.
       A fee is never invented.
    """
    if delivery_area_id is not None:
        area = DeliveryArea.objects.filter(
            pk=delivery_area_id, governorate=governorate,
            is_active=True).first()
        if area is None:
            raise ValidationError(
                "delivery_area_id: Unknown delivery area for this "
                "governorate.")
        return area.fee, True, area
    rate = ShippingRate.objects.filter(
        governorate=governorate, is_active=True).first()
    if rate is not None:
        return rate.fee, True, None
    if DeliveryArea.objects.filter(
            governorate=governorate, is_active=True).exists():
        raise ValidationError(
            "delivery_area_id: Choose your delivery area so the "
            "shipping fee is known before confirming.")
    return Decimal("0"), False, None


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


def checkout(*, user, idempotency_key: str, delivery_method: str,
             address=None, customer_notes: str = "",
             delivery_area_id=None) -> tuple[Order, bool]:
    """Idempotent checkout; a concurrent duplicate that loses the
    unique-constraint race returns the winner's order, not a 500."""
    try:
        return _checkout_atomic(
            user=user, idempotency_key=idempotency_key,
            delivery_method=delivery_method, address=address,
            customer_notes=customer_notes,
            delivery_area_id=delivery_area_id)
    except IntegrityError:
        existing = Order.objects.filter(
            user=user, idempotency_key=idempotency_key).first()
        if existing is None:
            raise
        return existing, False


@transaction.atomic
def _checkout_atomic(*, user, idempotency_key: str, delivery_method: str,
             address=None, customer_notes: str = "",
             delivery_area_id=None) -> tuple[Order, bool]:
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
        # Area fee / governorate rate / honest unknown — see
        # resolve_shipping_fee. Unknown no longer refuses checkout:
        # the fee is confirmed on WhatsApp (shipping_fee_known=False),
        # exactly like guest checkout.
        full_shipping_fee, shipping_fee_known, delivery_area = \
            resolve_shipping_fee(address.governorate, delivery_area_id)
    else:
        full_shipping_fee, shipping_fee_known, delivery_area = \
            Decimal("0"), True, None
    # 40/60 split: only the customer's 60% enters total/deposit.
    shipping_fee, shipping_store_share = shipping_split_for(full_shipping_fee)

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
        delivery_area=delivery_area,
        delivery_area_name=delivery_area.name_ar if delivery_area else "",
        shipping_fee_known=shipping_fee_known,
        street=address.street if address else "",
        building=address.building if address else "",
        apartment=address.apartment if address else "",
        landmark=address.landmark if address else "",
        subtotal=subtotal,
        shipping_fee=shipping_fee,
        shipping_store_share=shipping_store_share,
        total=order_total,
        deposit_amount=deposit_amount,
        remaining_amount=remaining_amount,
        is_wholesale=any_wholesale,
        idempotency_key=idempotency_key,
        customer_notes=customer_notes,
        # Untracked products hold no reservation: stock_state NONE and
        # availability is confirmed manually. Mixed carts reserve only
        # their tracked lines (state RESERVED).
        stock_state=(StockState.RESERVED
                     if any(i.product.track_stock for i, _, _ in priced_items)
                     else StockState.NONE),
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
        # Atomic reservation (tracked products only; inventory service
        # also gates); raises ValidationError on insufficient stock,
        # which rolls back the whole checkout transaction.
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

    tracked_items = [i for i in order.items.select_related("product").all()
                     if i.product.track_stock]
    if new_status == OrderStatus.CONFIRMED and order.stock_state == StockState.RESERVED:
        for item in tracked_items:
            stock.commit_stock(product=item.product, variant=item.variant,
                               quantity=item.quantity, reference=order.number)
        order.stock_state = StockState.COMMITTED
    elif new_status == OrderStatus.CANCELLED:
        if order.stock_state == StockState.RESERVED:
            for item in tracked_items:
                stock.release_stock(product=item.product, variant=item.variant,
                                    quantity=item.quantity, reference=order.number)
            order.stock_state = StockState.RELEASED
        elif order.stock_state == StockState.COMMITTED:
            for item in tracked_items:
                stock.adjust_stock(actor=actor, product=item.product,
                                   variant=item.variant, delta=item.quantity,
                                   reason=f"Restock from cancelled {order.number}")
            order.stock_state = StockState.RESTOCKED
    order.status = new_status
    order.save(update_fields=["status", "stock_state", "updated_at"])
    return order


# ---------------------------------------------------------------------------
# Persistent guest checkout + guest tracking
# ---------------------------------------------------------------------------

def derive_guest_lookup_token(order: Order) -> str:
    """Deterministic HMAC token for a guest order. Only its SHA-256
    hash is stored; the token is re-derived on idempotent retry, so
    the guest never loses it to a dropped first response. Rotating
    SECRET_KEY invalidates outstanding tokens (documented tradeoff)."""
    msg = f"guest-order:{order.pk}:{order.phone}:{order.idempotency_key}"
    return hmac.new(settings.SECRET_KEY.encode(), msg.encode(),
                    hashlib.sha256).hexdigest()


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


# ---------------------------------------------------------------------------
# Online buyer invoice (Ahmed 2026-12-18)
# ---------------------------------------------------------------------------

def derive_invoice_token(order: Order) -> str:
    """Deterministic HMAC token for the buyer's online invoice link.

    Same pattern as the guest lookup token: nothing raw is stored,
    the link can be re-issued any time (checkout, WhatsApp, admin),
    and guessing it requires SECRET_KEY. Rotating SECRET_KEY
    invalidates outstanding invoice links (documented tradeoff).
    """
    msg = f"invoice:{order.pk}:{order.number}:{order.idempotency_key}"
    return hmac.new(settings.SECRET_KEY.encode(), msg.encode(),
                    hashlib.sha256).hexdigest()


def invoice_path(order: Order) -> str:
    return f"/invoice/{order.number}/{derive_invoice_token(order)}"


def get_invoice_order(*, order_number: str, token: str) -> Order | None:
    """Token-authenticated invoice lookup. Generic None on any
    mismatch (unknown number, wrong token) — no oracle."""
    order = Order.objects.filter(
        number=order_number.strip()).prefetch_related("items").first()
    if order is None:
        return None
    if not hmac.compare_digest(derive_invoice_token(order),
                               (token or "").strip()):
        return None
    return order


class GuestOrderLimit(ValidationError):
    """A guest order hit one of the anti-hoarding limits (finding 4).

    Carries ``limit`` so the storefront can answer with an actionable
    message instead of the generic "request could not be processed".
    """

    def __init__(self, message: str, limit: str):
        super().__init__(message)
        self.limit = limit


def guest_checkout(*, idempotency_key: str, recipient_name: str, phone: str,
                   governorate_id: int, address: str, notes: str = "",
                   items: list[dict],
                   delivery_area_id=None) -> tuple[Order, bool, str]:
    """Returns (order, created, guest_lookup_token)."""
    normalized = normalize_egyptian_phone(phone)
    if normalized is None:
        raise ValidationError(
            "Enter a valid Egyptian mobile number (e.g. 01012345678).")
    try:
        order, created = _guest_checkout_atomic(
            idempotency_key=idempotency_key, recipient_name=recipient_name,
            phone=normalized, governorate_id=governorate_id,
            address=address, notes=notes, items=items,
            delivery_area_id=delivery_area_id)
    except IntegrityError:
        existing = Order.objects.filter(
            user__isnull=True, phone=normalized,
            idempotency_key=idempotency_key).first()
        if existing is None:
            raise
        order, created = existing, False
    return order, created, derive_guest_lookup_token(order)


@transaction.atomic
def _guest_checkout_atomic(*, idempotency_key, recipient_name, phone,
                           governorate_id, address, notes, items,
                           delivery_area_id=None):
    existing = Order.objects.filter(
        user__isnull=True, phone=phone,
        idempotency_key=idempotency_key).first()
    if existing is not None:
        return existing, False
    if not items or len(items) > 50:
        raise ValidationError("Between 1 and 50 item lines are required.")
    max_line = settings.GUEST_MAX_UNITS_PER_LINE
    max_order = settings.GUEST_MAX_UNITS_PER_ORDER
    # Duplicate lines of the same product/variant aggregate toward
    # the per-line cap (splitting 20 into 10+10 must not bypass it).
    per_line: dict = {}
    for i in items:
        key = (i["product_id"], i.get("variant_id"))
        per_line[key] = per_line.get(key, 0) + i["quantity"]
    if any(qty > max_line for qty in per_line.values()):
        raise GuestOrderLimit(
            f"Guest orders allow at most {max_line} units per item. "
            "Sign in or contact the store for larger orders.",
            limit="units_per_line")
    if sum(i["quantity"] for i in items) > max_order:
        raise GuestOrderLimit(
            f"Guest orders allow at most {max_order} units in total. "
            "Sign in or contact the store for larger orders.",
            limit="units_per_order")
    # Untracked products hold no reservation (stock_state NONE) but a
    # PLACED guest order is still an open commitment awaiting the
    # store's availability decision — it counts toward the cap too,
    # otherwise the anti-hoarding limit is bypassed by the whole
    # untracked catalogue (audit 2026-12-16).
    open_orders = Order.objects.filter(
        user__isnull=True, phone=phone, status=OrderStatus.PLACED,
        deposit_status__in=(DepositStatus.PENDING, DepositStatus.REJECTED),
    ).count()
    if open_orders >= settings.GUEST_MAX_OPEN_ORDERS_PER_PHONE:
        raise GuestOrderLimit(
            "You already have open orders waiting for the deposit. "
            "Complete or cancel them before placing a new one.",
            limit="open_orders")
    governorate = Governorate.objects.filter(
        pk=governorate_id, is_active=True).first()
    if governorate is None:
        raise ValidationError("Unknown governorate.")
    products = {p.pk: p for p in Product.objects.filter(
        pk__in=[i["product_id"] for i in items])}
    variant_ids = [i["variant_id"] for i in items if i.get("variant_id")]
    variants = {v.pk: v for v in ProductVariant.objects.filter(
        pk__in=variant_ids)}
    priced = []
    subtotal = Decimal("0")
    for line in items:
        quantity = line["quantity"]
        if not 1 <= quantity <= 1000:
            raise ValidationError("Quantity must be between 1 and 1000.")
        product = products.get(line["product_id"])
        if product is None or product.status != ProductStatus.ACTIVE:
            raise ValidationError("A product is not available for purchase.")
        variant = None
        if line.get("variant_id"):
            variant = variants.get(line["variant_id"])
            if variant is None or variant.product_id != product.pk:
                raise ValidationError(
                    "Variant does not belong to this product.")
        # Guests are ALWAYS retail, at any quantity (user=None can
        # never be an approved wholesale account).
        unit_price, wholesale = resolve_unit_price(
            user=None, product=product, variant=variant, quantity=quantity)
        assert not wholesale
        line_total = unit_price * quantity
        subtotal += line_total
        priced.append((product, variant, quantity, unit_price, line_total))
    full_shipping_fee, shipping_fee_known, delivery_area = \
        resolve_shipping_fee(governorate, delivery_area_id)
    shipping_fee, shipping_store_share = shipping_split_for(full_shipping_fee)
    total = subtotal + shipping_fee
    deposit_amount, remaining_amount = deposit_split_for(total)
    order = Order.objects.create(
        user=None, delivery_method=DeliveryMethod.DELIVERY,
        recipient_name=recipient_name.strip(), phone=phone,
        governorate_name=governorate.name, street=address.strip(),
        delivery_area=delivery_area,
        delivery_area_name=delivery_area.name_ar if delivery_area else "",
        subtotal=subtotal, shipping_fee=shipping_fee,
        shipping_store_share=shipping_store_share, total=total,
        shipping_fee_known=shipping_fee_known,
        deposit_amount=deposit_amount, remaining_amount=remaining_amount,
        is_wholesale=False, idempotency_key=idempotency_key,
        customer_notes=notes,
        stock_state=(StockState.RESERVED
                     if any(p.track_stock for p, *_ in priced)
                     else StockState.NONE),
    )
    order.guest_lookup_token_hash = _token_hash(
        derive_guest_lookup_token(order))
    order.save(update_fields=["guest_lookup_token_hash", "updated_at"])
    for product, variant, quantity, unit_price, line_total in priced:
        OrderItem.objects.create(
            order=order, product=product, variant=variant,
            sku_snapshot=variant.sku if variant else product.sku,
            name_snapshot=(f"{product.name} — {variant.name}"
                           if variant else product.name),
            unit_price=unit_price, quantity=quantity, line_total=line_total)
        stock.reserve_stock(product=product, variant=variant,
                            quantity=quantity, reference=order.number)
    return order, True


def get_guest_order(*, order_number: str, guest_lookup_token: str,
                    phone: str = "") -> Order | None:
    """Token-authenticated guest tracking lookup. Generic None on any
    mismatch (unknown number, wrong token, wrong phone) — no oracle."""
    order = Order.objects.filter(
        number=order_number.strip(), user__isnull=True).prefetch_related(
        "items").first()
    if order is None or not order.guest_lookup_token_hash:
        return None
    if not hmac.compare_digest(order.guest_lookup_token_hash,
                               _token_hash(guest_lookup_token.strip())):
        return None
    if phone:
        normalized = normalize_egyptian_phone(phone)
        if normalized is None or normalized != order.phone:
            return None
    return order


# ---------------------------------------------------------------------------
# Reservation expiry
# ---------------------------------------------------------------------------

def expire_reservations(*, hours: int | None = None, dry_run: bool = False,
                        now=None) -> list[str]:
    """Cancel PLACED orders still holding a reservation past the
    expiry window, releasing tracked stock. Idempotent (cancelled
    orders no longer match). Orders with a verified/fully-paid
    deposit or evidence under review are NEVER auto-cancelled.
    Returns expired order numbers. Schedule via the
    expire_reservations management command (external cron)."""
    if hours is None:
        hours = settings.ORDER_RESERVATION_EXPIRY_HOURS
        # Guest orders use the shorter window (never longer than hours).
        guest_hours = min(settings.GUEST_RESERVATION_EXPIRY_HOURS, hours)
    else:
        guest_hours = hours
    current = now or timezone.now()
    cutoff = current - timedelta(hours=hours)
    guest_cutoff = current - timedelta(hours=guest_hours)
    # NOTE (audit 2026-12-16): expiring untracked (NONE) PLACED orders
    # too was prepared but deliberately NOT shipped — auto-cancelling
    # an undecided availability order is an owner decision, and the
    # expiry command is not scheduled yet.
    candidate_ids = list(Order.objects.filter(
        status=OrderStatus.PLACED, stock_state=StockState.RESERVED,
        deposit_status__in=(DepositStatus.PENDING, DepositStatus.REJECTED),
    ).filter(
        Q(created_at__lt=cutoff)
        | Q(user__isnull=True, created_at__lt=guest_cutoff)
    ).values_list("pk", flat=True))
    expired = []
    for pk in candidate_ids:
        with transaction.atomic():
            order = Order.objects.select_for_update().get(pk=pk)
            if not (order.status == OrderStatus.PLACED
                    and order.stock_state == StockState.RESERVED
                    and order.created_at < (
                        guest_cutoff if order.user_id is None else cutoff)
                    and order.deposit_status in (
                        DepositStatus.PENDING, DepositStatus.REJECTED)):
                continue
            if dry_run:
                expired.append(order.number)
                continue
            for item in order.items.select_related("product").all():
                if item.product.track_stock:
                    stock.release_stock(
                        product=item.product, variant=item.variant,
                        quantity=item.quantity, reference=order.number)
            order.status = OrderStatus.CANCELLED
            order.stock_state = StockState.RELEASED
            order.save(update_fields=["status", "stock_state", "updated_at"])
            record_audit(action="ORDER_RESERVATION_EXPIRED",
                         target_type="Order", target_id=order.pk,
                         metadata={"number": order.number, "hours": hours})
            expired.append(order.number)
    return expired


@transaction.atomic
def decide_order_completion(*, actor, order: Order, completed: bool) -> Order:
    """Owner ✓/✗ in «إتمام الطلبات» (Ahmed 2026-12-13).

    Exactly-once: only a PLACED order with no prior decision can be
    decided; a second click (or a race) is refused, so stock is
    committed/released exactly once via transition_order. ✓ confirms
    the order (CONFIRMED, reservation committed); ✗ cancels it
    (reservation released, excluded from revenue/deposit KPIs).
    Result + timestamp + decider are stored on the order (history)."""
    if actor.role not in ("STAFF", "ADMINISTRATOR", "OWNER"):
        raise PermissionDenied("Only staff can decide order completion.")
    locked = Order.objects.select_for_update().get(pk=order.pk)
    if locked.completion_decision or locked.status != OrderStatus.PLACED:
        raise ValidationError("This order was already decided.")
    result = transition_order(
        actor=actor, order=locked,
        new_status=(OrderStatus.CONFIRMED if completed
                    else OrderStatus.CANCELLED))
    result.completion_decision = (
        CompletionDecision.COMPLETED if completed
        else CompletionDecision.NOT_COMPLETED)
    result.completion_decided_at = timezone.now()
    result.completion_decided_by = actor
    result.save(update_fields=[
        "completion_decision", "completion_decided_at",
        "completion_decided_by", "updated_at"])
    return result
