"""Owner endpoints for price-segment classification.

- GET    /api/v1/catalog/price-ranges/            (OWNER)
- PUT|PATCH /api/v1/catalog/price-ranges/<slug>/  (OWNER)
- POST   /api/v1/catalog/price-ranges/reset/      (OWNER)
- GET    /api/v1/catalog/classification-analytics/ (OWNER)
- POST   /api/v1/catalog/classification-bulk/preview/ (OWNER)
- POST   /api/v1/catalog/classification-bulk/apply/   (OWNER)

Ranges are the owner's configuration: only the OWNER may read or
change them (they reveal cost structure). Analytics expose cost
averages, per-product purchase costs and recent changes, so they
are owner-only too — never public, never staff. Bulk
classification is preview-first: preview writes nothing, apply
requires an explicit confirmation, re-runs the exact same
computation at apply time (a stale preview cannot force stale
results), and logs every move. Money is serialized as exact
decimal strings, matching the admin APIs.
"""
import re
from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.db.models import Avg, Count, Q
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsOwner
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
    """GET /catalog/classification-analytics/ — OWNER only.

    Segment counts, products with no supplier purchase cost,
    per-category distribution (incl. missing-cost per category),
    average cost_price per segment, and the 50 most recent
    classification changes. Optional filters apply to the recent
    changes list: ?category_slug=<slug>&segment=<new segment>.
    Owner-only because it exposes purchase-cost data.
    """

    permission_classes = [IsOwner]

    def get(self, request):
        category_slug = request.query_params.get("category_slug")
        segment = request.query_params.get("segment")
        if segment is not None and segment not in QualityClass.values:
            raise ValidationError({"segment": "Unknown segment."})
        if category_slug is not None and not _SLUG_RE.match(
                category_slug):
            raise ValidationError(
                {"category_slug": "Invalid slug."})

        counts = {segment_: 0 for segment_ in QualityClass.values}
        avg_cost = {segment_: None for segment_ in QualityClass.values}
        for row in (Product.objects.values("quality_class")
                    .annotate(c=Count("id"), avg=Avg("cost_price"))):
            if row["quality_class"] in counts:
                counts[row["quality_class"]] = row["c"]
                avg_cost[row["quality_class"]] = _money(row["avg"])

        missing_cost_q = Q(cost_price__isnull=True) | Q(cost_price__lte=0)
        missing_cost_count = Product.objects.filter(
            missing_cost_q).count()

        by_category = {}
        for category in Category.objects.all().order_by("slug"):
            by_category[category.slug] = {
                "category_slug": category.slug,
                "category_name": category.name,
                "category_name_ar": category.name_ar,
                "total": 0,
                "counts": {s: 0 for s in QualityClass.values},
                "missing_cost_count": 0,
                "avg_cost_price": None,
            }
        for row in (Product.objects.values("category__slug")
                    .annotate(avg=Avg("cost_price"))):
            entry = by_category.get(row["category__slug"])
            if entry is not None:
                entry["avg_cost_price"] = _money(row["avg"])
        for row in (Product.objects.filter(missing_cost_q)
                    .values("category__slug")
                    .annotate(c=Count("id"))):
            entry = by_category.get(row["category__slug"])
            if entry is not None:
                entry["missing_cost_count"] = row["c"]
        for row in (Product.objects
                    .values("category__slug", "quality_class")
                    .annotate(c=Count("id"))):
            entry = by_category.get(row["category__slug"])
            if entry is not None and row["quality_class"] in entry["counts"]:
                entry["counts"][row["quality_class"]] = row["c"]
                entry["total"] += row["c"]

        recent_qs = (
            ClassificationChange.objects
            .select_related("product", "product__category")
            .order_by("-created_at", "-id"))
        if category_slug:
            recent_qs = recent_qs.filter(category_slug=category_slug)
        if segment:
            recent_qs = recent_qs.filter(new_value=segment)
        recent = recent_qs[:50]
        return Response({
            "total_products": sum(counts.values()),
            "counts": counts,
            "missing_cost_count": missing_cost_count,
            "avg_cost_price": avg_cost,
            "by_category": list(by_category.values()),
            "recent_changes": [{
                "id": change.pk,
                "product_id": change.product_id,
                "sku": change.product.sku,
                "product_name": change.product.name,
                "product_name_ar": change.product.name_ar,
                "old_value": change.old_value,
                "new_value": change.new_value,
                "price_segment": change.new_value,
                "cost_price": _money(change.cost_price),
                "category_slug": change.category_slug,
                "category_name": (
                    change.product.category.name
                    if change.product.category_id else None),
                "category_name_ar": (
                    change.product.category.name_ar
                    if change.product.category_id else None),
                "created_at": _iso(change.created_at),
            } for change in recent],
        })


