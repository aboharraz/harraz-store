from django.contrib import admin

from .models import (
    DepositVerification, PaymentAttempt, PaymentTransaction, Refund,
    WebhookEvent,
)

admin.site.register(DepositVerification)
admin.site.register(PaymentAttempt)
admin.site.register(PaymentTransaction)
admin.site.register(Refund)
admin.site.register(WebhookEvent)
