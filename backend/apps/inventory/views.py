from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.accounts.permissions import IsStaffRole
from apps.catalog.models import Product, ProductVariant

from .models import StockLevel, StockMovement, Warehouse
from .serializers import (
    AdjustStockSerializer, StockLevelSerializer, StockMovementSerializer,
    WarehouseSerializer,
)
from .services import adjust_stock


class WarehouseViewSet(viewsets.ModelViewSet):
    queryset = Warehouse.objects.all()
    serializer_class = WarehouseSerializer
    permission_classes = [IsStaffRole]


class StockLevelViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = StockLevelSerializer
    permission_classes = [IsStaffRole]

    def get_queryset(self):
        qs = StockLevel.objects.select_related("product", "variant", "warehouse").order_by("pk")
        if self.request.query_params.get("low_stock") in ("1", "true"):
            from django.db.models import F

            qs = qs.filter(quantity__lte=F("reserved") + F("low_stock_threshold"))
        return qs

    @action(detail=False, methods=["post"], url_path="adjust")
    def adjust(self, request):
        serializer = AdjustStockSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            product = Product.objects.get(pk=data["product"])
            variant = (
                ProductVariant.objects.get(pk=data["variant"])
                if data.get("variant") else None
            )
        except (Product.DoesNotExist, ProductVariant.DoesNotExist):
            raise ValidationError("Unknown product or variant.")
        if variant is not None and variant.product_id != product.pk:
            raise ValidationError(
                "Variant does not belong to this product.")
        try:
            level = adjust_stock(
                actor=request.user, product=product, variant=variant,
                delta=data["delta"], reason=data.get("reason", ""),
            )
        except DjangoValidationError as exc:
            raise ValidationError(str(exc))
        return Response(StockLevelSerializer(level).data,
                        status=status.HTTP_200_OK)


class StockMovementViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = StockMovement.objects.select_related("stock_level").all()
    serializer_class = StockMovementSerializer
    permission_classes = [IsStaffRole]
