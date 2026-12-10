from rest_framework.routers import DefaultRouter

from .views import BrandViewSet, CategoryViewSet, ProductViewSet, UsedIPhoneViewSet

router = DefaultRouter()
router.register("catalog/categories", CategoryViewSet, basename="categories")
router.register("catalog/brands", BrandViewSet, basename="brands")
router.register("catalog/products", ProductViewSet, basename="products")
router.register("catalog/used-iphones", UsedIPhoneViewSet, basename="used-iphones")

urlpatterns = router.urls
