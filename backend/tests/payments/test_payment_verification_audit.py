"""Phase 2.1 — Payment Verification Audit tests.

These tests audit the EXISTING payment infrastructure (COD collection
as the only staff verification path, and the MOCK provider webhook
boundary). They are evidence about the existing test/mock boundary
only — they do NOT prove any real gateway (e.g. Fawry) works; Fawry
has no credentials and stays blocked (see test_fawry_provider.py).

The one known gap of the mock boundary (cross-order provider
transaction reuse) was captured as a strict xfail in Phase 2.1 and
is now CLOSED — its test asserts the fixed behaviour directly.
"""
import hashlib
import hmac
import json
from decimal import Decimal

import pytest
from django.test import override_settings

from apps.audit.models import AuditLog
from apps.orders.services import add_to_cart, checkout
from apps.payments.models import PaymentAttempt, PaymentTransaction, WebhookEvent
from apps.payments.services import create_payment_attempt, mark_cod_collected

pytestmark = pytest.mark.django_db


def _sign(body: bytes, secret="test-webhook-secret"):
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


def _order(customer, key, method_delivery="PICKUP", address=None, qty=1,
           product=None):
    add_to_cart(user=customer, product=product, quantity=qty) if product else None
    order, _ = checkout(user=customer, idempotency_key=key,
                        delivery_method=method_delivery, address=address)
    return order


# ── Server-calculated totals (the deposit base) ─────────────────────────────

def test_server_total_includes_shipping_and_ignores_client_totals(
        api_client, customer, stocked_product, address, shipping_rate):
    """The order total is computed by the server (subtotal + configured
    shipping); a bogus client-supplied total is never accepted. The 50%
    deposit is defined on THIS total."""
    api_client.force_authenticate(customer)
    api_client.post("/api/v1/cart/items/", {
        "product": stocked_product.pk, "quantity": 1,
    }, format="json")
    created = api_client.post("/api/v1/checkout/", {
        "idempotency_key": "audit-total-1", "delivery_method": "DELIVERY",
        "address": address.pk, "total": "0.01",  # tampering attempt
    }, format="json")
    assert created.status_code in (200, 201)
    from apps.orders.models import Order
    order = Order.objects.get(pk=created.data["id"])
    assert order.subtotal == Decimal("200.00")
    assert order.shipping_fee == Decimal("30.00")  # 60% of 50
    assert order.shipping_store_share == Decimal("20.00")
    assert order.total == Decimal("230.00")  # NOT the client's 0.01
    assert order.total == order.subtotal + order.shipping_fee


def test_payment_attempt_amount_equals_server_total(
        customer, stocked_product, address, shipping_rate):
    order = _order(customer, "audit-amt-1", "DELIVERY", address,
                   product=stocked_product)
    attempt = create_payment_attempt(order=order, method="COD")
    assert attempt.amount == order.total == Decimal("230.00")


def test_wholesale_order_total_uses_server_wholesale_price(
        make_user, stocked_product):
    """Wholesale totals (the deposit base for wholesale orders) come from
    the server's wholesale price at/above MOQ — never from the client."""
    from apps.accounts.models import Role
    buyer = make_user(role=Role.WHOLESALE_CUSTOMER, is_wholesale_approved=True)
    order = _order(buyer, "audit-ws-1", "PICKUP", None, qty=5,
                   product=stocked_product)
    assert order.is_wholesale is True
    assert order.total == Decimal("150.00") * 5
    attempt = create_payment_attempt(order=order, method="COD")
    assert attempt.amount == order.total


# ── Manual verification (existing COD collection path) ──────────────────────

def _delivered_attempt(api_client, customer, staff, stocked_product,
                       address, shipping_rate, key):
    api_client.force_authenticate(customer)
    api_client.post("/api/v1/cart/items/", {
        "product": stocked_product.pk, "quantity": 1,
    }, format="json")
    created = api_client.post("/api/v1/checkout/", {
        "idempotency_key": key, "delivery_method": "DELIVERY",
        "address": address.pk,
    }, format="json")
    order_id = created.data["id"]
    api_client.force_authenticate(staff)
    for target in ("CONFIRMED", "PREPARING", "SHIPPED", "DELIVERED"):
        api_client.post(f"/api/v1/orders/{order_id}/transition/",
                        {"status": target}, format="json")
    return PaymentAttempt.objects.get(order_id=order_id)


