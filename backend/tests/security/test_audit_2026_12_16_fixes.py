"""Regression tests for the 2026-12-16 backend/security audit fixes."""
from decimal import Decimal

import pytest
from django.core.exceptions import PermissionDenied, ValidationError
from django.utils import timezone
from datetime import timedelta

from apps.accounts.models import Role
from apps.accounts.services import assign_role
from apps.catalog.models import Product
from apps.orders.models import Order
from apps.orders.services import expire_reservations, guest_checkout
from apps.payments.services import submit_deposit_evidence

pytestmark = pytest.mark.django_db


def test_administrator_cannot_demote_owner(administrator, owner):
    with pytest.raises(PermissionDenied):
        assign_role(actor=administrator, target=owner,
                    new_role=Role.CUSTOMER)


def test_administrator_cannot_mint_administrator(administrator, customer):
    with pytest.raises(PermissionDenied):
        assign_role(actor=administrator, target=customer,
                    new_role=Role.ADMINISTRATOR)


def test_guest_weak_idempotency_key_rejected(api_client, product, governorate):
    resp = api_client.post("/api/v1/orders/guest-checkout/", {
        "idempotency_key": "1", "recipient_name": "G",
        "phone": "01012345678", "governorate_id": governorate.pk,
        "address": "12 Nile St",
        "items": [{"product_id": product.pk, "quantity": 1}],
    }, format="json")
    assert resp.status_code == 400


def test_guest_open_order_cap_counts_untracked(api_client, product, governorate, shipping_rate, settings):
    settings.GUEST_MAX_OPEN_ORDERS_PER_PHONE = 1
    payload = {
        "idempotency_key": "guest-cap-00000001", "recipient_name": "G",
        "phone": "01012345678", "governorate_id": governorate.pk,
        "address": "12 Nile St",
        "items": [{"product_id": product.pk, "quantity": 1}],
    }
    assert api_client.post(
        "/api/v1/orders/guest-checkout/", payload,
        format="json").status_code == 201
    payload["idempotency_key"] = "guest-cap-00000002"
    resp = api_client.post(
        "/api/v1/orders/guest-checkout/", payload, format="json")
    assert resp.status_code == 400
    assert resp.data["error"]["details"]["limit"] == "open_orders"



def test_deposit_evidence_blocked_on_cancelled_order(customer, product, governorate, shipping_rate):
    order, _, _ = guest_checkout(
        idempotency_key="deposit-cancelled-1", recipient_name="G",
        phone="01012345678", governorate_id=governorate.pk,
        address="12 Nile St",
        items=[{"product_id": product.pk, "quantity": 1}])
    order.user = customer
    order.status = "CANCELLED"
    order.save(update_fields=["user", "status"])
    with pytest.raises(ValidationError):
        submit_deposit_evidence(
            actor=customer, order=order, channel="VODAFONE_CASH",
            payment_reference="ref-cancelled-1")


def test_product_default_moq_is_30(category):
    p = Product.objects.create(
        name="X", slug="x-30", sku="X-30", category=category,
        base_price=Decimal("10.00"))
    assert p.min_wholesale_qty == 30


def test_staff_cannot_export_products(api_client, staff, owner):
    api_client.force_authenticate(staff)
    assert api_client.get(
        "/api/v1/admin/products/export/").status_code == 403
    api_client.force_authenticate(owner)
    assert api_client.get(
        "/api/v1/admin/products/export/").status_code == 200


def test_api_csp_header(api_client):
    resp = api_client.get("/api/v1/health/")
    assert resp.headers["Content-Security-Policy"].startswith(
        "default-src 'none'")
