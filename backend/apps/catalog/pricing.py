"""Server-side price resolution — the ONLY pricing authority.

Retail price: variant price override, else product base price.
Wholesale price applies when ALL of these hold:
  - the buyer is an APPROVED wholesale account
    (wholesale_status=approved and is_wholesale_approved),
  - the aggregated quantity of that product meets the product
    minimum wholesale quantity (MOQ, 30 for the current intake),
  - a wholesale price exists (variant first, else product).

OWNER RULE (Ahmed, 2026-12-12 08:20 EET, superseding open
registration): wholesale prices are never public and registration/
application is PENDING until owner/admin approval. Only an APPROVED
wholesale account (wholesale_status=approved AND
is_wholesale_approved, regardless of role — an approved OWNER
applicant included) gets wholesale pricing; pending/rejected/retail/
guest accounts are priced retail at any quantity. The quantity judged against the
threshold is the TOTAL quantity of that product across the cart (all
of its variants aggregated — see product_quantities); quantities of
different products never combine. Clients never submit prices; every
consumer of pricing calls this.
"""
from decimal import Decimal

from .models import Product, ProductVariant


def product_quantities(items) -> dict[int, int]:
    """Total quantity per product across a set of cart/order items.

    The wholesale threshold (``min_wholesale_qty``) is a property of the
    PRODUCT, and a product's variants are separate items — so the
    quantities of all variants of the same product aggregate toward
    that product's threshold. Different products are keyed separately
    and their quantities NEVER combine toward any threshold.
    """
    totals: dict[int, int] = {}
    for item in items:
        totals[item.product_id] = totals.get(item.product_id, 0) + item.quantity
    return totals


def is_wholesale_user(user) -> bool:
    """True only for an APPROVED wholesale account (status + flag,
    role-independent). Pending applicants resolve to retail."""
    return bool(
        user
        and getattr(user, "is_authenticated", False)
        and getattr(user, "is_active", True)
        and getattr(user, "wholesale_status", "none") == "approved"
        and user.is_wholesale_approved
    )


def resolve_unit_price(*, user, product: Product,
                       variant: ProductVariant | None = None,
                       quantity: int = 1) -> tuple[Decimal, bool]:
    """Return (unit_price, is_wholesale_price).

    Wholesale requires BOTH a wholesale account AND the aggregated
    per-product quantity at/above the product MOQ (2026-12-12 rule).
    Guests and retail accounts always resolve to the retail price,
    whatever the quantity.
    """
    if is_wholesale_user(user) and quantity >= product.min_wholesale_qty:
        if variant is not None and variant.wholesale_price is not None:
            return variant.wholesale_price, True
        if product.wholesale_price is not None:
            return product.wholesale_price, True
    if variant is not None and variant.price is not None:
        return variant.price, False
    return product.base_price, False
