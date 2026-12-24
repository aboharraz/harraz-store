"""Staff/owner admin data APIs for the store-admin rebuild.

Every endpoint here requires IsStaffRole (STAFF / ADMINISTRATOR /
OWNER). Cost and wholesale prices are exposed ONLY through these
staff-gated endpoints (and the pre-existing staff catalog write
serializers) — never in public/retail JSON.

Money is serialized as exact decimal strings ("123.45"), counts as
integers, timestamps as ISO-8601. List endpoints use DRF page-number
pagination: ?page=&page_size= (default 50, max 200) returning
{count, next, previous, results}.
"""
import csv
from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.db.models import (
    Count, F, Max, OuterRef, Q, Subquery, Sum,
)
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import Role, User, WholesaleStatus
from apps.accounts.permissions import IsOwnerOrAdministrator, IsStaffRole
from apps.audit.models import AuditLog
from apps.audit.services import record_audit
from apps.catalog.models import (
    Brand, Category, Product, ProductStatus, QualityClass,
)
from apps.customers.models import normalize_egyptian_phone
from apps.inventory.models import StockLevel
from apps.orders.models import DepositStatus, Order, OrderStatus
from apps.orders.services import decide_order_completion, transition_order
from apps.payments.models import (
    PaymentTransaction, TransactionStatus, TransactionType,
)
from apps.shipping.models import DeliveryArea, Governorate, ShippingRate

from .insights import compute_insights


class AdminPagination(PageNumberPagination):
    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 200


class _StaffView(APIView):
    permission_classes = [IsStaffRole]


class _OwnerAdminView(APIView):
    """Money-affecting writes: OWNER / ADMINISTRATOR only."""
    permission_classes = [IsOwnerOrAdministrator]


class _StaffReadOwnerWriteView(APIView):
    """STAFF may read; only OWNER / ADMINISTRATOR may write."""

    def get_permissions(self):
        cls = (IsStaffRole if self.request.method in ("GET", "HEAD", "OPTIONS")
               else IsOwnerOrAdministrator)
        return [cls()]


def _money(value) -> str:
    amount = Decimal(str(value)) if value is not None else Decimal("0")
    return str(amount.quantize(Decimal("0.01")))


def _iso(value):
    return value.isoformat() if value is not None else None


def _paginated(request, queryset, serialize):
    paginator = AdminPagination()
    page = paginator.paginate_queryset(queryset, request)
    return paginator.get_paginated_response([serialize(obj) for obj in page])


def _ordering(request, whitelist: dict, default: str) -> str:
    raw = request.query_params.get("ordering", default)
    if raw not in whitelist:
        raise ValidationError(
            {"ordering": f"Allowed values: {', '.join(sorted(whitelist))}."})
    return whitelist[raw]


def _bool_param(request, *names):
    for name in names:
        raw = request.query_params.get(name)
        if raw is not None:
            lowered = raw.strip().lower()
            if lowered in ("true", "1", "yes"):
                return True
            if lowered in ("false", "0", "no"):
                return False
            raise ValidationError({name: "Must be true or false."})
    return None


def _reject_unknown(data, allowed: set):
    if not isinstance(data, dict):
        raise ValidationError({"detail": "A JSON object is required."})
    unknown = sorted(set(data.keys()) - allowed)
    if unknown:
        raise ValidationError({field: "Unknown field." for field in unknown})


# ---------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------

class AdminDashboardView(_StaffView):
    """GET /api/v1/admin/dashboard/ — headline KPIs, real data only."""

    def get(self, request):
        now = timezone.now()
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        orders = Order.objects.all()
        live_orders = orders.exclude(status=OrderStatus.CANCELLED)

        by_status = {value: 0 for value in OrderStatus.values}
        for row in orders.values("status").annotate(c=Count("id")):
            by_status[row["status"]] = row["c"]

        charges = PaymentTransaction.objects.filter(
            type=TransactionType.CHARGE,
            status=TransactionStatus.SUCCESS).aggregate(s=Sum("amount"))["s"]
        refunds = PaymentTransaction.objects.filter(
            type=TransactionType.REFUND,
            status=TransactionStatus.SUCCESS).aggregate(s=Sum("amount"))["s"]
        deposit_pending = live_orders.filter(deposit_status__in=(
            DepositStatus.PENDING, DepositStatus.EVIDENCE_SUBMITTED,
            DepositStatus.REJECTED)).aggregate(s=Sum("deposit_amount"))["s"]
        deposit_collected = live_orders.filter(deposit_status__in=(
            DepositStatus.VERIFIED, DepositStatus.FULLY_PAID),
        ).aggregate(s=Sum("deposit_amount"))["s"]

        product_counts = {value: 0 for value in ProductStatus.values}
        for row in Product.objects.values("status").annotate(c=Count("id")):
            product_counts[row["status"]] = row["c"]

        customer_roles = (Role.CUSTOMER, Role.WHOLESALE_CUSTOMER)
        low_stock = (
            StockLevel.objects.filter(product__track_stock=True)
            .annotate(available_qty=F("quantity") - F("reserved"))
            .filter(available_qty__lte=F("low_stock_threshold"))
            .values("product").distinct().count())

        return Response({
            "generated_at": _iso(now),
            "orders": {
                "total": orders.count(),
                "today": orders.filter(created_at__gte=today_start).count(),
                "pending": by_status[OrderStatus.PLACED],
                "by_status": by_status,
            },
            "revenue": {
                # Gross = SUM(total) excluding CANCELLED (same
                # definition as the owner analytics overview).
                "gross": _money(live_orders.aggregate(s=Sum("total"))["s"]),
                # «المحصّل فعليًا» = SUM of per-order collected_amount
                # entries the owner recorded in Orders (Ahmed
                # 2026-12-13); verified deposit/full flows update the
                # same field, so nothing is double-counted.
                "collected": _money(live_orders.aggregate(
                    s=Sum("collected_amount"))["s"]),
                "deposit_pending": _money(deposit_pending),
                "deposit_collected": _money(deposit_collected),
            },
            "products": {
                "total": sum(product_counts.values()),
                "active": product_counts[ProductStatus.ACTIVE],
                "draft": product_counts[ProductStatus.DRAFT],
                "archived": product_counts[ProductStatus.ARCHIVED],
            },
            "wholesale_requests_pending": User.objects.filter(
                wholesale_status=WholesaleStatus.PENDING).count(),
            "customers": {
                "total": User.objects.filter(role__in=customer_roles).count(),
                "new_7d": User.objects.filter(
                    role__in=customer_roles,
                    date_joined__gte=now - timedelta(days=7)).count(),
            },
            "low_stock_count": low_stock,
        })


