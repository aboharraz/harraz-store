"""Admin insights computed from REAL orders + StoreEvent rows only.

Empty database => empty arrays and zeros, honestly. Nothing here is
estimated or fabricated: the funnel counts actual ingested events,
``tracking_since`` is the earliest stored event (null until the
storefront starts sending events), and order-based sections exclude
CANCELLED orders (same definition as the owner analytics).
"""
from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

from django.db.models import Avg, Count, Min, Sum
from django.utils import timezone

from apps.catalog.models import Product
from apps.orders.models import Order, OrderItem, OrderStatus

from .models import DeviceType, StoreEvent, StoreEventType, TrafficSource

_PRICE_BANDS = [
    (Decimal("0"), Decimal("100"), "0–99.99"),
    (Decimal("100"), Decimal("250"), "100–249.99"),
    (Decimal("250"), Decimal("500"), "250–499.99"),
    (Decimal("500"), Decimal("1000"), "500–999.99"),
    (Decimal("1000"), None, "1000+"),
]


def _money(value) -> str:
    amount = Decimal(str(value)) if value is not None else Decimal("0")
    return str(amount.quantize(Decimal("0.01")))


def _pct(part, whole):
    if not whole:
        return None
    return round(part / whole * 100, 2)


def _repeat_customers(orders_qs):
    """Customers with >1 order, identity resolved by phone OR email.

    Orders sharing a non-empty phone or a registered email are merged
    (union-find), so a guest order and a later registered order from
    the same phone count as one repeat customer. Heuristic: a shared
    family phone merges people — documented in ADMIN_API.md.
    """
    rows = list(orders_qs.values(
        "id", "phone", "recipient_name", "total", "created_at",
        "user__email"))
    parent = {row["id"]: row["id"] for row in rows}

    def find(node):
        while parent[node] != node:
            parent[node] = parent[parent[node]]
            node = parent[node]
        return node

    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    by_phone, by_email = {}, {}
    for row in rows:
        phone = (row["phone"] or "").strip()
        email = (row["user__email"] or "").strip().lower()
        if phone:
            if phone in by_phone:
                union(row["id"], by_phone[phone])
            else:
                by_phone[phone] = row["id"]
        if email:
            if email in by_email:
                union(row["id"], by_email[email])
            else:
                by_email[email] = row["id"]

    groups = defaultdict(list)
    for row in rows:
        groups[find(row["id"])].append(row)

    repeat = []
    for group in groups.values():
        if len(group) < 2:
            continue
        latest = max(group, key=lambda r: r["created_at"])
        repeat.append({
            "name": latest["recipient_name"] or "",
            "phone": next(
                (r["phone"] for r in group if r["phone"]), ""),
            "email": next(
                (r["user__email"] for r in group if r["user__email"]),
                None),
            "orders_count": len(group),
            "total_spent": _money(sum(r["total"] for r in group)),
            "last_order_at": latest["created_at"].isoformat(),
        })
    repeat.sort(key=lambda r: (-r["orders_count"], r["name"]))
    return repeat


