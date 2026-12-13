import hashlib
import hmac
import json
from decimal import Decimal

import pytest
from django.test import override_settings

from apps.orders.services import add_to_cart, checkout
from apps.payments.models import PaymentAttempt, PaymentTransaction, WebhookEvent
from apps.payments.services import (
    create_payment_attempt, mark_cod_collected, process_refund, request_refund,
)

pytestmark = pytest.mark.django_db


def _delivered_order(api_client, customer, staff, stocked_product, address,
                     shipping_rate):
    api_client.force_authenticate(customer)
    api_client.post("/api/v1/cart/items/", {
        "product": stocked_product.pk, "quantity": 1,
    }, format="json")
    created = api_client.post("/api/v1/checkout/", {
        "idempotency_key": "pay-1", "delivery_method": "DELIVERY",
        "address": address.pk,
    }, format="json")
    order_id = created.data["id"]
    api_client.force_authenticate(staff)
    for target in ("CONFIRMED", "PREPARING", "SHIPPED", "DELIVERED"):
        api_client.post(f"/api/v1/orders/{order_id}/transition/",
                        {"status": target}, format="json")
    from apps.orders.models import Order

    return Order.objects.get(pk=order_id)


def test_cod_collection_flow(api_client, customer, staff, stocked_product,
                             address, shipping_rate):
    order = _delivered_order(api_client, customer, staff, stocked_product,
                             address, shipping_rate)
    attempt = PaymentAttempt.objects.get(order=order)
    collected = mark_cod_collected(actor=staff, attempt=attempt)
    assert collected.status == "CONFIRMED"
    txn = PaymentTransaction.objects.get(attempt=attempt)
    assert txn.type == "CHARGE" and txn.status == "SUCCESS"
    assert txn.amount == Decimal("250.00")  # 200 + 50 shipping


def test_cod_cannot_be_collected_before_delivery(customer, staff,
                                                 stocked_product, address,
                                                 shipping_rate):
    from django.core.exceptions import ValidationError

    add_to_cart(user=customer, product=stocked_product, quantity=1)
    order, _ = checkout(user=customer, idempotency_key="cod-early",
                        delivery_method="DELIVERY", address=address)
    attempt = create_payment_attempt(order=order, method="COD")
    with pytest.raises(ValidationError):
        mark_cod_collected(actor=staff, attempt=attempt)


def test_customer_cannot_record_cod_collection(customer, staff,
                                               stocked_product, address,
                                               shipping_rate):
    from django.core.exceptions import PermissionDenied

    # Customer attempting collection on their own attempt.
    add_to_cart(user=customer, product=stocked_product, quantity=1)
    order, _ = checkout(user=customer, idempotency_key="cod-cust",
                        delivery_method="PICKUP", address=None)
    attempt = create_payment_attempt(order=order, method="COD")
    with pytest.raises(PermissionDenied):
        mark_cod_collected(actor=customer, attempt=attempt)


def _sign(body: bytes, secret="test-webhook-secret"):
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


@override_settings(MOCK_WEBHOOK_SECRET="test-webhook-secret")
def test_mock_webhook_confirms_payment(api_client, customer, stocked_product,
                                       address, shipping_rate):
    add_to_cart(user=customer, product=stocked_product, quantity=1)
    order, _ = checkout(user=customer, idempotency_key="wh-1",
                        delivery_method="PICKUP", address=None)
    attempt = create_payment_attempt(order=order, method="MOCK_CARD")
    body = json.dumps({
        "event_id": "evt-1", "type": "payment.confirmed",
        "attempt_id": attempt.pk, "provider_txn_id": "txn-123",
    }).encode()
    resp = api_client.post("/api/v1/payments/webhooks/mock/", data=body,
                           content_type="application/json",
                           HTTP_X_SIGNATURE=_sign(body))
    assert resp.status_code == 200
    attempt.refresh_from_db()
    assert attempt.status == "CONFIRMED"
    assert PaymentTransaction.objects.filter(
        attempt=attempt, provider_transaction_id="txn-123").count() == 1


@override_settings(MOCK_WEBHOOK_SECRET="test-webhook-secret")
def test_mock_webhook_replay_is_idempotent(api_client, customer,
                                           stocked_product, address,
                                           shipping_rate):
    add_to_cart(user=customer, product=stocked_product, quantity=1)
    order, _ = checkout(user=customer, idempotency_key="wh-2",
                        delivery_method="PICKUP", address=None)
    attempt = create_payment_attempt(order=order, method="MOCK_CARD")
    body = json.dumps({
        "event_id": "evt-dup", "type": "payment.confirmed",
        "attempt_id": attempt.pk, "provider_txn_id": "txn-dup",
    }).encode()
    for _ in range(2):
        resp = api_client.post("/api/v1/payments/webhooks/mock/", data=body,
                               content_type="application/json",
                               HTTP_X_SIGNATURE=_sign(body))
        assert resp.status_code == 200
    assert WebhookEvent.objects.filter(event_id="evt-dup").count() == 1
    assert PaymentTransaction.objects.filter(
        attempt=attempt, type="CHARGE").count() == 1