# ---------------------------------------------------------------------------
# Products
# ---------------------------------------------------------------------------

_PRODUCT_ORDERING = {
    "name": "name", "-name": "-name",
    "sku": "sku", "-sku": "-sku",
    "base_price": "base_price", "-base_price": "-base_price",
    "retail_price": "base_price", "-retail_price": "-base_price",
    "cost_price": "cost_price", "-cost_price": "-cost_price",
    "wholesale_price": "wholesale_price",
    "-wholesale_price": "-wholesale_price",
    "status": "status", "-status": "-status",
    "created_at": "created_at", "-created_at": "-created_at",
    "updated_at": "updated_at", "-updated_at": "-updated_at",
}


def _admin_products_queryset(request=None):
    stock_sum = (
        StockLevel.objects.filter(product=OuterRef("pk"))
        .values("product").annotate(s=Sum("quantity")).values("s"))
    qs = (
        Product.objects.select_related("category", "brand")
        .annotate(
            images_count=Count("images", distinct=True),
            variants_count=Count("variants", distinct=True),
            stock_sum=Subquery(stock_sum),
        ))
    params = request.query_params if request is not None else {}
    query = (params.get("q") or "").strip()
    if query:
        qs = qs.filter(
            Q(sku__icontains=query) | Q(name__icontains=query)
            | Q(name_ar__icontains=query))
    raw_status = params.get("status")
    if raw_status:
        value = raw_status.strip().upper()
        if value not in ProductStatus.values:
            raise ValidationError({"status": "Unknown product status."})
        qs = qs.filter(status=value)
    # Price-segment filter: ?quality= and its alias ?segment=
    # accept HIGH/MID/BELOW_RANGE/UNCLASSIFIED.
    raw_quality = params.get("quality")
    raw_segment = params.get("segment")
    if raw_quality and raw_segment and (
            raw_quality.strip().upper() != raw_segment.strip().upper()):
        raise ValidationError(
            {"segment": "Conflicts with the quality parameter."})
    raw_quality = raw_quality or raw_segment
    if raw_quality:
        value = raw_quality.strip().upper()
        if value not in QualityClass.values:
            raise ValidationError({"quality": "Unknown price segment."})
        qs = qs.filter(quality_class=value)
    for param, field in (("category", "category"), ("brand", "brand")):
        raw = params.get(param)
        if raw:
            if raw.isdigit():
                qs = qs.filter(**{f"{field}_id": int(raw)})
            else:
                qs = qs.filter(**{f"{field}__slug": raw})
    if request is None:
        return qs.order_by("name")
    return qs.order_by(_ordering(request, _PRODUCT_ORDERING, "name"))


def _discount_pct(product):
    compare = product.compare_at_price
    if compare and compare > product.base_price:
        pct = (Decimal("1") - product.base_price / compare) * Decimal("100")
        return float(pct.quantize(Decimal("0.01")))
    return 0.0


def _profit(product):
    """(profit_per_unit, profit_margin_pct) from base_price - cost.

    Both None when cost_price is unknown — never invented. Margin
    is profit as a percentage of the retail (base) price.
    """
    if product.cost_price is None:
        return None, None
    profit = product.base_price - product.cost_price
    margin = None
    if product.base_price > 0:
        margin = float(
            (profit / product.base_price * Decimal("100"))
            .quantize(Decimal("0.01")))
    return _money(profit), margin


