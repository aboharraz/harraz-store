"""Server-side price resolution — the ONLY pricing authority.

Retail price: variant price override, else product base price.
Wholesale price applies when BOTH of these hold:
  - the quantity meets the product minimum wholesale quantity,
  - a wholesale price exists (variant first, else product).

OWNER RULE (Ahmed, final decision 2026-12-07 22:20 EET, superseding
the 22:19 both-conditions instruction and restoring the 22:18
decision): QUANTITY ALONE unlocks wholesale pricing for ANY customer.
An approved wholesale account is NOT a price-eligibility condition —
account approval remains an account-management feature elsewhere
(roles, wholesale applications, the IsWholesaleCustomer permission),
it simply does not gate prices. The quantity judged against the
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
    """Account classification helper — retained for account features.

    NOT used by price resolution since the owner's 2026-12-07 22:20
    decision: wholesale PRICE eligibility is quantity-only.
    """
    return bool(
        user
        and getattr(user, "is_authenticated", False)
        and user.role == "WHOLESALE_CUSTOMER"
        and user.is_wholesale_approved
    )


def resolve_unit_price(*, user, product: Product,
                       variant: ProductVariant | None = None,
                       quantity: int = 1) -> tuple[Decimal, bool]:
    """Return (unit_price, is_wholesale_price).

    ``user`` is accepted (and ignored for eligibility) so callers keep
    one stable signature; the wholesale price depends ONLY on the
    per-product aggregated quantity vs the product's own threshold.
    """
    if quantity >= product.min_wholesale_qty:
        if variant is not None and variant.wholesale_price is not None:
            return variant.wholesale_price, True
        if product.wholesale_price is not None:
            return product.wholesale_price, True
    if variant is not None and variant.price is not None:
        return variant.price, False
    return product.base_price, False