@override_settings(MOCK_WEBHOOK_SECRET="test-webhook-secret")
def test_mock_webhook_bad_signature_rejected(api_client, customer,
                                             stocked_product):
    add_to_cart(user=customer, product=stocked_product, quantity=1)
    order, _ = checkout(user=customer, idempotency_key="wh-3",
                        delivery_method="PICKUP", address=None)
    attempt = create_payment_attempt(order=order, method="MOCK_CARD")
    body = json.dumps({
        "event_id": "evt-bad", "type": "payment.confirmed",
        "attempt_id": attempt.pk, "provider_txn_id": "txn-bad",
    }).encode()
    resp = api_client.post("/api/v1/payments/webhooks/mock/", data=body,
                           content_type="application/json",
                           HTTP_X_SIGNATURE="0" * 64)
    assert resp.status_code == 401
    attempt.refresh_from_db()
    assert attempt.status == "PENDING"


def test_refund_flow_and_over_refund_protection(api_client, customer, staff,
                                                administrator, stocked_product,
                                                address, shipping_rate):
    from django.core.exceptions import ValidationError

    order = _delivered_order(api_client, customer, staff, stocked_product,
                             address, shipping_rate)
    attempt = PaymentAttempt.objects.get(order=order)
    mark_cod_collected(actor=staff, attempt=attempt)
    # Over-refund is rejected before anything is recorded.
    with pytest.raises(ValidationError):
        request_refund(actor=customer, order=order, amount=Decimal("999.00"))
    refund = request_refund(actor=customer, order=order,
                            amount=Decimal("100.00"), reason="damaged")
    # Customers cannot process refunds.
    from django.core.exceptions import PermissionDenied

    with pytest.raises(PermissionDenied):
        process_refund(actor=customer, refund=refund, approve=True)
    done = process_refund(actor=administrator, refund=refund, approve=True)
    assert done.status == "COMPLETED"
    assert PaymentTransaction.objects.filter(
        attempt=attempt, type="REFUND", status="SUCCESS").count() == 1
    # Remaining paid is 150; a second refund above that is rejected.
    refund2 = request_refund(actor=customer, order=order,
                             amount=Decimal("150.00"))
    with pytest.raises(ValidationError):
        request_refund(actor=customer, order=order, amount=Decimal("150.01"))
    process_refund(actor=administrator, refund=refund2, approve=True)



@override_settings(MOCK_WEBHOOK_SECRET="test-webhook-secret")
def test_mock_webhook_rejects_missing_provider_transaction_id(
        api_client, customer, stocked_product):
    add_to_cart(user=customer, product=stocked_product, quantity=1)
    order, _ = checkout(user=customer, idempotency_key="wh-missing-txn",
                        delivery_method="PICKUP", address=None)
    attempt = create_payment_attempt(order=order, method="MOCK_CARD")
    body = json.dumps({
        "event_id": "evt-missing-txn", "type": "payment.confirmed",
        "attempt_id": attempt.pk,
    }).encode()
    resp = api_client.post("/api/v1/payments/webhooks/mock/", data=body,
                           content_type="application/json",
                           HTTP_X_SIGNATURE=_sign(body))
    assert resp.status_code == 400
    attempt.refresh_from_db()
    assert attempt.status == "PENDING"
    event = WebhookEvent.objects.get(event_id="evt-missing-txn")
    assert event.processed is True


@override_settings(MOCK_WEBHOOK_SECRET="test-webhook-secret")
def test_mock_webhook_does_not_persist_unknown_attempt_event(api_client):
    body = json.dumps({
        "event_id": "evt-unknown-attempt", "type": "payment.confirmed",
        "attempt_id": 99999999, "provider_txn_id": "txn-unknown",
    }).encode()
    resp = api_client.post("/api/v1/payments/webhooks/mock/", data=body,
                           content_type="application/json",
                           HTTP_X_SIGNATURE=_sign(body))
    assert resp.status_code == 404
    assert not WebhookEvent.objects.filter(
        event_id="evt-unknown-attempt").exists()



@override_settings(MOCK_WEBHOOK_SECRET="test-webhook-secret")
def test_mock_webhook_cannot_confirm_cash_on_delivery_attempt(
        api_client, customer, stocked_product):
    add_to_cart(user=customer, product=stocked_product, quantity=1)
    order, _ = checkout(user=customer, idempotency_key="wh-cod-mismatch",
                        delivery_method="PICKUP", address=None)
    attempt = create_payment_attempt(order=order, method="COD")
    body = json.dumps({
        "event_id": "evt-cod-mismatch", "type": "payment.confirmed",
        "attempt_id": attempt.pk, "provider_txn_id": "txn-cod-mismatch",
    }).encode()
    resp = api_client.post("/api/v1/payments/webhooks/mock/", data=body,
                           content_type="application/json",
                           HTTP_X_SIGNATURE=_sign(body))
    assert resp.status_code == 400
    attempt.refresh_from_db()
    assert attempt.status == "PENDING"
    assert not WebhookEvent.objects.filter(
        event_id="evt-cod-mismatch").exists()
