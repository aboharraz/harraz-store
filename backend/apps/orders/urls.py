from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    CartItemView, CheckoutView, GuestCheckoutView, GuestTrackView,
    InvoiceView,
    MyCartView, OrderViewSet,
)

router = DefaultRouter()
router.register("orders", OrderViewSet, basename="orders")

urlpatterns = [
    path("cart/", MyCartView.as_view(), name="cart"),
    path("cart/items/", CartItemView.as_view(), name="cart-items"),
    path("cart/items/<int:item_id>/", CartItemView.as_view(), name="cart-item-detail"),
    path("checkout/", CheckoutView.as_view(), name="checkout"),
    path("orders/guest-checkout/", GuestCheckoutView.as_view(),
         name="guest-checkout"),
    path("orders/guest-track/", GuestTrackView.as_view(),
         name="guest-track"),
    path("orders/invoice/<str:order_number>/<str:token>/",
         InvoiceView.as_view(), name="order-invoice"),
    *router.urls,
]