def _bulk_scope(request, *, require_confirm):
    """Validate a bulk preview/apply body. Returns (slug, segment).

    Body: {"category_slug": <slug|null>, "segment": <segment|null>}
    plus {"confirm": true} for apply. Unknown fields, unknown
    segments and unknown category slugs are rejected — bulk
    classification never guesses its scope.
    """
    data = request.data
    if not isinstance(data, dict):
        raise ValidationError({"detail": "A JSON object is required."})
    allowed = {"category_slug", "segment"}
    if require_confirm:
        allowed = allowed | {"confirm"}
    unknown = sorted(set(data) - allowed)
    if unknown:
        raise ValidationError(
            {field: "Unknown field." for field in unknown})

    category_slug = data.get("category_slug")
    if category_slug is not None:
        if not isinstance(category_slug, str) or not _SLUG_RE.match(
                category_slug):
            raise ValidationError(
                {"category_slug": "Invalid slug."})
        if not Category.objects.filter(slug=category_slug).exists():
            raise ValidationError(
                {"category_slug": "Unknown category."})

    segment = data.get("segment")
    if segment is not None and segment not in QualityClass.values:
        raise ValidationError({"segment": "Unknown segment."})

    if require_confirm and data.get("confirm") is not True:
        raise ValidationError(
            {"confirm": "Explicit confirmation is required."})
    return category_slug, segment


def _plan_payload(plan, category_slug, segment):
    return {
        "scope": {"category_slug": category_slug, "segment": segment},
        "total_examined": plan["total"],
        "would_change": plan["would_change"],
        "unchanged": plan["unchanged"],
        "missing_cost_count": plan["missing_cost"],
        "counts_before": plan["counts_before"],
        "counts_after": plan["counts_after"],
        "changes": [{
            "product_id": change["product_id"],
            "sku": change["sku"],
            "product_name": change["product_name"],
            "product_name_ar": change["product_name_ar"],
            "category_slug": change["category_slug"],
            "category_name": change["category_name"],
            "category_name_ar": change["category_name_ar"],
            "cost_price": _money(change["cost_price"]),
            "old_value": change["old_value"],
            "new_value": change["new_value"],
        } for change in plan["changes"]],
    }


class ClassificationBulkPreviewView(APIView):
    """POST /catalog/classification-bulk/preview/ — OWNER only.

    Dry run: returns every product that would move (old/new
    segment, purchase cost, category) and writes NOTHING.
    """

    permission_classes = [IsOwner]

    def post(self, request):
        category_slug, segment = _bulk_scope(
            request, require_confirm=False)
        plan = classification.plan_reclassification(
            category_slug=category_slug, segment=segment)
        return Response(_plan_payload(plan, category_slug, segment))


class ClassificationBulkApplyView(APIView):
    """POST /catalog/classification-bulk/apply/ — OWNER only.

    Requires {"confirm": true}. The plan is recomputed at apply
    time from live data (never trusting a stale preview), only
    products whose segment actually moves are written, every move
    is logged in ClassificationChange, and the run itself is
    audit-logged. No silent application.
    """

    permission_classes = [IsOwner]

    def post(self, request):
        category_slug, segment = _bulk_scope(
            request, require_confirm=True)
        with transaction.atomic():
            plan = classification.plan_reclassification(
                category_slug=category_slug, segment=segment)
            applied = classification.apply_reclassification_plan(plan)
            record_audit(
                actor=request.user,
                action="CLASSIFICATION_BULK_APPLIED",
                target_type="Product",
                metadata={
                    "category_slug": category_slug,
                    "segment": segment,
                    "total_examined": plan["total"],
                    "applied": applied,
                    "missing_cost_count": plan["missing_cost"],
                    "counts_before": plan["counts_before"],
                    "counts_after": plan["counts_after"],
                })
        payload = _plan_payload(plan, category_slug, segment)
        payload["applied"] = applied
        return Response(payload)
