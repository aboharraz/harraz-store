"""Atomic stock operations. Every function locks the StockLevel row
inside a transaction; quantities always come from server-side
callers (checkout, admin adjustments), never from client payloads.
"""
from django.core.exceptions import ValidationError
from django.db import transaction

from .models import MovementType, StockLevel, StockMovement, Warehouse


def default_warehouse() -> Warehouse:
    warehouse = Warehouse.objects.filter(is_default=True).first()
    if warehouse is None:
        warehouse, _ = Warehouse.objects.get_or_create(
            code="MAIN", defaults={"name": "Main warehouse", "is_default": True}
        )
    return warehouse


def get_or_create_level(*, product, variant=None, warehouse=None) -> StockLevel:
    warehouse = warehouse or default_warehouse()
    level, _ = StockLevel.objects.get_or_create(
        product=product, variant=variant, warehouse=warehouse
    )
    return level


def _locked_level(level_id: int) -> StockLevel:
    return StockLevel.objects.select_for_update().get(pk=level_id)


def _record(level, type_, qty_delta, reserved_delta, reason, reference, actor):
    return StockMovement.objects.create(
        stock_level=level, type=type_, quantity_delta=qty_delta,
        reserved_delta=reserved_delta, reason=reason,
        reference=reference, actor=actor,
    )


@transaction.atomic
def adjust_stock(*, actor, product, variant=None, warehouse=None,
                 delta: int, reason: str = "") -> StockLevel:
    """Manual stock in/out/adjustment by staff. Cannot go negative.

    Adjusting stock is an explicit opt-in to tracking: it enables
    Product.track_stock, so reserve/commit/release apply from then on.
    Products never adjusted stay untracked (confirm-on-order)."""
    if not product.track_stock:
        product.track_stock = True
        product.save(update_fields=["track_stock", "updated_at"])
    level = get_or_create_level(product=product, variant=variant, warehouse=warehouse)
    level = _locked_level(level.pk)
    if level.quantity + delta < level.reserved:
        raise ValidationError("Adjustment would make available stock negative.")
    level.quantity += delta
    level.save(update_fields=["quantity", "updated_at"])
    _record(level, MovementType.ADJUST if delta else MovementType.ADJUST,
            delta, 0, reason, "", actor)
    return level


@transaction.atomic
def reserve_stock(*, product, variant=None, warehouse=None, quantity: int,
                  reference: str = "") -> StockLevel | None:
    if not product.track_stock:
        return None  # untracked: availability confirmed manually
    if quantity <= 0:
        raise ValidationError("Reservation quantity must be positive.")
    level = get_or_create_level(product=product, variant=variant, warehouse=warehouse)
    level = _locked_level(level.pk)
    if level.available < quantity:
        raise ValidationError(
            f"Insufficient stock for {product.sku}: "
            f"{level.available} available, {quantity} requested."
        )
    level.reserved += quantity
    level.save(update_fields=["reserved", "updated_at"])
    _record(level, MovementType.RESERVE, 0, quantity, "", reference, None)
    return level


@transaction.atomic
def release_stock(*, product, variant=None, warehouse=None, quantity: int,
                  reference: str = "") -> StockLevel | None:
    if not product.track_stock:
        return None
    level = get_or_create_level(product=product, variant=variant, warehouse=warehouse)
    level = _locked_level(level.pk)
    release = min(quantity, level.reserved)
    level.reserved -= release
    level.save(update_fields=["reserved", "updated_at"])
    _record(level, MovementType.RELEASE, 0, -release, "", reference, None)
    return level


@transaction.atomic
def commit_stock(*, product, variant=None, warehouse=None, quantity: int,
                 reference: str = "") -> StockLevel | None:
    """Convert a reservation into a sale: quantity and reserved drop."""
    if not product.track_stock:
        return None
    level = get_or_create_level(product=product, variant=variant, warehouse=warehouse)
    level = _locked_level(level.pk)
    if level.reserved < quantity or level.quantity < quantity:
        raise ValidationError("Cannot commit more stock than reserved.")
    level.reserved -= quantity
    level.quantity -= quantity
    level.save(update_fields=["reserved", "quantity", "updated_at"])
    _record(level, MovementType.COMMIT, -quantity, -quantity, "", reference, None)
    return level
