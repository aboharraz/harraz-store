from rest_framework import serializers

from apps.shipping.models import City, Governorate

from .models import Address, CustomerProfile, WholesaleApplication


class CustomerProfileSerializer(serializers.ModelSerializer):
    segment = serializers.CharField(read_only=True)
    email = serializers.EmailField(source="user.email", read_only=True)

    class Meta:
        model = CustomerProfile
        fields = ["id", "email", "phone", "birth_date", "segment"]
        # `notes` is internal staff data and is never exposed here.


class AddressSerializer(serializers.ModelSerializer):
    # City is optional at checkout: omitted or explicit null both OK.
    city = serializers.PrimaryKeyRelatedField(
        queryset=City.objects.filter(is_active=True), required=False,
        allow_null=True, default=None)
    governorate = serializers.PrimaryKeyRelatedField(
        queryset=Governorate.objects.filter(is_active=True))

    class Meta:
        model = Address
        fields = [
            "id", "label", "recipient_name", "phone", "governorate", "city",
            "street", "building", "apartment", "landmark", "is_default",
        ]

    def validate(self, attrs):
        # "in attrs" (not truthiness): an explicit city=null must clear
        # the city instead of falling back to the instance's old one.
        governorate = attrs["governorate"] if "governorate" in attrs else (
            self.instance.governorate if self.instance else None
        )
        city = attrs["city"] if "city" in attrs else (
            self.instance.city if self.instance and self.instance.city_id
            else None
        )
        if governorate and city and city.governorate_id != governorate.id:
            raise serializers.ValidationError(
                "City does not belong to the governorate."
            )
        return attrs


class WholesaleApplicationSerializer(serializers.ModelSerializer):
    class Meta:
        model = WholesaleApplication
        fields = [
            "id", "business_name", "commercial_register", "tax_id",
            "estimated_monthly_volume", "notes", "status",
            "reviewed_by", "reviewed_at", "review_notes", "created_at",
        ]
        read_only_fields = [
            "id", "status", "reviewed_by", "reviewed_at", "review_notes",
            "created_at",
        ]


class WholesaleReviewSerializer(serializers.Serializer):
    approve = serializers.BooleanField()
    notes = serializers.CharField(required=False, allow_blank=True, max_length=500)