def _product_row(product) -> dict:
    profit_per_unit, profit_margin_pct = _profit(product)
    return {
        "id": product.pk,
        "sku": product.sku,
        "name": product.name,
        "name_ar": product.name_ar,
        "slug": product.slug,
        "category": {
            "id": product.category_id,
            "name": product.category.name,
            "name_ar": product.category.name_ar,
            "slug": product.category.slug,
        },
        "brand": ({
            "id": product.brand_id,
            "name": product.brand.name,
            "slug": product.brand.slug,
        } if product.brand_id else None),
        "cost_price": (_money(product.cost_price)
                       if product.cost_price is not None else None),
        "wholesale_price": (_money(product.wholesale_price)
                            if product.wholesale_price is not None else None),
        "retail_price": _money(product.base_price),
        "base_price": _money(product.base_price),
        "compare_at_price": (_money(product.compare_at_price)
                             if product.compare_at_price is not None else None),
        "discount_pct": _discount_pct(product),
        "moq": product.min_wholesale_qty,
        "min_wholesale_qty": product.min_wholesale_qty,
        "status": product.status,
        "quality_class": product.quality_class,
        "price_segment": product.quality_class,
        "supplier_code": product.supplier_code,
        # Admin-only (staff-gated endpoint): never in public JSON.
        "supplier_name": product.supplier_name,
        "profit_per_unit": profit_per_unit,
        "profit_margin_pct": profit_margin_pct,
        "track_stock": product.track_stock,
        "stock_quantity": (
            int(product.stock_sum or 0) if product.track_stock else None),
        "images_count": product.images_count,
        "variants_count": product.variants_count,
        "is_featured": product.is_featured,
        "created_at": _iso(product.created_at),
        "updated_at": _iso(product.updated_at),
    }


class AdminProductListView(_StaffView):
    """GET /api/v1/admin/products/ — full staff product table."""

    def get(self, request):
        return _paginated(
            request, _admin_products_queryset(request), _product_row)


_CSV_COLUMNS = [
    "id", "sku", "name", "name_ar", "slug", "category", "category_slug",
    "brand", "cost_price", "wholesale_price", "retail_price",
    "compare_at_price", "discount_pct", "moq", "status", "quality_class",
    "price_segment", "supplier_code", "supplier_name",
    "profit_per_unit", "profit_margin_pct",
    "track_stock",
    "stock_quantity", "images_count", "variants_count",
    "created_at", "updated_at",
]


