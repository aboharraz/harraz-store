from rest_framework import serializers

from .models import City, DeliveryArea, Governorate, Shipment, ShippingRate


class CitySerializer(serializers.ModelSerializer):
    class Meta:
        model = City
        fields = ["id", "name", "name_ar", "governorate", "is_active"]


class GovernorateSerializer(serializers.ModelSerializer):
    cities = CitySerializer(many=True, read_only=True)

    class Meta:
        model = Governorate
        fields = ["id", "name", "name_ar", "is_active", "cities"]


class ShippingRateSerializer(serializers.ModelSerializer):
    governorate_name = serializers.CharField(source="governorate.name",
                                             read_only=True)

    class Meta:
        model = ShippingRate
        fields = [
            "id", "governorate", "governorate_name", "fee",
            "estimated_days_min", "estimated_days_max", "is_active",
        ]


class DeliveryAreaSerializer(serializers.ModelSerializer):
    class Meta:
        model = DeliveryArea
        fields = ["id", "governorate", "name_ar", "fee", "is_active", "note"]


class ShipmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Shipment
        fields = [
            "id", "order", "carrier", "tracking_number", "status",
            "shipped_at", "delivered_at", "notes", "created_at",
        ]
        read_only_fields = ["id", "order", "created_at"]


class ShipmentUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Shipment
        fields = ["carrier", "tracking_number", "status", "notes"]
