from rest_framework.routers import DefaultRouter

from .views import StockLevelViewSet, StockMovementViewSet, WarehouseViewSet

router = DefaultRouter()
router.register("inventory/warehouses", WarehouseViewSet, basename="warehouses")
router.register("inventory/stock", StockLevelViewSet, basename="stock")
router.register("inventory/movements", StockMovementViewSet, basename="movements")

urlpatterns = router.urls
