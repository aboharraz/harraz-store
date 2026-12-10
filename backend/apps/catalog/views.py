from rest_framework import viewsets
from rest_framework.permissions import AllowAny, IsAuthenticated

from apps.accounts.permissions import IsStaffRole

from .models import Brand, Category, Product, ProductStatus, UsedIPhone
from .serializers import (
    BrandSerializer, CategorySerializer, ProductSerializer,
    ProductWriteSerializer, UsedIPhoneSerializer, UsedIPhoneWriteSerializer,
)


class StaffWriteOrPublicRead(IsAuthenticated):
    """Public reads; writes require a staff-level business role."""

    def has_permission(self, request, view):
        if request.method in ("GET", "HEAD", "OPTIONS"):
            return True
        return IsStaffRole().has_permission(request, view)


class CategoryViewSet(viewsets.ModelViewSet):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    permission_classes = [StaffWriteOrPublicRead]
    lookup_field = "slug"


class BrandViewSet(viewsets.ModelViewSet):
    queryset = Brand.objects.all()
    serializer_class = BrandSerializer
    permission_classes = [StaffWriteOrPublicRead]
    lookup_field = "slug"


class ProductViewSet(viewsets.ModelViewSet):
    permission_classes = [StaffWriteOrPublicRead]

    def get_queryset(self):
        qs = (
            Product.objects.select_related("category", "brand")
            .prefetch_related("variants", "images", "specifications")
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
        if params.get("search"):
            qs = qs.filter(name__icontains=params["search"])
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


class UsedIPhoneViewSet(viewsets.ModelViewSet):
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
