from rest_framework import viewsets
from rest_framework.permissions import AllowAny

from apps.accounts.permissions import IsOwnerOrAdministrator, IsStaffRole

from .models import City, Governorate, Shipment, ShippingRate
from .serializers import (
    CitySerializer, GovernorateSerializer, ShipmentSerializer,
    ShipmentUpdateSerializer, ShippingRateSerializer,
)


class GovernorateViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Governorate.objects.prefetch_related("cities").filter(is_active=True)
    serializer_class = GovernorateSerializer
    permission_classes = [AllowAny]
    pagination_class = None


class CityViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = CitySerializer
    permission_classes = [AllowAny]
    pagination_class = None

    def get_queryset(self):
        qs = City.objects.filter(is_active=True)
        if self.request.query_params.get("governorate"):
            qs = qs.filter(governorate_id=self.request.query_params["governorate"])
        return qs


class ShippingRateViewSet(viewsets.ModelViewSet):
    queryset = ShippingRate.objects.select_related("governorate").all()
    serializer_class = ShippingRateSerializer

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        return [IsOwnerOrAdministrator()]


class ShipmentViewSet(viewsets.ModelViewSet):
    serializer_class = ShipmentSerializer
    permission_classes = [IsStaffRole]

    def get_queryset(self):
        return Shipment.objects.select_related("order").all()

    def get_serializer_class(self):
        if self.action in ("update", "partial_update"):
            return ShipmentUpdateSerializer
        return ShipmentSerializer

    def perform_create(self, serializer):
        serializer.save()
