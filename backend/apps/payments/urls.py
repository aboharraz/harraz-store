from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    DepositVerificationViewSet, PaymentAttemptViewSet, RefundViewSet,
    mock_webhook_view,
)

router = DefaultRouter()
router.register("payments/attempts", PaymentAttemptViewSet, basename="payment-attempts")
router.register("payments/refunds", RefundViewSet, basename="refunds")
router.register("payments/verifications", DepositVerificationViewSet, basename="deposit-verifications")

urlpatterns = [
    path("payments/webhooks/mock/", mock_webhook_view, name="mock-webhook"),
    *router.urls,
]
