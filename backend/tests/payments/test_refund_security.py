"""Regression tests for payment/refund input and service invariants."""
from decimal import Decimal

import pytest
from django.core.exceptions import ValidationError

from apps.orders.services import add_to_cart, checkout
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
        customer, stocked_product, amount):
    add_to_cart(user=customer, product=stocked_product, quantity=1)
    order, _ = checkout(
        user=customer,
        idempotency_key=f"refund-invalid-{amount}",
        delivery_method="PICKUP",
    )
    with pytest.raises(ValidationError, match="greater than zero"):
        request_refund(actor=customer, order=order, amount=amount)