def test_staff_can_collect_cod_via_api_and_audit_is_recorded(
        api_client, customer, staff, stocked_product, address,
        shipping_rate):
    attempt = _delivered_attempt(api_client, customer, staff,
                                 stocked_product, address, shipping_rate,
                                 "audit-mv-1")
    resp = api_client.post(
        f"/api/v1/payments/attempts/{attempt.pk}/collect-cod/", {},
        format="json")
    assert resp.status_code == 200
    attempt.refresh_from_db()
    assert attempt.status == "CONFIRMED"
    log = AuditLog.objects.filter(action="COD_COLLECTED",
                                  target_id=str(attempt.pk)).first()
    assert log is not None
    assert log.actor_id == staff.pk  # verifier identity is recorded


def test_customer_cannot_collect_own_cod_via_api(
        api_client, customer, staff, stocked_product, address,
        shipping_rate):
    attempt = _delivered_attempt(api_client, customer, staff,
                                 stocked_product, address, shipping_rate,
                                 "audit-mv-2")
    api_client.force_authenticate(customer)
    resp = api_client.post(
        f"/api/v1/payments/attempts/{attempt.pk}/collect-cod/", {},
        format="json")
    assert resp.status_code == 403
    attempt.refresh_from_db()
    assert attempt.status == "PENDING"  # never self-confirmed


def test_anonymous_cannot_collect_cod(api_client, customer, staff,
                                      stocked_product, address,
                                      shipping_rate):
    attempt = _delivered_attempt(api_client, customer, staff,
                                 stocked_product, address, shipping_rate,
                                 "audit-mv-3")
    api_client.force_authenticate(None)
    resp = api_client.post(
        f"/api/v1/payments/attempts/{attempt.pk}/collect-cod/", {},
        format="json")
    assert resp.status_code in (401, 403)
    attempt.refresh_from_db()
    assert attempt.status == "PENDING"


def test_duplicate_collection_is_idempotent_no_duplicate_transaction(
        api_client, customer, staff, stocked_product, address,
        shipping_rate):
    attempt = _delivered_attempt(api_client, customer, staff,
                                 stocked_product, address, shipping_rate,
                                 "audit-mv-4")
    first = mark_cod_collected(actor=staff, attempt=attempt)
    second = mark_cod_collected(actor=staff, attempt=first)
    assert second.status == "CONFIRMED"
    assert PaymentTransaction.objects.filter(
        attempt=attempt, type="CHARGE", status="SUCCESS").count() == 1


# ── Automatic verification — MOCK boundary security properties ──────────────

def _mock_attempt(customer, stocked_product, key):
    order = _order(customer, key, "PICKUP", None, product=stocked_product)
    return create_payment_attempt(order=order, method="MOCK_CARD")


def _post_webhook(api_client, payload, sign=True, secret="test-webhook-secret"):
    body = json.dumps(payload).encode()
    headers = {"HTTP_X_SIGNATURE": _sign(body, secret)} if sign else {}
    return api_client.post("/api/v1/payments/webhooks/mock/", data=body,
                           content_type="application/json", **headers), body


@override_settings(MOCK_WEBHOOK_SECRET="test-webhook-secret")
def test_webhook_on_already_confirmed_attempt_does_not_double_charge(
        api_client, customer, stocked_product):
    attempt = _mock_attempt(customer, stocked_product, "audit-wh-1")
    _post_webhook(api_client, {"event_id": "e1", "type": "payment.confirmed",
                               "attempt_id": attempt.pk,
                               "provider_txn_id": "txn-a"})
    resp, _ = _post_webhook(api_client, {
        "event_id": "e2", "type": "payment.confirmed",
        "attempt_id": attempt.pk, "provider_txn_id": "txn-a"})
    assert resp.status_code == 200
    attempt.refresh_from_db()
    assert attempt.status == "CONFIRMED"
    assert PaymentTransaction.objects.filter(
        attempt=attempt, type="CHARGE").count() == 1


