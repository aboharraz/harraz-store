"""Regression tests for payment/refund input and service invariants."""
from decimal import Decimal

import pytest
from django.core.exceptions import ValidationError

from apps.orders.models import Order
from apps.payments.services import request_refund

pytestmark = pytest.mark.django_db


@pytest.mark.parametrize("amount", ["0.00", "-0.01"])
def test_refund_api_rejects_non_positive_amount(api_client, customer, amount):
    api_client.force_authenticate(customer)
    response = api_client.post(
        "/api/v1/payments/refunds/",
        {"order": 1, "amount": amount, "reason": "invalid amount"},
        format="json",
    )
    assert response.status_code == 400
    assert "amount" in response.data


@pytest.mark.parametrize("amount", [Decimal("0.00"), Decimal("-0.01")])
def test_refund_service_rejects_non_positive_amount(
        customer, amount):
    order = Order.objects.create(
        user=customer,
        idempotency_key=f"refund-invalid-{amount}",
        total=Decimal("100.00"),
    )
    with pytest.raises(ValidationError, match="greater than zero"):
        request_refund(actor=customer, order=order, amount=amount)