def compute_insights(days=None) -> dict:
    now = timezone.now()
    since = now - timedelta(days=days) if days else None

    orders = Order.objects.exclude(status=OrderStatus.CANCELLED)
    items = OrderItem.objects.filter(order__in=orders)
    events = StoreEvent.objects.all()
    if since is not None:
        orders = orders.filter(created_at__gte=since)
        items = items.filter(order__created_at__gte=since)
        events = events.filter(created_at__gte=since)

    tracking_since = StoreEvent.objects.aggregate(
        first=Min("created_at"))["first"]

    # -- Top ordered products / categories -------------------------------
    top_product_rows = list(
        items.values("product_id")
        .annotate(quantity=Sum("quantity"), revenue=Sum("line_total"),
                  orders_count=Count("order", distinct=True))
        .order_by("-quantity", "-revenue")[:10])
    products_by_id = {
        p.pk: p for p in Product.objects.filter(
            pk__in=[r["product_id"] for r in top_product_rows])}
    top_ordered_products = [{
        "product_id": row["product_id"],
        "sku": (products_by_id[row["product_id"]].sku
                if row["product_id"] in products_by_id else None),
        "name": (products_by_id[row["product_id"]].name
                 if row["product_id"] in products_by_id else None),
        "quantity": row["quantity"] or 0,
        "revenue": _money(row["revenue"]),
        "orders_count": row["orders_count"],
    } for row in top_product_rows]

    top_ordered_categories = [{
        "category_id": row["product__category_id"],
        "slug": row["product__category__slug"],
        "name": row["product__category__name"],
        "name_ar": row["product__category__name_ar"],
        "quantity": row["quantity"] or 0,
        "revenue": _money(row["revenue"]),
        "orders_count": row["orders_count"],
    } for row in (
        items.values(
            "product__category_id", "product__category__slug",
            "product__category__name", "product__category__name_ar")
        .annotate(quantity=Sum("quantity"), revenue=Sum("line_total"),
                  orders_count=Count("order", distinct=True))
        .order_by("-quantity", "-revenue")[:10])]

    # -- Governorate distribution -----------------------------------------
    total_orders = orders.count()
    governorates = [{
        "governorate": row["governorate_name"],
        "orders": row["orders"],
        "revenue": _money(row["revenue"]),
        "share_pct": _pct(row["orders"], total_orders),
    } for row in (
        orders.exclude(governorate_name="")
        .values("governorate_name")
        .annotate(orders=Count("id"), revenue=Sum("total"))
        .order_by("-orders", "governorate_name"))]

    # -- Wholesale vs retail ------------------------------------------------
    split = {
        row["is_wholesale"]: row
        for row in orders.values("is_wholesale").annotate(
            orders=Count("id"), revenue=Sum("total"))}

    def _split_row(flag):
        row = split.get(flag, {"orders": 0, "revenue": None})
        return {
            "orders": row["orders"],
            "revenue": _money(row["revenue"]),
            "share_pct": _pct(row["orders"], total_orders),
        }

    # -- Price-band demand (ordered items by unit price) --------------------
    price_bands = []
    for low, high, label in _PRICE_BANDS:
        band_items = items.filter(unit_price__gte=low)
        if high is not None:
            band_items = band_items.filter(unit_price__lt=high)
        agg = band_items.aggregate(
            quantity=Sum("quantity"), revenue=Sum("line_total"),
            orders_count=Count("order", distinct=True))
        price_bands.append({
            "label": label,
            "min": _money(low),
            "max": _money(high) if high is not None else None,
            "items_quantity": agg["quantity"] or 0,
            "orders_count": agg["orders_count"],
            "revenue": _money(agg["revenue"]),
        })

    # -- Event funnel + event leaderboards ----------------------------------
    event_counts = {
        row["event_type"]: row["c"]
        for row in events.values("event_type").annotate(c=Count("id"))}
    page_views = event_counts.get(StoreEventType.PAGE_VIEW, 0)
    product_views = event_counts.get(StoreEventType.PRODUCT_VIEW, 0)
    add_to_cart = event_counts.get(StoreEventType.ADD_TO_CART, 0)
    checkout_start = event_counts.get(StoreEventType.CHECKOUT_START, 0)

    def _event_products(event_type, key):
        rows = list(
            events.filter(event_type=event_type, product__isnull=False)
            .values("product_id", "product__sku", "product__name")
            .annotate(c=Count("id")).order_by("-c", "product__name")[:10])
        return [{
            "product_id": row["product_id"],
            "sku": row["product__sku"],
            "name": row["product__name"],
            key: row["c"],
        } for row in rows]

    searches = events.filter(event_type=StoreEventType.SEARCH)
    top_searches = [{
        "search_term": row["search_term"],
        "searches": row["searches"],
        "avg_results_count": (
            round(row["avg_results"], 2)
            if row["avg_results"] is not None else None),
        "zero_result_searches": row["zero_results"],
    } for row in (
        searches.exclude(search_term="")
        .values("search_term")
        .annotate(
            searches=Count("id"),
            avg_results=Avg("results_count"),
            zero_results=Count("id", filter=_zero_results_q()))
        .order_by("-searches", "search_term")[:10])]

    zero_result_searches = [{
        "search_term": row["search_term"],
        "searches": row["searches"],
    } for row in (
        searches.filter(results_count=0).exclude(search_term="")
        .values("search_term").annotate(searches=Count("id"))
        .order_by("-searches", "search_term")[:10])]

    repeat = _repeat_customers(orders)

    # -- Traffic sources & devices (page views, real events only) -------
    # Rows recorded before this tracking existed carry "unknown" and
    # are reported as such — never back-filled with guesses.
    page_view_events = events.filter(event_type=StoreEventType.PAGE_VIEW)

    def _breakdown(field, choices):
        rows = {
            row[field]: row
            for row in page_view_events.values(field).annotate(
                views=Count("id"),
                sessions=Count("session_key_hash", distinct=True))}
        out = []
        for value, _label in choices:
            row = rows.get(value)
            if not row or not row["views"]:
                continue
            out.append({
                field: value,
                "views": row["views"],
                "sessions": row["sessions"],
                "share_pct": _pct(row["views"], page_views),
            })
        out.sort(key=lambda r: -r["views"])
        return out

    # Exact referring site first: rows with a referrer_domain are
    # grouped by that hostname (l.facebook.com, www.google.com…);
    # rows without one (direct, campaign tag, pre-tracking) keep
    # their bucket. Sessions are first-touch, so summing distinct
    # session counts across groups does not double-count.
    _merged = {}
    for row in page_view_events.values(
            "referrer_domain", "traffic_source").annotate(
            views=Count("id"),
            sessions=Count("session_key_hash", distinct=True)):
        key = row["referrer_domain"] or row["traffic_source"]
        entry = _merged.setdefault(key, {
            "traffic_source": key,
            "referrer_domain": row["referrer_domain"],
            "views": 0, "sessions": 0})
        entry["views"] += row["views"]
        entry["sessions"] += row["sessions"]
    traffic_sources = sorted(
        _merged.values(), key=lambda r: -r["views"])[:20]
    for entry in traffic_sources:
        entry["share_pct"] = _pct(entry["views"], page_views)
    devices = _breakdown("device_type", DeviceType.choices)

    return {
        "generated_at": now.isoformat(),
        "period_days": days,
        "tracking_since": (
            tracking_since.isoformat() if tracking_since else None),
        "has_tracking_data": tracking_since is not None,
        "top_ordered_products": top_ordered_products,
        "top_ordered_categories": top_ordered_categories,
        "governorate_distribution": governorates,
        "orders_without_governorate": orders.filter(
            governorate_name="").count(),
        "repeat_customers": repeat[:20],
        "repeat_customers_count": len(repeat),
        "wholesale_vs_retail": {
            "wholesale": _split_row(True),
            "retail": _split_row(False),
        },
        "price_band_demand": price_bands,
        "funnel": {
            "page_views": page_views,
            "product_views": product_views,
            "add_to_cart": add_to_cart,
            "checkout_start": checkout_start,
            "orders": total_orders,
            "product_view_rate_pct": _pct(product_views, page_views),
            "add_to_cart_rate_pct": _pct(add_to_cart, product_views),
            "checkout_start_rate_pct": _pct(checkout_start, add_to_cart),
            "order_rate_pct": _pct(total_orders, checkout_start),
        },
        "top_viewed_products": _event_products(
            StoreEventType.PRODUCT_VIEW, "views"),
        "top_searches": top_searches,
        "zero_result_searches": zero_result_searches,
        "top_cart_add_products": _event_products(
            StoreEventType.ADD_TO_CART, "adds"),
        "traffic_sources": traffic_sources,
        "devices": devices,
    }


def _zero_results_q():
    from django.db.models import Q

    return Q(results_count=0)
