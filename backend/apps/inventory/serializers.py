from rest_framework import serializers

from .models import StockLevel, StockMovement, Warehouse


class WarehouseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Warehouse
        fields = ["id", "name", "code", "is_default"]


class StockLevelSerializer(serializers.ModelSerializer):
    available = serializers.IntegerField(read_only=True)
    is_low_stock = serializers.BooleanField(read_only=True)
    product_sku = serializers.CharField(source="product.sku", read_only=True)
    variant_sku = serializers.CharField(source="variant.sku", read_only=True,
                                        default=None)

    class Meta:
        model = StockLevel
        fields = [
            "id", "product", "product_sku", "variant", "variant_sku",
            "warehouse", "quantity", "reserved", "available",
            "low_stock_threshold", "is_low_stock",
        ]


class StockMovementSerializer(serializers.ModelSerializer):
    class Meta:
        model = StockMovement
        fields = [
            "id", "stock_level", "type", "quantity_delta", "reserved_delta",
            "reason", "reference", "actor", "created_at",
        ]


class AdjustStockSerializer(serializers.Serializer):
    product = serializers.IntegerField()
    variant = serializers.IntegerField(required=False, allow_null=True)
    delta = serializers.IntegerField(min_value=-1000000, max_value=1000000)
    reason = serializers.CharField(max_length=200, required=False, allow_blank=True)