def _csv_safe(value):
    text = "" if value is None else str(value)
    # Neutralize spreadsheet formula injection in free-text cells.
    if text[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + text
    return text


class AdminProductExportView(_OwnerAdminView):
    """GET /api/v1/admin/products/export/ — CSV, same filters as list.

    The export contains cost + wholesale prices for the whole
    catalogue, so it is OWNER/ADMINISTRATOR only (not STAFF) and
    every export is audit-logged (audit 2026-12-16)."""

    def get(self, request):
        queryset = _admin_products_queryset(request)
        record_audit(
            actor=request.user, action="ADMIN_PRODUCTS_EXPORTED",
            target_type="Product",
            metadata={"filters": dict(request.query_params)})
        response = HttpResponse(
            content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = (
            'attachment; filename="admin-products.csv"')
        response.write("\ufeff")  # utf-8-sig BOM for Excel/Arabic
        writer = csv.writer(response)
        writer.writerow(_CSV_COLUMNS)
        for product in queryset.iterator(chunk_size=500):
            row = _product_row(product)
            writer.writerow([_csv_safe(value) for value in [
                row["id"], row["sku"], row["name"], row["name_ar"],
                row["slug"], row["category"]["name"],
                row["category"]["slug"],
                row["brand"]["name"] if row["brand"] else "",
                row["cost_price"], row["wholesale_price"],
                row["retail_price"], row["compare_at_price"],
                row["discount_pct"], row["moq"], row["status"],
                row["quality_class"], row["price_segment"],
                row["supplier_code"], row["supplier_name"],
                row["profit_per_unit"], row["profit_margin_pct"],
                row["track_stock"], row["stock_quantity"],
                row["images_count"], row["variants_count"],
                row["created_at"], row["updated_at"],
            ]])
        return response


class AdminProductStatusView(_StaffView):
    """PATCH /api/v1/admin/products/<id>/status/ — ACTIVE/DRAFT toggle."""

    def patch(self, request, pk):
        _reject_unknown(request.data, {"status"})
        raw = str(request.data.get("status", "")).strip().upper()
        if raw not in (ProductStatus.ACTIVE, ProductStatus.DRAFT):
            raise ValidationError(
                {"status": "Must be ACTIVE or DRAFT."})
        product = get_object_or_404(Product, pk=pk)
        previous = product.status
        if previous != raw:
            product.status = raw
            product.save(update_fields=["status", "updated_at"])
            record_audit(
                actor=request.user,
                action="ADMIN_PRODUCT_STATUS_CHANGED",
                target_type="Product", target_id=product.pk,
                metadata={"sku": product.sku, "from": previous, "to": raw})
        # Re-read through the annotated queryset for the full row.
        annotated = _admin_products_queryset().get(pk=pk)
        return Response(_product_row(annotated))


# ---------------------------------------------------------------------------
# Orders
# ---------------------------------------------------------------------------

_ORDER_ORDERING = {
    "created_at": "created_at", "-created_at": "-created_at",
    "total": "total", "-total": "-total",
    "number": "number", "-number": "-number",
}


def _admin_orders_queryset(request=None):
    qs = (
        Order.objects.select_related("user", "completion_decided_by")
        .prefetch_related("items")
        .annotate(
            items_count=Count("items", distinct=True),
            items_quantity=Sum("items__quantity"),
        ))
    params = request.query_params if request is not None else {}
    raw_status = params.get("status")
    if raw_status:
        value = raw_status.strip().upper()
        if value not in OrderStatus.values:
            raise ValidationError({"status": "Unknown order status."})
        qs = qs.filter(status=value)
    wholesale = (_bool_param(request, "is_wholesale", "wholesale")
                 if request is not None else None)
    if wholesale is not None:
        qs = qs.filter(is_wholesale=wholesale)
    query = (params.get("q") or "").strip()
    if query:
        qs = qs.filter(
            Q(number__icontains=query)
            | Q(recipient_name__icontains=query)
            | Q(phone__icontains=query)
            | Q(user__email__icontains=query)
            | Q(user__first_name__icontains=query)
            | Q(user__last_name__icontains=query)
            | Q(delivery_area_name__icontains=query)
            | Q(governorate_name__icontains=query))
    if request is None:
        return qs.order_by("-created_at")
    return qs.order_by(_ordering(request, _ORDER_ORDERING, "-created_at"))


def _whatsapp_phone(phone: str):
    normalized = normalize_egyptian_phone(phone or "")
    if normalized is None:
        return None
    return "20" + normalized[1:]


def _order_row(order, *, detail=False) -> dict:
    user = order.user if order.user_id else None
    customer_name = (
        order.recipient_name
        or (user.get_full_name().strip() if user else ""))
    customer_phone = order.phone or (user.phone if user else "")
    items = list(order.items.all())
    row = {
        "id": order.pk,
        "number": order.number,
        "created_at": _iso(order.created_at),
        "updated_at": _iso(order.updated_at),
        "is_guest": user is None,
        "customer": {
            "id": user.pk if user else None,
            "name": customer_name,
            "phone": customer_phone,
            "email": user.email if user else None,
            "is_guest": user is None,
        },
        "customer_name": customer_name,
        "customer_phone": customer_phone,
        "customer_email": user.email if user else None,
        "whatsapp_phone": _whatsapp_phone(customer_phone),
        "governorate": order.governorate_name,
        "governorate_name": order.governorate_name,
        "city": order.city_name,
        "delivery_area_id": order.delivery_area_id,
        "delivery_area_name": order.delivery_area_name,
        "delivery_method": order.delivery_method,
        "items_summary": [{
            "sku": item.sku_snapshot,
            "name": item.name_snapshot,
            "quantity": item.quantity,
            "unit_price": _money(item.unit_price),
            "line_total": _money(item.line_total),
        } for item in items],
        "items_count": getattr(order, "items_count", len(items)),
        "items_quantity": (
            getattr(order, "items_quantity", None)
            or sum(item.quantity for item in items)),
        "subtotal": _money(order.subtotal),
        "shipping_fee": _money(order.shipping_fee),
        "shipping_store_share": _money(order.shipping_store_share),
        "shipping_fee_known": order.shipping_fee_known,
        "availability_confirmed": order.status in (
            "CONFIRMED", "PREPARING", "SHIPPED", "DELIVERED", "RETURNED"),
        "total": _money(order.total),
        "deposit_amount": _money(order.deposit_amount),
        "remaining_amount": _money(order.remaining_amount),
        "collected_amount": _money(order.collected_amount),
        "collected_remaining": _money(
            max(order.total - order.collected_amount, Decimal("0"))),
        "payment_state": (
            "FULLY_PAID" if order.total > 0
            and order.collected_amount >= order.total else
            "PARTIAL" if order.collected_amount > 0 else "UNPAID"),
        "collected_updated_at": _iso(order.collected_updated_at),
        "collected_updated_by": (
            order.collected_updated_by.email
            if order.collected_updated_by_id else None),
        "deposit_status": order.deposit_status,
        "status": order.status,
        "is_wholesale": order.is_wholesale,
        "completion_decision": order.completion_decision or None,
        "completion_decided_at": _iso(order.completion_decided_at),
        "completion_decided_by": (
            order.completion_decided_by.email
            if order.completion_decided_by_id else None),
    }
    if detail:
        row.update({
            "stock_state": order.stock_state,
            "street": order.street,
            "building": order.building,
            "apartment": order.apartment,
            "landmark": order.landmark,
            "customer_notes": order.customer_notes,
            "items": [{
                "id": item.pk,
                "product_id": item.product_id,
                "variant_id": item.variant_id,
                "sku": item.sku_snapshot,
                "name": item.name_snapshot,
                "quantity": item.quantity,
                "unit_price": _money(item.unit_price),
                "line_total": _money(item.line_total),
            } for item in items],
        })
    return row


class AdminOrderListView(_StaffView):
    """GET /api/v1/admin/orders/ — guest + registered orders."""

    def get(self, request):
        return _paginated(
            request, _admin_orders_queryset(request),
            lambda order: _order_row(order))


class AdminOrderDetailView(_StaffView):
    """GET /api/v1/admin/orders/<id>/ — full order with items."""

    def get(self, request, pk):
        order = get_object_or_404(_admin_orders_queryset(), pk=pk)
        return Response(_order_row(order, detail=True))


class AdminOrderTransitionView(_StaffView):
    """POST /api/v1/admin/orders/<id>/transition/ {"status": "..."}.

    Delegates to the existing transition service (allowed-transition
    matrix + stock effects) and audit-logs exactly like the existing
    /orders/<id>/transition/ endpoint.
    """

    def post(self, request, pk):
        _reject_unknown(request.data, {"status"})
        raw = str(request.data.get("status", "")).strip().upper()
        if raw not in OrderStatus.values:
            raise ValidationError({"status": "Unknown order status."})
        order = get_object_or_404(Order, pk=pk)
        from django.core.exceptions import (
            PermissionDenied as DjangoPermissionDenied,
            ValidationError as DjangoValidationError,
        )
        from rest_framework.exceptions import PermissionDenied

        try:
            result = transition_order(
                actor=request.user, order=order, new_status=raw)
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc))
        except DjangoValidationError as exc:
            raise ValidationError({"status": str(exc)})
        record_audit(
            actor=request.user, action="ORDER_TRANSITION",
            target_type="Order", target_id=result.pk,
            metadata={"to": result.status, "number": result.number})
        annotated = _admin_orders_queryset().get(pk=pk)
        return Response(_order_row(annotated, detail=True))


