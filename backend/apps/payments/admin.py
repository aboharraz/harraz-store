from django.contrib import admin

from .models import (
    DepositVerification, PaymentAttempt, PaymentTransaction, Refund,
    WebhookEvent,
)


class ReadOnlyAdmin(admin.ModelAdmin):
    """Money/order records are changed only through the service layer
    (audit-logged, validated). Django admin is view-only for them."""

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


for _model in (DepositVerification, PaymentAttempt, PaymentTransaction,
               Refund, WebhookEvent):
    admin.site.register(_model, ReadOnlyAdmin)
