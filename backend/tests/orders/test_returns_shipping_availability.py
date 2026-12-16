"""Ahmed 2026-12-16: returns 10%, shipping 40/60, availability
before deposit."""
from decimal import Decimal

import pytest
from django.core.cache import cache
from django.core.exceptions import ValidationError

from apps.orders.models import Order
from apps.orders.services import return_refund_for, shipping_split_for
from apps.payments.services import submit_deposit_evidence

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _clear_throttles():
    cache.clear()
    yield
    cache.clear()


def test_shipping_split_40_60_exact():
    assert shipping_split_for(Decimal("30.00")) == (
        Decimal("18.00"), Decimal("12.00"))
    assert shipping_split_for(Decimal("15.00")) == (
        Decimal("9.00"), Decimal("6.00"))
    # Odd piastres: customer share rounds up, shares sum exactly.
    customer, store = shipping_split_for(Decimal("10.01"))
    assert customer + store == Decimal("10.01")
    assert shipping_split_for(Decimal("0")) == (Decimal("0"), Decimal("0"))


def test_return_refund_deducts_10_percent_change_of_mind():
    refund, deduction = return_refund_for(Decimal("200.00"))
    assert deduction == Decimal("20.00")
    assert refund == Decimal("180.00")


def test_return_refund_defective_never_deducted():
    refund, deduction = return_refund_for(Decimal("200.00"), defective=True)
    assert refund == Decimal("200.00")
    assert deduction == Decimal("0")


def test_deposit_evidence_blocked_until_availability_confirmed(
        api_client, product, governorate, customer):
    from apps.shipping.models import DeliveryArea

    area = DeliveryArea.objects.filter(
        governorate=governorate, name_ar="جديلة").first()
    payload = {
        "idempotency_key": "avail-1-00000000", "recipient_name": "Buyer",
        "phone": "01012345678", "governorate_id": governorate.pk,
        "address": "12 Nile St", "notes": "",
        "items": [{"product_id": product.pk, "quantity": 1}],
    }
    if area is not None:
        payload["delivery_area_id"] = area.pk
    resp = api_client.post("/api/v1/orders/guest-checkout/", payload,
                           format="json")
    assert resp.status_code == 201, resp.data
    assert resp.data["availability_confirmed"] is False
    assert resp.data["deposit_due_now"] is False
    order = Order.objects.get(number=resp.data["number"])
    order.user = customer
    order.save(update_fields=["user"])
    with pytest.raises(ValidationError, match="Availability"):
        submit_deposit_evidence(
            actor=customer, order=order, channel="VODAFONE_CASH",
            payment_reference="ref-avail-1")
    # Store confirms availability -> deposit evidence accepted.
    order.status = "CONFIRMED"
    order.save(update_fields=["status"])
    record = submit_deposit_evidence(
        actor=customer, order=order, channel="VODAFONE_CASH",
        payment_reference="ref-avail-1")
    assert record.amount == order.deposit_amount