class AdminOrderCollectedView(_OwnerAdminView):
    """POST /api/v1/admin/orders/<id>/collected/
    {"collected_amount": "123.45"} — owner records actual EGP
    collected for this order («المحصّل فعليًا»). Validated
    0..total; audit-logged old/new; deposit_status derived."""

    def post(self, request, pk):
        _reject_unknown(request.data, {"collected_amount"})
        raw = request.data.get("collected_amount")
        try:
            amount = Decimal(str(raw))
            if not amount.is_finite():
                raise InvalidOperation
            amount = amount.quantize(Decimal("0.01"))
        except (InvalidOperation, ValueError, TypeError):
            raise ValidationError(
                {"collected_amount": "Enter a valid amount in EGP."})
        order = get_object_or_404(Order, pk=pk)
        if amount < 0:
            raise ValidationError(
                {"collected_amount": "Collected amount cannot be negative."})
        if amount > order.total:
            raise ValidationError(
                {"collected_amount":
                 f"Collected amount exceeds the order total "
                 f"({_money(order.total)} EGP)."})
        old = order.collected_amount
        order.collected_amount = amount
        order.collected_updated_at = timezone.now()
        order.collected_updated_by = request.user
        if order.total > 0 and amount >= order.total:
            order.deposit_status = DepositStatus.FULLY_PAID
        elif amount >= order.deposit_amount and amount > 0:
            if order.deposit_status in (
                    DepositStatus.PENDING, DepositStatus.REJECTED,
                    DepositStatus.EVIDENCE_SUBMITTED,
                    DepositStatus.FULLY_PAID):
                order.deposit_status = DepositStatus.VERIFIED
        elif order.deposit_status == DepositStatus.FULLY_PAID:
            order.deposit_status = DepositStatus.PENDING
        order.save(update_fields=[
            "collected_amount", "collected_updated_at",
            "collected_updated_by", "deposit_status", "updated_at"])
        record_audit(
            actor=request.user, action="ORDER_COLLECTED_UPDATED",
            target_type="Order", target_id=order.pk,
            metadata={"number": order.number, "old": _money(old),
                      "new": _money(amount)})
        annotated = _admin_orders_queryset().get(pk=pk)
        return Response(_order_row(annotated, detail=True))


class AdminOrderCompletionListView(_StaffView):
    """GET /api/v1/admin/order-completion/?state=pending|history

    «إتمام الطلبات»: pending = PLACED orders awaiting the owner's
    ✓/✗ (oldest first — the queue he works through); history =
    decided orders with result + timestamp + decider (newest first)."""

    def get(self, request):
        state = (request.query_params.get("state") or "pending").lower()
        if state not in ("pending", "history"):
            raise ValidationError({"state": "Use pending or history."})
        qs = _admin_orders_queryset()
        if state == "pending":
            qs = qs.filter(status=OrderStatus.PLACED,
                           completion_decision="").order_by("created_at")
        else:
            qs = qs.exclude(completion_decision="").order_by(
                "-completion_decided_at")
        return _paginated(request, qs, lambda order: _order_row(order))


class AdminOrderCompletionDecisionView(_StaffView):
    """POST /api/v1/admin/orders/<id>/completion/ {"completed": true|false}

    ✓ completed -> CONFIRMED (stock committed exactly once);
    ✗ not completed -> CANCELLED (reservation released)."""

    def post(self, request, pk):
        _reject_unknown(request.data, {"completed"})
        completed = request.data.get("completed")
        if not isinstance(completed, bool):
            raise ValidationError({"completed": "Boolean required."})
        order = get_object_or_404(Order, pk=pk)
        from django.core.exceptions import (
            PermissionDenied as DjangoPermissionDenied,
            ValidationError as DjangoValidationError,
        )
        from rest_framework.exceptions import PermissionDenied
        try:
            result = decide_order_completion(
                actor=request.user, order=order, completed=completed)
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc))
        except DjangoValidationError as exc:
            raise ValidationError({"completed": str(exc)})
        record_audit(
            actor=request.user,
            action=("ORDER_COMPLETION_CONFIRMED" if completed
                    else "ORDER_COMPLETION_REJECTED"),
            target_type="Order", target_id=result.pk,
            metadata={"number": result.number, "to": result.status})
        annotated = _admin_orders_queryset().get(pk=pk)
        return Response(_order_row(annotated, detail=True))


