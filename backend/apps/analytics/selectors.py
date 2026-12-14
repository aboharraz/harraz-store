"""Owner analytics selectors.

Definitions (see docs/ANALYTICS_DEFINITIONS.md — the code follows it):
- Gross order revenue: SUM(Order.total) over orders that are not
  CANCELLED, in the period. This is REVENUE, never labelled profit.
- Collected revenue: SUCCESS charge transactions minus SUCCESS
  refund transactions (money actually confirmed in the system).
- Gross profit is computed ONLY for order items whose product or
  variant has a cost_price, and is always reported together with
  cost coverage (share of item revenue that had cost data). Items
  without cost data are excluded, never estimated.
"""
from datetime import datetime, time

from django.db.models import Count, F, Sum
from django.utils import timezone

from apps.accounts.models import User
from apps.inventory.models import StockLevel
from apps.orders.models import Order, OrderItem, OrderStatus
from apps.payments.models import PaymentTransaction, TransactionStatus, TransactionType
from apps.shipping.models import Shipment


def _period(request):
    qs = Order.objects.exclude(status=OrderStatus.CANCELLED)
    date_from = request.query_params.get("from")
    date_to = request.query_params.get("to")
    from rest_framework.exceptions import ValidationError

    def _parse(raw, name):
        try:
            return datetime.fromisoformat(raw).date()
        except (TypeError, ValueError):
            raise ValidationError({name: "Use an ISO date (YYYY-MM-DD)."})

    if date_from:
        start = timezone.make_aware(datetime.combine(
            _parse(date_from, "from"), time.min))
        qs = qs.filter(created_at__gte=start)
    if date_to:
        end = timezone.make_aware(datetime.combine(
            _parse(date_to, "to"), time.max))
        qs = qs.filter(created_at__lte=end)
    return qs


def _money(value):
    return value if value is not None else 0


def overview(request) -> dict:
    orders = _period(request)
    totals = orders.aggregate(
        orders_count=Count("id"), gross_revenue=Sum("total"),
    )
    count = totals["orders_count"] or 0
    gross = _money(totals["gross_revenue"])
    charges = _money(PaymentTransaction.objects.filter(
        type=TransactionType.CHARGE, status=TransactionStatus.SUCCESS,
    ).aggregate(s=Sum("amount"))["s"])
    refunds = _money(PaymentTransaction.objects.filter(
        type=TransactionType.REFUND, status=TransactionStatus.SUCCESS,
    ).aggregate(s=Sum("amount"))["s"])
    split = {
        row["is_wholesale"]: {"orders": row["c"], "revenue": _money(row["s"])}
        for row in orders.values("is_wholesale").annotate(c=Count("id"), s=Sum("total"))
    }
    return {
        "orders_count": count,
        "gross_order_revenue_egp": gross,
        "average_order_value_egp": (gross / count) if count else 0,
        "collected_revenue_egp": charges - refunds,
        "refunds_total_egp": refunds,
        "retail": split.get(False, {"orders": 0, "revenue": 0}),
        "wholesale": split.get(True, {"orders": 0, "revenue": 0}),
        "orders_by_status": {
            row["status"]: row["c"]
            for row in Order.objects.values("status").annotate(c=Count("id"))
        },
    }


def profit(request) -> dict:
    items = OrderItem.objects.filter(
        order__in=_period(request)
    ).select_related("product", "variant")
    profit_total = 0
    costed_revenue = 0
    total_revenue = 0
    for item in items:
        total_revenue += item.line_total
        cost = None
        if item.variant is not None and item.variant.cost_price is not None:
            cost = item.variant.cost_price
        elif item.product.cost_price is not None:
            cost = item.product.cost_price
        if cost is not None:
            profit_total += (item.unit_price - cost) * item.quantity
            costed_revenue += item.line_total
    coverage = (costed_revenue / total_revenue * 100) if total_revenue else 0
    return {
        "gross_profit_on_costed_items_egp": profit_total,
        "cost_coverage_percent": round(float(coverage), 2),
        "note": (
            "Profit covers only items with a recorded cost price. "
            "It is NOT total business profit and excludes items "
            "without cost data, shipping costs, and overheads."
        ),
        "gross_margin_on_costed_items_percent": (
            round(float(profit_total / costed_revenue * 100), 2)
            if costed_revenue else 0
        ),
    }


def sales_over_time(request) -> dict:
    rows = (
        _period(request)
        .annotate(day=F("created_at__date"))
        .values("day")
        .annotate(orders=Count("id"), revenue=Sum("total"))
        .order_by("day")
    )
    return {"days": [
        {"date": str(r["day"]), "orders": r["orders"], "revenue": _money(r["revenue"])}
        for r in rows
    ]}


def top_products(request) -> dict:
    rows = (
        OrderItem.objects.filter(order__in=_period(request))
        .values("name_snapshot")
        .annotate(qty=Sum("quantity"), revenue=Sum("line_total"))
        .order_by("-qty")[:10]
    )
    return {"products": [
        {"name": r["name_snapshot"], "quantity": r["qty"],
         "revenue": _money(r["revenue"])} for r in rows
    ]}


def inventory_summary(request) -> dict:
    levels = StockLevel.objects.select_related("product", "variant").all()
    valuation = 0
    missing_cost = 0
    low = []
    for lvl in levels:
        cost = None
        if lvl.variant is not None and lvl.variant.cost_price is not None:
            cost = lvl.variant.cost_price
        elif lvl.product.cost_price is not None:
            cost = lvl.product.cost_price
        if cost is None:
            missing_cost += 1
        else:
            valuation += cost * lvl.quantity
        if lvl.is_low_stock:
            low.append({
                "product_sku": lvl.product.sku,
                "variant_sku": lvl.variant.sku if lvl.variant else None,
                "available": lvl.available,
                "threshold": lvl.low_stock_threshold,
            })
    return {
        "inventory_valuation_at_cost_egp": valuation,
        "stock_levels_without_cost_data": missing_cost,
        "low_stock": low,
    }


def customer_stats(request) -> dict:
    total_customers = User.objects.filter(role="CUSTOMER").count()
    wholesale = User.objects.filter(
        wholesale_status="approved", is_wholesale_approved=True
    ).count()
    repeat = (
        Order.objects.exclude(status=OrderStatus.CANCELLED)
        .values("user").annotate(c=Count("id")).filter(c__gte=2).count()
    )
    return {
        "total_customers": total_customers,
        "approved_wholesale_customers": wholesale,
        "repeat_customers": repeat,
    }


def operations_summary(request) -> dict:
    from apps.payments.models import PaymentAttempt

    attempts = {
        f"{r['method']}/{r['status']}": r["c"]
        for r in PaymentAttempt.objects.values("method", "status").annotate(c=Count("id"))
    }
    shipments = {
        r["status"]: r["c"]
        for r in Shipment.objects.values("status").annotate(c=Count("id"))
    }
    by_governorate = {
        r["governorate_name"]: r["c"]
        for r in _period(request).exclude(governorate_name="")
        .values("governorate_name").annotate(c=Count("id"))
    }
    return {
        "payment_attempts": attempts,
        "shipments_by_status": shipments,
        "orders_by_governorate": by_governorate,
    }
