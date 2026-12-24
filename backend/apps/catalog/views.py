from django.db import transaction
from django.db.models import Exists, OuterRef
from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from apps.accounts.permissions import IsStaffRole
from apps.audit.services import record_audit

from .models import (
    Brand, Category, Product, ProductStatus, ProductVariant, QualityClass,
    Specification, UsedIPhone,
)
from .serializers import (
    BrandSerializer, CategorySerializer, ProductImageSerializer,
    ProductImageWriteSerializer, ProductSerializer,
    ProductVariantSerializer, ProductVariantWriteSerializer,
    ProductWriteSerializer, SpecificationWriteSerializer,
    UsedIPhoneSerializer, UsedIPhoneWriteSerializer,
)


class StaffWriteOrPublicRead(IsAuthenticated):
    """Public reads; writes require a staff-level business role."""

    def has_permission(self, request, view):
        if request.method in ("GET", "HEAD", "OPTIONS"):
            return True
        return IsStaffRole().has_permission(request, view)


class _PublicReadUnthrottled:
    """Public catalog GETs skip the anon throttle: with NUM_PROXIES=2
    rewritten visitors share the Vercel egress ident, so 100/hour
    would 429 the whole storefront. Data is public + paginated;
    writes keep default throttles."""

    def get_throttles(self):
        if self.request.method in ("GET", "HEAD", "OPTIONS"):
            return []
        return super().get_throttles()


class CatalogPagination(PageNumberPagination):
    """Public catalog pagination (2026-12-12 mobile fix): default 20,
    client may request up to 200/page. Without page_size support the
    storefront needed 28 sequential requests for 553 products and
    rendered nothing until all finished — empty store on mobile."""

    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 200


class CategoryViewSet(_PublicReadUnthrottled, viewsets.ModelViewSet):
    pagination_class = CatalogPagination
    serializer_class = CategorySerializer
    permission_classes = [StaffWriteOrPublicRead]
    lookup_field = "slug"

    def get_queryset(self):
        qs = Category.objects.all()
        user = self.request.user
        staff = user.is_authenticated and user.role in (
            "STAFF", "ADMINISTRATOR", "OWNER")
        if staff:
            # Staff/admin keep full visibility (empty + inactive too).
            return qs
        # Public (anonymous + retail/wholesale): only active
        # categories that contain at least one ACTIVE product, so
        # empty categories never render as dead storefront sections.
        has_active_product = Product.objects.filter(
            category=OuterRef("pk"), status=ProductStatus.ACTIVE)
        return (
            qs.filter(is_active=True)
            .annotate(has_active_product=Exists(has_active_product))
            .filter(has_active_product=True)
        )


class BrandViewSet(_PublicReadUnthrottled, viewsets.ModelViewSet):
    pagination_class = CatalogPagination
    queryset = Brand.objects.all()
    serializer_class = BrandSerializer
    permission_classes = [StaffWriteOrPublicRead]
    lookup_field = "slug"