@override_settings(MOCK_WEBHOOK_SECRET="test-webhook-secret")
def test_webhook_failed_event_never_downgrades_confirmed(
        api_client, customer, stocked_product):
    attempt = _mock_attempt(customer, stocked_product, "audit-wh-2")
    _post_webhook(api_client, {"event_id": "e1", "type": "payment.confirmed",
                               "attempt_id": attempt.pk,
                               "provider_txn_id": "txn-b"})
    _post_webhook(api_client, {"event_id": "e2", "type": "payment.failed",
                               "attempt_id": attempt.pk})
    attempt.refresh_from_db()
    assert attempt.status == "CONFIRMED"


@override_settings(MOCK_WEBHOOK_SECRET="test-webhook-secret")
def test_webhook_unknown_attempt_is_404_and_confirms_nothing(
        api_client, customer, stocked_product):
    resp, _ = _post_webhook(api_client, {
        "event_id": "e-unknown", "type": "payment.confirmed",
        "attempt_id": 999999, "provider_txn_id": "txn-x"})
    assert resp.status_code == 404
    assert PaymentTransaction.objects.count() == 0


@override_settings(MOCK_WEBHOOK_SECRET="test-webhook-secret")
def test_webhook_payload_amount_is_never_trusted(
        api_client, customer, stocked_product):
    """A signed payload carrying a wrong amount still records the
    SERVER-side attempt amount — the provider-sent amount is not used."""
    attempt = _mock_attempt(customer, stocked_product, "audit-wh-3")
    resp, _ = _post_webhook(api_client, {
        "event_id": "e-amt", "type": "payment.confirmed",
        "attempt_id": attempt.pk, "provider_txn_id": "txn-amt",
        "amount": "0.01"})
    assert resp.status_code == 200
    txn = PaymentTransaction.objects.get(attempt=attempt, type="CHARGE")
    assert txn.amount == attempt.amount == Decimal("200.00")


@override_settings(MOCK_WEBHOOK_SECRET="test-webhook-secret")
def test_webhook_missing_signature_rejected(api_client, customer,
                                            stocked_product):
    attempt = _mock_attempt(customer, stocked_product, "audit-wh-4")
    resp, _ = _post_webhook(api_client, {
        "event_id": "e-nosig", "type": "payment.confirmed",
        "attempt_id": attempt.pk, "provider_txn_id": "txn-nosig"},
        sign=False)
    assert resp.status_code == 401
    attempt.refresh_from_db()
    assert attempt.status == "PENDING"


@override_settings(MOCK_WEBHOOK_SECRET="test-webhook-secret")
def test_one_provider_transaction_cannot_confirm_two_orders(
        api_client, customer, stocked_product):
    """CLOSED GAP (deposit-persistence phase, authorized 2026-12-07):
    was a strict xfail in Phase 2.1 — the same provider_txn_id could
    confirm two orders because uniqueness was per-attempt. Now the
    second delivery is rejected 409, the second attempt stays
    PENDING, exactly one transaction exists, and the rejection is
    audit-logged."""
    a1 = _mock_attempt(customer, stocked_product, "audit-wh-5a")
    a2 = _mock_attempt(customer, stocked_product, "audit-wh-5b")
    _post_webhook(api_client, {"event_id": "e1", "type": "payment.confirmed",
                               "attempt_id": a1.pk,
                               "provider_txn_id": "txn-shared"})
    resp, _ = _post_webhook(api_client, {
        "event_id": "e2", "type": "payment.confirmed",
        "attempt_id": a2.pk, "provider_txn_id": "txn-shared"})
    assert resp.status_code == 409
    a2.refresh_from_db()
    assert a2.status == "PENDING"
    confirmed_with_txn = PaymentTransaction.objects.filter(
        provider_transaction_id="txn-shared", status="SUCCESS").count()
    assert confirmed_with_txn == 1
    log = AuditLog.objects.filter(
        action="PAYMENT_TXN_REUSE_REJECTED",
        target_id=str(a2.pk)).first()
    assert log is not None and log.result == "FAILURE"