# ---------------------------------------------------------------------------
# Customers
# ---------------------------------------------------------------------------

_CUSTOMER_ORDERING = {
    "date_joined": "date_joined", "-date_joined": "-date_joined",
    "joined": "date_joined", "-joined": "-date_joined",
    "email": "email", "-email": "-email",
    "orders_count": "orders_count", "-orders_count": "-orders_count",
    "total_spent": "total_spent", "-total_spent": "-total_spent",
    "last_order_at": "last_order_at", "-last_order_at": "-last_order_at",
}


def _customer_row(user) -> dict:
    phone = user.phone
    if not phone:
        profile = getattr(user, "profile", None)
        phone = profile.phone if profile is not None else ""
    return {
        "id": user.pk,
        "email": user.email,
        "name": user.get_full_name().strip(),
        "first_name": user.first_name,
        "last_name": user.last_name,
        "phone": phone,
        "role": user.role,
        "wholesale_status": user.wholesale_status,
        "is_wholesale_approved": user.is_wholesale_approved,
        "business_name": user.business_name,
        "email_verified": user.email_verified,
        "is_active": user.is_active,
        "orders_count": user.orders_count,
        "total_spent": _money(user.total_spent),
        "last_order_at": _iso(user.last_order_at),
        "joined": _iso(user.date_joined),
        "date_joined": _iso(user.date_joined),
    }


class AdminCustomerListView(_StaffView):
    """GET /api/v1/admin/customers/ — accounts with order aggregates."""

    def get(self, request):
        qs = (
            User.objects.select_related("profile")
            .annotate(
                orders_count=Count("orders", distinct=True),
                total_spent=Sum(
                    "orders__total",
                    filter=~Q(orders__status=OrderStatus.CANCELLED)),
                last_order_at=Max("orders__created_at"),
            ))
        params = request.query_params
        query = (params.get("q") or "").strip()
        if query:
            qs = qs.filter(
                Q(email__icontains=query)
                | Q(first_name__icontains=query)
                | Q(last_name__icontains=query)
                | Q(phone__icontains=query)
                | Q(business_name__icontains=query))
        raw_role = params.get("role")
        if raw_role:
            value = raw_role.strip().upper()
            if value not in Role.values:
                raise ValidationError({"role": "Unknown role."})
            qs = qs.filter(role=value)
        raw_wholesale = params.get("wholesale_status") or params.get("wholesale")
        if raw_wholesale:
            value = raw_wholesale.strip().lower()
            if value not in WholesaleStatus.values:
                raise ValidationError(
                    {"wholesale_status": "Unknown wholesale status."})
            qs = qs.filter(wholesale_status=value)
        qs = qs.order_by(
            _ordering(request, _CUSTOMER_ORDERING, "-date_joined"))
        return _paginated(request, qs, _customer_row)


# ---------------------------------------------------------------------------
# Catalog meta + shipping fees
# ---------------------------------------------------------------------------

def _meta_counts(queryset):
    return queryset.annotate(
        products_total=Count("products", distinct=True),
        products_active=Count(
            "products", distinct=True,
            filter=Q(products__status=ProductStatus.ACTIVE)),
        products_draft=Count(
            "products", distinct=True,
            filter=Q(products__status=ProductStatus.DRAFT)),
        products_archived=Count(
            "products", distinct=True,
            filter=Q(products__status=ProductStatus.ARCHIVED)),
    )


class AdminCatalogMetaView(_StaffView):
    """GET /api/v1/admin/catalog-meta/ — categories + brands w/ counts."""

    def get(self, request):
        categories = _meta_counts(Category.objects.all()).order_by("name")
        brands = _meta_counts(Brand.objects.all()).order_by("name")
        return Response({
            "categories": [{
                "id": c.pk, "name": c.name, "name_ar": c.name_ar,
                "slug": c.slug, "parent_id": c.parent_id,
                "is_active": c.is_active,
                "products_total": c.products_total,
                "products_active": c.products_active,
                "products_draft": c.products_draft,
                "products_archived": c.products_archived,
            } for c in categories],
            "brands": [{
                "id": b.pk, "name": b.name, "slug": b.slug,
                "products_total": b.products_total,
                "products_active": b.products_active,
                "products_draft": b.products_draft,
                "products_archived": b.products_archived,
            } for b in brands],
        })


def _shipping_fee_row(governorate) -> dict:
    rate = getattr(governorate, "shipping_rate", None)
    # select_related on a reverse OneToOne yields None when absent,
    # but a plain attribute access raises RelatedObjectDoesNotExist.
    try:
        rate_id = rate.pk if rate is not None else None
    except ShippingRate.DoesNotExist:
        rate, rate_id = None, None
    return {
        "governorate_id": governorate.pk,
        "name": governorate.name,
        "name_ar": governorate.name_ar,
        "is_active": governorate.is_active,
        "has_rate": rate is not None,
        "rate_id": rate_id,
        # Null when the owner has not configured a fee — never invented.
        "fee": _money(rate.fee) if rate is not None else None,
        "estimated_days_min": rate.estimated_days_min if rate else None,
        "estimated_days_max": rate.estimated_days_max if rate else None,
        "rate_is_active": rate.is_active if rate else None,
    }


