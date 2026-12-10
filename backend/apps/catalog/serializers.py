from rest_framework import serializers

from .models import (
    Brand, Category, Product, ProductImage, ProductVariant,
    Specification, UsedIPhone, UsedIPhoneImage,
)


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["id", "name", "name_ar", "slug", "parent", "is_active"]


class BrandSerializer(serializers.ModelSerializer):
    class Meta:
        model = Brand
        fields = ["id", "name", "slug"]


class ProductImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductImage
        fields = ["id", "image", "alt_text", "sort_order"]


class SpecificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Specification
        fields = ["key", "value"]


class ProductVariantSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductVariant
        # cost_price is internal and intentionally excluded.
        fields = ["id", "sku", "name", "price", "wholesale_price"]


class ProductSerializer(serializers.ModelSerializer):
    variants = ProductVariantSerializer(many=True, read_only=True)
    images = ProductImageSerializer(many=True, read_only=True)
    specifications = SpecificationSerializer(many=True, read_only=True)
    category_slug = serializers.SlugRelatedField(
        source="category", slug_field="slug", read_only=True
    )
    brand_name = serializers.CharField(source="brand.name", read_only=True,
                                       default=None)

    class Meta:
        model = Product
        # cost_price is internal and intentionally excluded.
        fields = [
            "id", "name", "name_ar", "slug", "sku", "category", "category_slug",
            "brand", "brand_name", "description", "base_price",
            "compare_at_price", "wholesale_price", "min_wholesale_qty",
            "status", "is_featured", "variants", "images", "specifications",
        ]


class ProductWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Product
        fields = [
            "name", "name_ar", "slug", "sku", "category", "brand",
            "description", "base_price", "compare_at_price",
            "wholesale_price", "cost_price", "min_wholesale_qty",
            "status", "is_featured",
        ]


class UsedIPhoneImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = UsedIPhoneImage
        fields = ["id", "image", "alt_text", "sort_order"]


class UsedIPhoneSerializer(serializers.ModelSerializer):
    images = UsedIPhoneImageSerializer(many=True, read_only=True)

    class Meta:
        model = UsedIPhone
        # cost_price excluded (internal).
        fields = [
            "id", "title", "model_name", "storage_gb", "color", "condition",
            "battery_health", "price", "status", "description", "images",
        ]


class UsedIPhoneWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = UsedIPhone
        fields = [
            "title", "model_name", "storage_gb", "color", "condition",
            "battery_health", "price", "cost_price", "status", "description",
        ]
