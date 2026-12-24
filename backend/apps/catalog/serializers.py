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
    """Wholesale prices are never public (2026-12-12 08:20): only an
    APPROVED wholesale account (is_wholesale: status+flag) receives
    them on read serializers — pending/rejected applicants do not.
    Staff roles are the sole exception — they manage the catalog
    through staff-gated endpoints (visibility for catalog work;
    pricing applied to them stays retail until approved).
    Anonymous and retail users get the field REMOVED, not nulled."""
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
    availability = serializers.SerializerMethodField()
    variants = ProductVariantSerializer(many=True, read_only=True)
    # Price segment (same value as quality_class, which keeps its
    # historical name). cost_price and supplier_name are internal
    # and deliberately absent from this public serializer.
    price_segment = serializers.CharField(
        source="quality_class", read_only=True)

    def get_availability(self, obj):
        """Honest availability: untracked products have unknown stock
        (confirmed manually on order) — never a fabricated quantity.
        Tracked products report summed available (quantity-reserved)."""
        if not obj.track_stock:
            return {"state": "confirm_on_order", "track_stock": False,
                    "available_quantity": None}
        levels = obj.stock_levels.all()
        available = sum(max(level.available, 0) for level in levels)
        return {"state": "in_stock" if available > 0 else "out_of_stock",
                "track_stock": True, "available_quantity": available}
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
            "status", "is_featured", "track_stock", "quality_class",
            "price_segment", "supplier_code", "availability",
            "variants", "images", "specifications",
        ]


class ProductWriteSerializer(serializers.ModelSerializer):
    # quality_class is a derived price segment (cost_price vs the
    # category's configured range), recomputed in Product.save.
    # It is read-only here: a client-sent value is silently ignored
    # (safe-ignore choice — old admin clients that still send it do
    # not break, but a manual value can never stick).
    quality_class = serializers.CharField(read_only=True)
    price_segment = serializers.CharField(
        source="quality_class", read_only=True)
    def validate(self, attrs):
        def pick(field):
            if field in attrs:
                return attrs[field]
            return getattr(self.instance, field, None)

        base, wholesale = pick("base_price"), pick("wholesale_price")
        if base is not None and base <= Decimal("0"):
            raise serializers.ValidationError(
                {"base_price": "Must be greater than zero."})
        if wholesale is not None:
            if wholesale <= Decimal("0"):
                raise serializers.ValidationError(
                    {"wholesale_price": "Must be greater than zero."})
            if base is not None and wholesale >= base:
                raise serializers.ValidationError(
                    {"wholesale_price":
                     "Wholesale price must be below the retail price."})
        cost = pick("cost_price")
        if cost is not None and cost < Decimal("0"):
            raise serializers.ValidationError(
                {"cost_price": "Cost price cannot be negative."})
        # Binding rule (Ahmed): wholesale MOQ is 30 per product. A
        # lower value would unlock wholesale pricing below 30 units.
        moq = attrs.get("min_wholesale_qty")
        if moq is not None and moq < 30:
            raise serializers.ValidationError(
                {"min_wholesale_qty":
                 "Wholesale minimum quantity is 30 per product."})
        compare = pick("compare_at_price")
        if compare is not None and compare < Decimal("0"):
            raise serializers.ValidationError(
                {"compare_at_price": "Cannot be negative."})
        return attrs

    class Meta:
        model = Product
        fields = [
            "name", "name_ar", "slug", "sku", "category", "brand",
            "description", "base_price", "compare_at_price",
            "wholesale_price", "cost_price", "min_wholesale_qty",
            "status", "is_featured", "track_stock", "quality_class",
            "price_segment", "supplier_code", "supplier_name",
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
        pil = getattr(image, "image", None)  # set by DRF/Pillow verify
        if pil is not None and (pil.size[0] > 8000 or pil.size[1] > 8000
                                or pil.size[0] * pil.size[1] > 40_000_000):
            raise serializers.ValidationError(
                "Image dimensions are too large.")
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
        price, wholesale = attrs.get("price"), attrs.get("wholesale_price")
        if price is not None and wholesale is not None and wholesale >= price:
            raise serializers.ValidationError(
                {"wholesale_price":
                 "Wholesale price must be below the retail price."})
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
