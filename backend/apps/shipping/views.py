from rest_framework import viewsets
from rest_framework.permissions import AllowAny

from apps.accounts.permissions import IsOwnerOrAdministrator, IsStaffRole

from .models import City, DeliveryArea, Governorate, Shipment, ShippingRate
from .serializers import (
    CitySerializer, DeliveryAreaSerializer, GovernorateSerializer,
    ShipmentSerializer, ShipmentUpdateSerializer, ShippingRateSerializer,
)


class GovernorateViewSet(viewsets.ReadOnlyModelViewSet):
    def get_throttles(self):
        return []  # public reference data; see catalog note

    queryset = Governorate.objects.prefetch_related("cities").filter(is_active=True)
    serializer_class = GovernorateSerializer
    permission_classes = [AllowAny]
    pagination_class = None


class CityViewSet(viewsets.ReadOnlyModelViewSet):
    def get_throttles(self):
        return []  # public reference data; see catalog note

    serializer_class = CitySerializer
    permission_classes = [AllowAny]
    pagination_class = None

    def get_queryset(self):
        qs = City.objects.filter(is_active=True)
        if self.request.query_params.get("governorate"):
            qs = qs.filter(governorate_id=self.request.query_params["governorate"])
        return qs


class DeliveryAreaViewSet(viewsets.ReadOnlyModelViewSet):
    """Public delivery areas for a governorate (checkout selector).

    GET /shipping/areas/?governorate=<id> — active areas only, with
    the real fee shown to the customer before confirming. Editing is
    staff-only through /admin/delivery-areas/."""

    def get_throttles(self):
        return []  # public reference data; see catalog note

    serializer_class = DeliveryAreaSerializer
    permission_classes = [AllowAny]
    pagination_class = None

    def get_queryset(self):
        qs = DeliveryArea.objects.filter(
            is_active=True, governorate__is_active=True)
        governorate = self.request.query_params.get("governorate")
        if governorate:
            if not str(governorate).isdigit():
                return qs.none()
            qs = qs.filter(governorate_id=governorate)
        return qs


class ShippingRateViewSet(viewsets.ModelViewSet):
    serializer_class = ShippingRateSerializer

    def get_queryset(self):
        qs = ShippingRate.objects.select_related("governorate").all()
        user = self.request.user
        staff = user.is_authenticated and getattr(user, "role", None) in (
            "STAFF", "ADMINISTRATOR", "OWNER")
        return qs if staff else qs.filter(is_active=True)

    def get_throttles(self):
        if self.request.method in ("GET", "HEAD", "OPTIONS"):
            return []
        return super().get_throttles()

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