class AdminShippingFeeListView(_StaffView):
    """GET /api/v1/admin/shipping-fees/ — every governorate, fee or null."""

    def get(self, request):
        governorates = (
            Governorate.objects.select_related("shipping_rate")
            .order_by("name"))
        return Response(
            {"results": [_shipping_fee_row(g) for g in governorates]})


class AdminShippingFeeUpdateView(_OwnerAdminView):
    """PATCH /api/v1/admin/shipping-fees/<governorate_id>/.

    Editor upsert: creates the ShippingRate when the governorate has
    none yet, otherwise updates it. The fee always comes from the
    request — a value is never invented. Audit-logged.
    """

    def patch(self, request, governorate_id):
        _reject_unknown(request.data, {
            "fee", "estimated_days_min", "estimated_days_max", "is_active"})
        governorate = get_object_or_404(Governorate, pk=governorate_id)
        rate = ShippingRate.objects.filter(governorate=governorate).first()

        updates = {}
        if "fee" in request.data:
            try:
                fee = Decimal(str(request.data["fee"]))
                if not fee.is_finite():
                    raise InvalidOperation
            except (InvalidOperation, ValueError):
                raise ValidationError({"fee": "Must be a number."})
            if fee < 0:
                raise ValidationError({"fee": "Cannot be negative."})
            if fee != fee.quantize(Decimal("0.01")):
                raise ValidationError(
                    {"fee": "At most two decimal places."})
            updates["fee"] = fee
        for field in ("estimated_days_min", "estimated_days_max"):
            if field in request.data:
                value = request.data[field]
                if value is not None and (
                        not isinstance(value, int) or isinstance(value, bool)
                        or value < 0 or value > 365):
                    raise ValidationError(
                        {field: "Must be an integer between 0 and 365, "
                                "or null."})
                updates[field] = value
        if "is_active" in request.data:
            if not isinstance(request.data["is_active"], bool):
                raise ValidationError({"is_active": "Must be a boolean."})
            updates["is_active"] = request.data["is_active"]
        if not updates:
            raise ValidationError(
                {"detail": "Nothing to update."})
        if rate is None and "fee" not in updates:
            raise ValidationError(
                {"fee": "Required when no shipping rate exists yet."})

        days_min = updates.get(
            "estimated_days_min",
            rate.estimated_days_min if rate else None)
        days_max = updates.get(
            "estimated_days_max",
            rate.estimated_days_max if rate else None)
        if days_min is not None and days_max is not None \
                and days_min > days_max:
            raise ValidationError(
                {"estimated_days_max":
                 "Must be greater than or equal to estimated_days_min."})

        old_fee = _money(rate.fee) if rate is not None else None
        if rate is None:
            rate = ShippingRate.objects.create(
                governorate=governorate, **updates)
            created = True
        else:
            for field, value in updates.items():
                setattr(rate, field, value)
            rate.save(update_fields=[*updates.keys(), "updated_at"])
            created = False
        record_audit(
            actor=request.user, action="ADMIN_SHIPPING_FEE_UPDATED",
            target_type="Governorate", target_id=governorate.pk,
            metadata={
                "governorate": governorate.name,
                "old_fee": old_fee, "new_fee": _money(rate.fee),
                "created": created,
            })
        governorate = Governorate.objects.select_related(
            "shipping_rate").get(pk=governorate.pk)
        return Response(
            _shipping_fee_row(governorate),
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


# ---------------------------------------------------------------------------
# Delivery areas (Al-Dahshan areas editor)
# ---------------------------------------------------------------------------

def _delivery_area_row(area) -> dict:
    return {
        "id": area.pk,
        "governorate_id": area.governorate_id,
        "governorate_name": area.governorate.name,
        "governorate_name_ar": area.governorate.name_ar,
        "name_ar": area.name_ar,
        "fee": _money(area.fee),
        "is_active": area.is_active,
        "note": area.note,
    }


def _parse_area_fee(raw):
    try:
        fee = Decimal(str(raw))
        if not fee.is_finite():
            raise InvalidOperation
    except (InvalidOperation, ValueError):
        raise ValidationError({"fee": "Must be a number."})
    if fee < 0:
        raise ValidationError({"fee": "Cannot be negative."})
    if fee != fee.quantize(Decimal("0.01")):
        raise ValidationError({"fee": "At most two decimal places."})
    return fee


class AdminDeliveryAreaListView(_StaffReadOwnerWriteView):
    """GET /api/v1/admin/delivery-areas/?governorate=&q= — ALL areas
    (active + deactivated) for the editor; POST creates a new area.
    225 Dakahlia rows come back in one list (no pagination) so the
    editor search is instant and complete."""

    def get(self, request):
        qs = DeliveryArea.objects.select_related("governorate").all()
        governorate = request.query_params.get("governorate")
        if governorate:
            if not str(governorate).isdigit():
                raise ValidationError({"governorate": "Must be an id."})
            qs = qs.filter(governorate_id=governorate)
        query = (request.query_params.get("q") or "").strip()
        if query:
            qs = qs.filter(name_ar__icontains=query)
        rows = [_delivery_area_row(a) for a in qs]
        return Response({"count": len(rows), "results": rows})

    def post(self, request):
        _reject_unknown(request.data, {"governorate_id", "name_ar", "fee", "note"})
        governorate = get_object_or_404(
            Governorate, pk=request.data.get("governorate_id"))
        name_ar = str(request.data.get("name_ar") or "").strip()
        if not name_ar or len(name_ar) > 120:
            raise ValidationError({"name_ar": "Required (max 120 chars)."})
        if "fee" not in request.data:
            raise ValidationError({"fee": "Required."})
        fee = _parse_area_fee(request.data["fee"])
        if DeliveryArea.objects.filter(
                governorate=governorate, name_ar=name_ar).exists():
            raise ValidationError(
                {"name_ar": "An area with this name already exists."})
        area = DeliveryArea.objects.create(
            governorate=governorate, name_ar=name_ar, fee=fee,
            note=str(request.data.get("note") or "").strip()[:200])
        record_audit(
            actor=request.user, action="ADMIN_DELIVERY_AREA_CREATED",
            target_type="DeliveryArea", target_id=area.pk,
            metadata={"governorate": governorate.name,
                      "name_ar": name_ar, "fee": _money(fee)})
        return Response(_delivery_area_row(area),
                        status=status.HTTP_201_CREATED)


class AdminDeliveryAreaUpdateView(_OwnerAdminView):
    """PATCH /api/v1/admin/delivery-areas/<id>/ {fee?, name_ar?,
    is_active?} — edit fee, rename, deactivate/reactivate. Placed
    orders keep their snapshot; only new checkouts see the change."""

    def patch(self, request, pk):
        _reject_unknown(request.data, {"fee", "name_ar", "is_active", "note"})
        area = get_object_or_404(
            DeliveryArea.objects.select_related("governorate"), pk=pk)
        updates = {}
        if "fee" in request.data:
            updates["fee"] = _parse_area_fee(request.data["fee"])
        if "name_ar" in request.data:
            name_ar = str(request.data["name_ar"] or "").strip()
            if not name_ar or len(name_ar) > 120:
                raise ValidationError(
                    {"name_ar": "Required (max 120 chars)."})
            if DeliveryArea.objects.filter(
                    governorate_id=area.governorate_id,
                    name_ar=name_ar).exclude(pk=area.pk).exists():
                raise ValidationError(
                    {"name_ar": "An area with this name already exists."})
            updates["name_ar"] = name_ar
        if "is_active" in request.data:
            if not isinstance(request.data["is_active"], bool):
                raise ValidationError({"is_active": "Must be a boolean."})
            updates["is_active"] = request.data["is_active"]
        if "note" in request.data:
            updates["note"] = str(
                request.data["note"] or "").strip()[:200]
        if not updates:
            raise ValidationError({"detail": "Nothing to update."})
        old = {"fee": _money(area.fee), "name_ar": area.name_ar,
               "is_active": area.is_active}
        for field, value in updates.items():
            setattr(area, field, value)
        area.save(update_fields=[*updates.keys(), "updated_at"])
        record_audit(
            actor=request.user, action="ADMIN_DELIVERY_AREA_UPDATED",
            target_type="DeliveryArea", target_id=area.pk,
            metadata={"governorate": area.governorate.name,
                      "old": old,
                      "new": {"fee": _money(area.fee),
                              "name_ar": area.name_ar,
                              "is_active": area.is_active}})
        return Response(_delivery_area_row(area))


# ---------------------------------------------------------------------------
# Audit log + insights
# ---------------------------------------------------------------------------

class AdminAuditLogView(_StaffView):
    """GET /api/v1/admin/audit-log/ — recent audit entries, paginated."""

    def get(self, request):
        qs = AuditLog.objects.select_related("actor").order_by(
            "-created_at", "-id")
        action = (request.query_params.get("action") or "").strip()
        if action:
            qs = qs.filter(action=action)

        def row(entry):
            return {
                "id": entry.pk,
                "actor": ({
                    "id": entry.actor_id,
                    "email": entry.actor.email,
                    "role": entry.actor.role,
                } if entry.actor_id else None),
                "action": entry.action,
                "target_type": entry.target_type,
                "target_id": entry.target_id,
                "result": entry.result,
                "metadata": entry.metadata,
                "created_at": _iso(entry.created_at),
            }

        return _paginated(request, qs, row)


class AdminInsightsView(_StaffView):
    """GET /api/v1/admin/insights/[?days=1..365] — real data only."""

    def get(self, request):
        raw_days = request.query_params.get("days")
        days = None
        if raw_days is not None:
            try:
                days = int(raw_days)
            except (TypeError, ValueError):
                raise ValidationError({"days": "Must be an integer."})
            if not 1 <= days <= 365:
                raise ValidationError(
                    {"days": "Must be between 1 and 365."})
        return Response(compute_insights(days=days))
