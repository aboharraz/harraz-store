import os
from decimal import Decimal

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


_STAFF_ROLES = ("STAFF", "ADMINISTRATOR", "OWNER")


def can_see_wholesale_price(context) -> bool:
    """Wholesale prices are never public (2026-12-12): only an
    authenticated wholesale account receives them on read
    serializers. Staff roles are the sole exception — they manage
    the catalog through staff-gated endpoints. Anonymous and retail
    users get the field REMOVED from the JSON, not nulled."""
    request = (context or {}).get("request")
    user = getattr(request, "user", None)
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if getattr(user, "is_wholesale", False):
        return True
    return getattr(user, "role", None) in _STAFF_ROLES


class _WholesaleGatedSerializer(serializers.ModelSerializer):
    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not can_see_wholesale_price(self.context):
            data.pop("wholesale_price", None)
        return data


class ProductVariantSerializer(_WholesaleGatedSerializer):
    class Meta:
        model = ProductVariant
        # cost_price is internal and intentionally excluded.
        # wholesale_price is stripped for non-wholesale readers.
        fields = ["id", "sku", "name", "price", "wholesale_price"]


class ProductSerializer(_WholesaleGatedSerializer):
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


class ProductImageWriteSerializer(serializers.ModelSerializer):
    """Staff attach-image input. DRF/Pillow verifies a real image;
    size/type limits are enforced here (repo models carry no upload
    validator): JPEG/PNG/WebP, <=5MB."""

    id = serializers.IntegerField(read_only=True)

    class Meta:
        model = ProductImage
        fields = ["id", "image", "alt_text", "sort_order"]

    def validate_image(self, image):
        if getattr(image, "size", 0) and image.size > 5 * 1024 * 1024:
            raise serializers.ValidationError(
                "Image exceeds the maximum upload size (5MB).")
        content_type = getattr(image, "content_type", None)
        if content_type and content_type not in (
                "image/jpeg", "image/png", "image/webp"):
            raise serializers.ValidationError(
                "Only JPEG, PNG or WebP images are allowed.")
        ext = os.path.splitext(getattr(image, "name", ""))[1].lower()
        if ext and ext not in (".jpg", ".jpeg", ".png", ".webp"):
            raise serializers.ValidationError(
                "Only JPEG, PNG or WebP images are allowed.")
        return image


class ProductVariantWriteSerializer(serializers.ModelSerializer):
    """Staff attach-variant input. Validation mirrors the DB check
    constraints only; pricing policy itself is unchanged."""

    id = serializers.IntegerField(read_only=True)

    class Meta:
        model = ProductVariant
        fields = ["id", "sku", "name", "price", "wholesale_price",
                  "cost_price"]

    def validate(self, attrs):
        for field in ("price", "wholesale_price"):
            value = attrs.get(field)
            if value is not None and value <= Decimal("0"):
                raise serializers.ValidationError(
                    {field: "Must be greater than zero."})
        cost = attrs.get("cost_price")
        if cost is not None and cost < Decimal("0"):
            raise serializers.ValidationError(
                {"cost_price": "Cost price cannot be negative."})
        return attrs


class SpecificationWriteSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(read_only=True)

    class Meta:
        model = Specification
        fields = ["id", "key", "value"]

    def validate_key(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Key must not be blank.")
        return value

    def validate_value(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Value must not be blank.")
        return value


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