class ProductViewSet(_PublicReadUnthrottled, viewsets.ModelViewSet):
    pagination_class = CatalogPagination
    permission_classes = [StaffWriteOrPublicRead]
    # Used only by ScopedRateThrottle on the attach actions below.
    throttle_scope = "catalog_upload"

    def get_queryset(self):
        qs = (
            Product.objects.select_related("category", "brand")
            .prefetch_related("variants", "images", "specifications",
                              "stock_levels")
            .order_by("name")
        )
        user = self.request.user
        staff = user.is_authenticated and user.role in (
            "STAFF", "ADMINISTRATOR", "OWNER"
        )
        if not staff:
            qs = qs.filter(status=ProductStatus.ACTIVE,
                           category__is_active=True)
        params = self.request.query_params
        if params.get("category"):
            qs = qs.filter(category__slug=params["category"])
        if params.get("brand"):
            qs = qs.filter(brand__slug=params["brand"])
        if params.get("featured") in ("1", "true"):
            qs = qs.filter(is_featured=True)
        # Price-segment filter: ?quality= (historical name) and its
        # alias ?segment= accept HIGH/MID/BELOW_RANGE/UNCLASSIFIED.
        quality = params.get("quality")
        segment = params.get("segment")
        if quality and segment and (
                quality.strip().upper() != segment.strip().upper()):
            raise ValidationError(
                {"segment": "Conflicts with the quality parameter."})
        quality = quality or segment
        if quality:
            value = quality.strip().upper()
            if value not in QualityClass.values:
                raise ValidationError(
                    {"quality": "Unknown price segment. Use one of: "
                                + ", ".join(QualityClass.values) + "."})
            qs = qs.filter(quality_class=value)
        if params.get("search"):
            # Bound the unindexed icontains scan input.
            qs = qs.filter(name__icontains=params["search"][:100])
        ordering = params.get("ordering")
        if ordering in ("price", "-price"):
            qs = qs.order_by("base_price" if ordering == "price" else "-base_price")
        elif ordering in ("name", "-name"):
            qs = qs.order_by(ordering)
        return qs

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return ProductWriteSerializer
        return ProductSerializer

    # -- Staff attach endpoints (images / variants / specifications) --
    # Addressable by product id (detail routes) or by SKU
    # (by-sku/<sku>/... routes) so bulk importers never need a lookup
    # round-trip per product. Staff role only; scoped throttle sized
    # for a full-catalog image import.
    def _attach_product(self, sku=None):
        if sku:
            return get_object_or_404(Product, sku=sku)
        return get_object_or_404(Product, pk=self.kwargs.get("pk"))

    def _attach_images(self, request, sku=None):
        product = self._attach_product(sku)
        files = request.FILES.getlist("image")
        # Bound one request's blast radius into Neon storage.
        if len(files) > 10:
            raise ValidationError(
                {"image": "At most 10 images per request."})
        if sum(getattr(f, "size", 0) or 0 for f in files) > 25 * 1024 * 1024:
            raise ValidationError(
                {"image": "Total upload exceeds 25MB per request."})
        if not files:
            raise ValidationError(
                {"image": "At least one image file is required."})
        try:
            sort_order = int(request.data.get("sort_order", 0))
        except (TypeError, ValueError):
            raise ValidationError(
                {"sort_order": "sort_order must be an integer."}) from None
        if sort_order < 0:
            raise ValidationError(
                {"sort_order": "sort_order must be >= 0."})
        replace = str(request.data.get("replace", "")).lower() in (
            "1", "true", "yes")
        alt_text = request.data.get("alt_text", "")
        # Validate every file before writing anything (all-or-nothing).
        serializers_ = []
        for offset, uploaded in enumerate(files):
            serializer = ProductImageWriteSerializer(data={
                "image": uploaded,
                "alt_text": alt_text,
                "sort_order": sort_order + offset,
            })
            serializer.is_valid(raise_exception=True)
            serializers_.append(serializer)
        created = []
        with transaction.atomic():
            if replace:
                stale = product.images.filter(
                    sort_order__gte=sort_order,
                    sort_order__lt=sort_order + len(files))
                for image in stale:
                    image.image.delete(save=False)
                stale.delete()
            for serializer in serializers_:
                created.append(serializer.save(product=product))
            record_audit(actor=request.user, action="CATALOG_IMAGES_ATTACHED",
                         target_type="Product", target_id=product.pk,
                         metadata={"count": len(created),
                                   "sku": product.sku})
        return Response(
            ProductImageSerializer(
                created, many=True, context={"request": request}).data,
            status=status.HTTP_201_CREATED)

    def _attach_variant(self, request, sku=None):
        product = self._attach_product(sku)
        serializer = ProductVariantWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            variant = serializer.save(product=product)
            record_audit(actor=request.user,
                         action="CATALOG_VARIANT_ATTACHED",
                         target_type="Product", target_id=product.pk,
                         metadata={"variant_sku": variant.sku,
                                   "sku": product.sku})
        return Response(
            ProductVariantSerializer(
                variant, context={"request": request}).data,
            status=status.HTTP_201_CREATED)

    def _attach_specification(self, request, sku=None):
        product = self._attach_product(sku)
        serializer = SpecificationWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            spec, created = Specification.objects.update_or_create(
                product=product, key=serializer.validated_data["key"],
                defaults={"value": serializer.validated_data["value"]})
            record_audit(actor=request.user,
                         action="CATALOG_SPECIFICATION_ATTACHED",
                         target_type="Product", target_id=product.pk,
                         metadata={"key": spec.key, "sku": product.sku})
        return Response(
            SpecificationWriteSerializer(spec).data,
            status=(status.HTTP_201_CREATED if created
                    else status.HTTP_200_OK))

    @action(detail=True, methods=["post"], url_path="images",
            permission_classes=[IsStaffRole],
            parser_classes=[MultiPartParser, FormParser],
            throttle_classes=[ScopedRateThrottle])
    def attach_images(self, request, pk=None):
        return self._attach_images(request)

    @action(detail=False, methods=["post"],
            url_path=r"by-sku/(?P<sku>[^/.]+)/images",
            permission_classes=[IsStaffRole],
            parser_classes=[MultiPartParser, FormParser],
            throttle_classes=[ScopedRateThrottle])
    def attach_images_by_sku(self, request, sku=None):
        return self._attach_images(request, sku=sku)

    @action(detail=True, methods=["post"], url_path="variants",
            permission_classes=[IsStaffRole],
            parser_classes=[JSONParser, FormParser, MultiPartParser],
            throttle_classes=[ScopedRateThrottle])
    def attach_variant(self, request, pk=None):
        return self._attach_variant(request)

    @action(detail=False, methods=["post"],
            url_path=r"by-sku/(?P<sku>[^/.]+)/variants",
            permission_classes=[IsStaffRole],
            parser_classes=[JSONParser, FormParser, MultiPartParser],
            throttle_classes=[ScopedRateThrottle])
    def attach_variant_by_sku(self, request, sku=None):
        return self._attach_variant(request, sku=sku)

    @action(detail=True, methods=["post"], url_path="specifications",
            permission_classes=[IsStaffRole],
            parser_classes=[JSONParser, FormParser, MultiPartParser],
            throttle_classes=[ScopedRateThrottle])
    def attach_specification(self, request, pk=None):
        return self._attach_specification(request)

    @action(detail=False, methods=["post"],
            url_path=r"by-sku/(?P<sku>[^/.]+)/specifications",
            permission_classes=[IsStaffRole],
            parser_classes=[JSONParser, FormParser, MultiPartParser],
            throttle_classes=[ScopedRateThrottle])
    def attach_specification_by_sku(self, request, sku=None):
        return self._attach_specification(request, sku=sku)


class UsedIPhoneViewSet(_PublicReadUnthrottled, viewsets.ModelViewSet):
    pagination_class = CatalogPagination
    permission_classes = [StaffWriteOrPublicRead]

    def get_queryset(self):
        qs = UsedIPhone.objects.prefetch_related("images").order_by("-created_at")
        user = self.request.user
        staff = user.is_authenticated and user.role in (
            "STAFF", "ADMINISTRATOR", "OWNER"
        )
        if not staff:
            qs = qs.exclude(status="SOLD")
        return qs

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return UsedIPhoneWriteSerializer
        return UsedIPhoneSerializer
