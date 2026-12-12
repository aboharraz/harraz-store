from rest_framework.routers import DefaultRouter

from .views import (
    CityViewSet, DeliveryAreaViewSet, GovernorateViewSet, ShipmentViewSet,
    ShippingRateViewSet,
)

router = DefaultRouter()
router.register("shipping/governorates", GovernorateViewSet, basename="governorates")
router.register("shipping/cities", CityViewSet, basename="cities")
router.register("shipping/rates", ShippingRateViewSet, basename="shipping-rates")
router.register("shipping/areas", DeliveryAreaViewSet, basename="delivery-areas")
router.register("shipping/shipments", ShipmentViewSet, basename="shipments")

urlpatterns = router.urls
