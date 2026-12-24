from django.urls import path
from rest_framework.routers import DefaultRouter

from .classification_views import (
    ClassificationAnalyticsView, ClassificationBulkApplyView,
    ClassificationBulkPreviewView, PriceRangeListView,
    PriceRangeResetView, PriceRangeUpdateView,
)
from .views import BrandViewSet, CategoryViewSet, ProductViewSet, UsedIPhoneViewSet

router = DefaultRouter()
router.register("catalog/categories", CategoryViewSet, basename="categories")
router.register("catalog/brands", BrandViewSet, basename="brands")
router.register("catalog/products", ProductViewSet, basename="products")
router.register("catalog/used-iphones", UsedIPhoneViewSet, basename="used-iphones")

urlpatterns = [
    # Price-segment classification (owner/staff only). Reset must
    # precede the <slug> route so "reset" is never read as a slug.
    path("catalog/price-ranges/", PriceRangeListView.as_view(),
         name="price-ranges"),
    path("catalog/price-ranges/reset/", PriceRangeResetView.as_view(),
         name="price-ranges-reset"),
    path("catalog/price-ranges/<slug:slug>/",
         PriceRangeUpdateView.as_view(), name="price-range-update"),
    path("catalog/classification-analytics/",
         ClassificationAnalyticsView.as_view(),
         name="classification-analytics"),
    # Bulk classification: preview first, apply only with explicit
    # confirmation (owner only, audit-logged).
    path("catalog/classification-bulk/preview/",
         ClassificationBulkPreviewView.as_view(),
         name="classification-bulk-preview"),
    path("catalog/classification-bulk/apply/",
         ClassificationBulkApplyView.as_view(),
         name="classification-bulk-apply"),
    *router.urls,
]
