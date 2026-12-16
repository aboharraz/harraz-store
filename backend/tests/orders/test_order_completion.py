"""«إتمام الطلبات» ✓/✗ (Ahmed 2026-12-13): pending queue, exactly-once
decision, stock commit/release, history with result+time+decider."""
import pytest

from apps.audit.models import AuditLog
from apps.inventory.models import StockLevel
from apps.inventory.services import adjust_stock
from apps.orders.models import Order

pytestmark = pytest.mark.django_db


def _guest(api_client, product, governorate, key="c-1", qty=2):
    # Dakahlia requires a delivery area (Al-Dahshan areas): جديلة.
    from apps.shipping.models import DeliveryArea

    area = DeliveryArea.objects.get(governorate=governorate,
                                    name_ar="جديلة")
    return api_client.post("/api/v1/orders/guest-checkout/", {
        "idempotency_key": key.ljust(16, "0"), "recipient_name": "Buyer",
        "phone": "01012345678", "governorate_id": governorate.pk,
        "delivery_area_id": area.pk,
        "address": "Street 1",
        "items": [{"product_id": product.pk, "quantity": qty}],
    }, format="json")


def test_pending_queue_then_check_completes_exactly_once(
        api_client, product, governorate, owner, staff):
    adjust_stock(actor=staff, product=product, delta=5, reason="init")
    created = _guest(api_client, product, governorate)
    assert created.status_code == 201
    oid = created.data["id"]
    assert StockLevel.objects.get(product=product).reserved == 2

    api_client.force_authenticate(owner)
    pending = api_client.get("/api/v1/admin/order-completion/")
    assert pending.status_code == 200
    assert [r["id"] for r in pending.data["results"]] == [oid]
    assert pending.data["results"][0]["number"] == created.data["number"]

    done = api_client.post(f"/api/v1/admin/orders/{oid}/completion/",
                           {"completed": True}, format="json")
    assert done.status_code == 200, done.data
    assert done.data["status"] == "CONFIRMED"
    assert done.data["completion_decision"] == "COMPLETED"
    assert done.data["completion_decided_at"]
    assert done.data["completion_decided_by"] == owner.email
    level = StockLevel.objects.get(product=product)
    assert (level.quantity, level.reserved) == (3, 0)  # committed once

    # Second decision refused — no double stock commit.
    again = api_client.post(f"/api/v1/admin/orders/{oid}/completion/",
                            {"completed": True}, format="json")
    assert again.status_code == 400
    level.refresh_from_db()
    assert (level.quantity, level.reserved) == (3, 0)

    # Out of pending, into history with result/time/who.
    assert api_client.get(
        "/api/v1/admin/order-completion/").data["count"] == 0
    history = api_client.get(
        "/api/v1/admin/order-completion/?state=history").data
    assert [r["id"] for r in history["results"]] == [oid]
    assert history["results"][0]["completion_decision"] == "COMPLETED"
    assert AuditLog.objects.filter(
        action="ORDER_COMPLETION_CONFIRMED", target_id=oid).exists()


def test_cross_cancels_and_releases_reservation(
        api_client, product, governorate, owner, staff):
    adjust_stock(actor=staff, product=product, delta=5, reason="init")
    created = _guest(api_client, product, governorate, key="c-2")
    oid = created.data["id"]
    api_client.force_authenticate(owner)
    done = api_client.post(f"/api/v1/admin/orders/{oid}/completion/",
                           {"completed": False}, format="json")
    assert done.status_code == 200, done.data
    assert done.data["status"] == "CANCELLED"
    assert done.data["completion_decision"] == "NOT_COMPLETED"
    level = StockLevel.objects.get(product=product)
    assert (level.quantity, level.reserved) == (5, 0)  # released
    order = Order.objects.get(pk=oid)
    assert order.completion_decided_by == owner
    assert order.completion_decided_at is not None


def test_completion_endpoints_staff_only_and_validated(
        api_client, product, governorate, customer):
    created = _guest(api_client, product, governorate, key="c-3")
    oid = created.data["id"]
    api_client.force_authenticate(user=None)
    assert api_client.get(
        "/api/v1/admin/order-completion/").status_code in (401, 403)
    assert api_client.post(f"/api/v1/admin/orders/{oid}/completion/",
                           {"completed": True},
                           format="json").status_code in (401, 403)
    api_client.force_authenticate(customer)
    assert api_client.get(
        "/api/v1/admin/order-completion/").status_code == 403
    assert api_client.post(f"/api/v1/admin/orders/{oid}/completion/",
                           {"completed": True},
                           format="json").status_code == 403
    assert Order.objects.get(pk=oid).status == "PLACED"
