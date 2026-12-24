"""Owner/staff endpoints for price-segment classification.

- GET    /api/v1/catalog/price-ranges/            (OWNER)
- PUT|PATCH /api/v1/catalog/price-ranges/<slug>/  (OWNER)
- POST   /api/v1/catalog/price-ranges/reset/      (OWNER)
- GET    /api/v1/catalog/classification-analytics/ (STAFF+)

Ranges are the owner's configuration: only the OWNER may read or
change them (they reveal cost structure). Analytics expose cost
averages and recent changes, so they are staff-gated like the rest
of the admin APIs — never public. Money is serialized as exact
decimal strings, matching the admin APIs.
"""
import re
from decimal import Decimal, InvalidOperation

from django.db.models import Avg, Count
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsOwner, IsStaffRole
from apps.audit.services import record_audit

from . import classification
from .models import (
    Category, CategoryPriceRange, ClassificationChange, Product,
    QualityClass,
)

_SLUG_RE = re.compile(r"^[-a-zA-Z0-9_]+$")


def _money(value):
    if value is None:
        return None
    return str(Decimal(str(value)).quantize(Decimal("0.01")))


def _iso(value):
    return value.isoformat() if value is not None else None


def _range_row(slug, category, price_range, product_counts):
    default = classification.DEFAULT_RANGES.get(slug)
    counts = {segment: product_counts.get((slug, segment), 0)
              for segment in QualityClass.values}
    return {
        "category_slug": slug,
        "category_name": category.name if category else None,
        "category_name_ar": category.name_ar if category else None,
        "category_exists": category is not None,
        "is_active": category.is_active if category else None,
        "configured": price_range is not None,
        "mid_min": _money(price_range.mid_min) if price_range else None,
        "mid_max": _money(price_range.mid_max) if price_range else None,
        "high_inclusive": (
            price_range.high_inclusive if price_range else None),
        "is_default": (
            price_range is not None and default is not None
            and price_range.mid_min == default[0]
            and price_range.mid_max == default[1]
            and price_range.high_inclusive == default[2]),
        "default": ({
            "mid_min": _money(default[0]),
            "mid_max": _money(default[1]),
            "high_inclusive": default[2],
        } if default else None),
        "product_count": sum(counts.values()),
        "counts": counts,
        "updated_at": _iso(price_range.updated_at) if price_range else None,
        "updated_by": (
            price_range.updated_by.email
            if price_range and price_range.updated_by_id else None),
    }


def _all_range_rows():
    categories = {c.slug: c for c in Category.objects.all()}
    ranges = {r.category_slug: r
              for r in CategoryPriceRange.objects.select_related(
                  "updated_by")}
    product_counts = {}
    for row in (Product.objects.values("category__slug", "quality_class")
                .annotate(c=Count("id"))):
        product_counts[(row["category__slug"], row["quality_class"])] = row["c"]
    # Every DB category, every brief slug (even if the category does
    # not exist yet), and every configured slug (owner may have
    # pre-configured one) — nothing configured is invisible.
    slugs = sorted(
        set(categories) | set(classification.DEFAULT_RANGES) | set(ranges))
    return [
        _range_row(slug, categories.get(slug), ranges.get(slug),
                   product_counts)
        for slug in slugs
    ]


class PriceRangeListView(APIView):
    """GET /catalog/price-ranges/ — OWNER only."""

    permission_classes = [IsOwner]

    def get(self, request):
        return Response({"results": _all_range_rows()})


def _parse_amount(data, field):
    raw = data[field]
    if isinstance(raw, bool) or raw is None:
        raise ValidationError({field: "Must be a number."})
    try:
        amount = Decimal(str(raw))
        if not amount.is_finite():
            raise InvalidOperation
    except (InvalidOperation, ValueError, TypeError):
        raise ValidationError({field: "Must be a number."}) from None
    if amount < 0:
        raise ValidationError({field: "Cannot be negative."})
    if amount != amount.quantize(Decimal("0.01")):
        raise ValidationError({field: "At most two decimal places."})
    return amount


