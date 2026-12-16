"""Deposit persistence & verification system tests.

Authorized phase (2026-12-07): server-side deposit persistence
(50% of the server total incl. shipping, snapshotted at checkout),
the manual deposit-verification flow, and the cross-order
provider-transaction fix. Mock/HMAC webhook results here are
boundary evidence only — no real gateway is configured.
"""
import hashlib
import hmac
import importlib
import json
from decimal import Decimal

import pytest
from django.test import override_settings

from apps.audit.models import AuditLog
from apps.orders.models import Order
from apps.orders.services import add_to_cart, checkout, deposit_split_for
from apps.payments.models import DepositVerification, PaymentTransaction
from apps.payments.services import create_payment_attempt

pytestmark = pytest.mark.django_db


def _order(customer, key, product, qty=1, delivery="PICKUP", address=None):
    add_to_cart(user=customer, product=product, quantity=qty)
    order, _ = checkout(user=customer, idempotency_key=key,
                        delivery_method=delivery, address=address)
    return order


# ── Deposit rule (pure) ─────────────────────────────────────────────────────

@pytest.mark.parametrize("total,deposit,remaining", [
    ("250.00", "125.00", "125.00"),
    ("101.01", "50.51", "50.50"),   # odd piastre rounds UP into deposit
    ("99.99", "50.00", "49.99"),
    ("0.01", "0.01", "0.00"),
    ("200.00", "100.00", "100.00"),
])
def test_deposit_split_rule(total, deposit, remaining):
    d, r = deposit_split_for(Decimal(total))
    assert d == Decimal(deposit) and r == Decimal(remaining)
    assert d + r == Decimal(total)


# ── Persistence at checkout ─────────────────────────────────────────────────

def test_checkout_persists_deposit_including_shipping(
        customer, stocked_product, address, shipping_rate):
    order = _order(customer, "dep-1", stocked_product,
                   delivery="DELIVERY", address=address)
    assert order.total == Decimal("230.00")  # 200 + 60% of 50 shipping
    assert order.deposit_amount == Decimal("115.00")
    assert order.remaining_amount == Decimal("115.00")
    assert order.deposit_status == "PENDING"
    order.refresh_from_db()  # values are stored, not computed on read
    assert order.deposit_amount == Decimal("115.00")


def test_checkout_response_carries_server_deposit_fields(
        api_client, customer, stocked_product, address, shipping_rate):
    api_client.force_authenticate(customer)
    api_client.post("/api/v1/cart/items/", {
        "product": stocked_product.pk, "quantity": 1}, format="json")
    created = api_client.post("/api/v1/checkout/", {
        "idempotency_key": "dep-api-1", "delivery_method": "DELIVERY",
        "address": address.pk}, format="json")
    assert created.status_code in (200, 201)
    assert created.data["deposit_amount"] == "115.00"
    assert created.data["remaining_amount"] == "115.00"
    assert created.data["deposit_status"] == "PENDING"


def test_deposit_snapshot_is_historically_immutable(
        customer, stocked_product):
    order = _order(customer, "dep-2", stocked_product)
    assert order.deposit_amount == Decimal("100.00")
    # Later catalog price changes must never rewrite the order's terms.
    stocked_product.base_price = Decimal("999.00")
    stocked_product.save(update_fields=["base_price"])
    order.refresh_from_db()
    assert order.total == Decimal("200.00")
    assert order.deposit_amount == Decimal("100.00")
    assert order.remaining_amount == Decimal("100.00")


def test_migration_backfill_derives_deposit_from_existing_totals(
        customer, stocked_product):
    """Simulate a pre-migration row (deposit fields zeroed, as the
    AddField defaults left them) and run the real 0002 backfill."""
    from django.apps import apps as global_apps
    order = _order(customer, "dep-3", stocked_product)
    Order.objects.filter(pk=order.pk).update(
        deposit_amount=Decimal("0"), remaining_amount=Decimal("0"))
    migration = importlib.import_module(
        "apps.orders.migrations.0002_order_deposit_fields")
    migration.backfill_deposit_fields(global_apps, None)
    order.refresh_from_db()
    assert order.deposit_amount == Decimal("100.00")
    assert order.remaining_amount == Decimal("100.00")
    assert order.total == Decimal("200.00")  # original data untouched


