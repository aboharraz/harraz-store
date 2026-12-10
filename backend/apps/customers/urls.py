from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import AddressViewSet, MyProfileView, WholesaleApplicationViewSet

router = DefaultRouter()
router.register("customers/addresses", AddressViewSet, basename="addresses")
router.register("customers/wholesale-applications", WholesaleApplicationViewSet,
                basename="wholesale-applications")

urlpatterns = [
    path("customers/me/", MyProfileView.as_view(), name="customers-me"),
    *router.urls,
]