class PriceRangeUpdateView(APIView):
    """PUT|PATCH /catalog/price-ranges/<slug>/ — OWNER only.

    PUT requires mid_min + mid_max; PATCH merges with the stored
    row. high_inclusive defaults to the stored/default value.
    Saving a range immediately reclassifies that category's
    products (changes are logged) and returns the counts.
    """

    permission_classes = [IsOwner]

    def _update(self, request, slug, partial):
        if not _SLUG_RE.match(slug or ""):
            raise ValidationError({"category_slug": "Invalid slug."})
        data = request.data
        if not isinstance(data, dict):
            raise ValidationError({"detail": "A JSON object is required."})
        unknown = sorted(set(data) - {"mid_min", "mid_max", "high_inclusive"})
        if unknown:
            raise ValidationError(
                {field: "Unknown field." for field in unknown})

        existing = CategoryPriceRange.objects.filter(
            category_slug=slug).first()
        default = classification.DEFAULT_RANGES.get(slug)

        values = {}
        for field in ("mid_min", "mid_max"):
            if field in data:
                values[field] = _parse_amount(data, field)
            elif partial and existing is not None:
                values[field] = getattr(existing, field)
            else:
                raise ValidationError(
                    {field: "Required." if not partial else
                     "Required (no stored range to merge with)."})
        if "high_inclusive" in data:
            if not isinstance(data["high_inclusive"], bool):
                raise ValidationError(
                    {"high_inclusive": "Must be a boolean."})
            values["high_inclusive"] = data["high_inclusive"]
        elif existing is not None:
            values["high_inclusive"] = existing.high_inclusive
        elif default is not None:
            values["high_inclusive"] = default[2]
        else:
            values["high_inclusive"] = False

        if values["mid_max"] <= values["mid_min"]:
            raise ValidationError(
                {"mid_max": "Must be greater than mid_min."})

        old = ({
            "mid_min": _money(existing.mid_min),
            "mid_max": _money(existing.mid_max),
            "high_inclusive": existing.high_inclusive,
        } if existing else None)
        price_range, created = CategoryPriceRange.objects.update_or_create(
            category_slug=slug,
            defaults={**values, "updated_by": request.user})
        result = classification.reclassify_products(category_slug=slug)
        record_audit(
            actor=request.user, action="PRICE_RANGE_UPDATED",
            target_type="CategoryPriceRange", target_id=price_range.pk,
            metadata={
                "category_slug": slug, "old": old,
                "new": {
                    "mid_min": _money(values["mid_min"]),
                    "mid_max": _money(values["mid_max"]),
                    "high_inclusive": values["high_inclusive"],
                },
                "created": created,
                "reclassified_total": result["total"],
                "reclassified_changed": result["changed"],
            })
        category = Category.objects.filter(slug=slug).first()
        product_counts = {
            (slug, segment): count
            for segment, count in result["counts"].items()}
        row = _range_row(slug, category, price_range, product_counts)
        row["reclassification"] = result
        return Response(row, status=201 if created else 200)

    def put(self, request, slug):
        return self._update(request, slug, partial=False)

    def patch(self, request, slug):
        return self._update(request, slug, partial=True)


class PriceRangeResetView(APIView):
    """POST /catalog/price-ranges/reset/ — OWNER only.

    Restores the brief's default ranges and reclassifies every
    product. Owner-configured ranges for non-brief slugs are kept.
    """

    permission_classes = [IsOwner]

    def post(self, request):
        result = classification.reset_ranges(updated_by=request.user)
        record_audit(
            actor=request.user, action="PRICE_RANGES_RESET",
            target_type="CategoryPriceRange",
            metadata={
                "reclassified_total": result["total"],
                "reclassified_changed": result["changed"],
                "counts": result["counts"],
            })
        return Response({
            "reclassification": result,
            "results": _all_range_rows(),
        })


class ClassificationAnalyticsView(APIView):
    """GET /catalog/classification-analytics/ — STAFF/ADMIN/OWNER.

    Segment counts, per-category distribution, average cost_price
    per segment, and the 50 most recent classification changes.
    Staff-gated because it exposes cost data.
    """

    permission_classes = [IsStaffRole]

    def get(self, request):
        counts = {segment: 0 for segment in QualityClass.values}
        avg_cost = {segment: None for segment in QualityClass.values}
        for row in (Product.objects.values("quality_class")
                    .annotate(c=Count("id"), avg=Avg("cost_price"))):
            if row["quality_class"] in counts:
                counts[row["quality_class"]] = row["c"]
                avg_cost[row["quality_class"]] = _money(row["avg"])

        by_category = {}
        for category in Category.objects.all().order_by("slug"):
            by_category[category.slug] = {
                "category_slug": category.slug,
                "category_name": category.name,
                "category_name_ar": category.name_ar,
                "total": 0,
                "counts": {segment: 0 for segment in QualityClass.values},
                "avg_cost_price": None,
            }
        for row in (Product.objects.values("category__slug")
                    .annotate(avg=Avg("cost_price"))):
            entry = by_category.get(row["category__slug"])
            if entry is not None:
                entry["avg_cost_price"] = _money(row["avg"])
        for row in (Product.objects
                    .values("category__slug", "quality_class")
                    .annotate(c=Count("id"))):
            entry = by_category.get(row["category__slug"])
            if entry is not None and row["quality_class"] in entry["counts"]:
                entry["counts"][row["quality_class"]] = row["c"]
                entry["total"] += row["c"]

        recent = (
            ClassificationChange.objects.select_related("product")
            .order_by("-created_at", "-id")[:50])
        return Response({
            "total_products": sum(counts.values()),
            "counts": counts,
            "avg_cost_price": avg_cost,
            "by_category": list(by_category.values()),
            "recent_changes": [{
                "id": change.pk,
                "product_id": change.product_id,
                "sku": change.product.sku,
                "product_name": change.product.name,
                "old_value": change.old_value,
                "new_value": change.new_value,
                "price_segment": change.new_value,
                "cost_price": _money(change.cost_price),
                "category_slug": change.category_slug,
                "created_at": _iso(change.created_at),
            } for change in recent],
        })