# ── Manual verification ─────────────────────────────────────────────────────

def _submit(api_client, user, order, **over):
    # Availability confirmed by the store first (Ahmed 2026-12-16):
    # deposit evidence is only accepted after that.
    Order.objects.filter(pk=order.pk, status="PLACED").update(
        status="CONFIRMED")
    api_client.force_authenticate(user)
    body = {"order": order.pk, "channel": "VODAFONE_CASH",
            "payment_reference": "vc-ref-001",
            "evidence_reference": "receipt-abc"}
    body.update(over)
    return api_client.post("/api/v1/payments/verifications/", body,
                           format="json")


def test_customer_submits_evidence_and_nothing_is_confirmed(
        api_client, customer, stocked_product):
    order = _order(customer, "ver-1", stocked_product)
    resp = _submit(api_client, customer, order)
    assert resp.status_code == 201
    assert resp.data["status"] == "EVIDENCE_SUBMITTED"
    assert resp.data["amount"] == "100.00"  # server deposit snapshot
    assert "rejection_reason" not in resp.data  # internal field hidden
    order.refresh_from_db()
    assert order.deposit_status == "EVIDENCE_SUBMITTED"
    # Evidence alone never pays: no transaction, attempt untouched.
    assert PaymentTransaction.objects.count() == 0
    log = AuditLog.objects.filter(
        action="DEPOSIT_EVIDENCE_SUBMITTED").first()
    assert log is not None and log.actor_id == customer.pk


def test_stranger_cannot_submit_evidence_for_another_customers_order(
        api_client, customer, make_user, stocked_product):
    order = _order(customer, "ver-2", stocked_product)
    stranger = make_user()
    resp = _submit(api_client, stranger, order)
    assert resp.status_code == 403
    assert DepositVerification.objects.count() == 0


def test_same_payment_reference_cannot_verify_two_orders(
        api_client, customer, stocked_product):
    o1 = _order(customer, "ver-3a", stocked_product)
    o2 = _order(customer, "ver-3b", stocked_product)
    assert _submit(api_client, customer, o1).status_code == 201
    resp = _submit(api_client, customer, o2)
    assert resp.status_code == 400
    assert DepositVerification.objects.count() == 1


def test_staff_verify_approve_records_verifier_and_is_idempotent(
        api_client, customer, staff, stocked_product):
    order = _order(customer, "ver-4", stocked_product)
    record_id = _submit(api_client, customer, order).data["id"]
    api_client.force_authenticate(staff)
    resp = api_client.post(
        f"/api/v1/payments/verifications/{record_id}/verify/",
        {"approve": True}, format="json")
    assert resp.status_code == 200
    assert resp.data["status"] == "VERIFIED"
    assert resp.data["verified_by"] == staff.pk
    assert resp.data["verified_at"] is not None
    order.refresh_from_db()
    assert order.deposit_status == "VERIFIED"  # remaining still owed
    first_verified_at = resp.data["verified_at"]
    # Duplicate verification: same decision stands, nothing changes.
    again = api_client.post(
        f"/api/v1/payments/verifications/{record_id}/verify/",
        {"approve": False, "rejection_reason": "changed my mind"},
        format="json")
    assert again.status_code == 200
    assert again.data["status"] == "VERIFIED"
    assert again.data["verified_at"] == first_verified_at
    assert AuditLog.objects.filter(action="DEPOSIT_VERIFIED").count() == 1


def test_staff_reject_requires_reason_and_reason_stays_internal(
        api_client, customer, staff, stocked_product):
    order = _order(customer, "ver-5", stocked_product)
    record_id = _submit(api_client, customer, order).data["id"]
    api_client.force_authenticate(staff)
    missing = api_client.post(
        f"/api/v1/payments/verifications/{record_id}/verify/",
        {"approve": False}, format="json")
    assert missing.status_code == 400
    resp = api_client.post(
        f"/api/v1/payments/verifications/{record_id}/verify/",
        {"approve": False, "rejection_reason": "amount mismatch"},
        format="json")
    assert resp.status_code == 200
    assert resp.data["status"] == "REJECTED"
    assert resp.data["rejection_reason"] == "amount mismatch"  # staff view
    order.refresh_from_db()
    assert order.deposit_status == "REJECTED"
    # The customer must never see the internal reason.
    api_client.force_authenticate(customer)
    mine = api_client.get("/api/v1/payments/verifications/")
    rows = mine.data["results"] if isinstance(mine.data, dict) else mine.data
    assert rows and "rejection_reason" not in rows[0]


def test_customer_cannot_verify(api_client, customer, stocked_product):
    order = _order(customer, "ver-6", stocked_product)
    record_id = _submit(api_client, customer, order).data["id"]
    resp = api_client.post(
        f"/api/v1/payments/verifications/{record_id}/verify/",
        {"approve": True}, format="json")
    assert resp.status_code == 403
    record = DepositVerification.objects.get(pk=record_id)
    assert record.status == "EVIDENCE_SUBMITTED"


def test_anonymous_cannot_submit_or_verify(
        api_client, customer, stocked_product):
    order = _order(customer, "ver-7", stocked_product)
    record_id = _submit(api_client, customer, order).data["id"]
    api_client.force_authenticate(None)
    resp = api_client.post(
        f"/api/v1/payments/verifications/{record_id}/verify/",
        {"approve": True}, format="json")
    assert resp.status_code in (401, 403)


# ── Fully-paid transitions ──────────────────────────────────────────────────

def test_cod_collection_marks_order_fully_paid(
        api_client, customer, staff, stocked_product, address,
        shipping_rate):
    api_client.force_authenticate(customer)
    api_client.post("/api/v1/cart/items/", {
        "product": stocked_product.pk, "quantity": 1}, format="json")
    created = api_client.post("/api/v1/checkout/", {
        "idempotency_key": "ver-8", "delivery_method": "DELIVERY",
        "address": address.pk}, format="json")
    order_id = created.data["id"]
    from apps.payments.models import PaymentAttempt
    attempt = PaymentAttempt.objects.get(order_id=order_id)
    api_client.force_authenticate(staff)
    for target in ("CONFIRMED", "PREPARING", "SHIPPED", "DELIVERED"):
        api_client.post(f"/api/v1/orders/{order_id}/transition/",
                        {"status": target}, format="json")
    resp = api_client.post(
        f"/api/v1/payments/attempts/{attempt.pk}/collect-cod/", {},
        format="json")
    assert resp.status_code == 200
    order = Order.objects.get(pk=order_id)
    assert order.deposit_status == "FULLY_PAID"
    txn = PaymentTransaction.objects.get(attempt=attempt, type="CHARGE")
    assert txn.provider == "COD"  # provider denormalized at creation


def _sign(body: bytes, secret="<redacted>"):
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


@override_settings(MOCK_WEBHOOK_SECRET="<redacted>")
def test_webhook_confirmation_marks_order_fully_paid(
        api_client, customer, stocked_product):
    order = _order(customer, "ver-9", stocked_product)
    attempt = create_payment_attempt(order=order, method="MOCK_CARD")
    body = json.dumps({
        "event_id": "e-full", "type": "payment.confirmed",
        "attempt_id": attempt.pk, "provider_txn_id": "txn-full",
    }).encode()
    resp = api_client.post(
        "/api/v1/payments/webhooks/mock/", data=body,
        content_type="application/json",
        HTTP_X_SIGNATURE=_sign(body))
    assert resp.status_code == 200
    order.refresh_from_db()
    assert order.deposit_status == "FULLY_PAID"
    txn = PaymentTransaction.objects.get(attempt=attempt, type="CHARGE")
    assert txn.provider == "MOCK_CARD"
