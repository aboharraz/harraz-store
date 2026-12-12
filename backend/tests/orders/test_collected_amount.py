from decimal import Decimal
import pytest
from apps.audit.models import AuditLog
from apps.orders.models import Order

pytestmark = pytest.mark.django_db

def make_order(**kw):
    return Order.objects.create(
        idempotency_key=kw.pop("idempotency_key", "c1"),
        recipient_name="Test", phone="01012345678",
        total=Decimal("200"), deposit_amount=Decimal("100"),
        remaining_amount=Decimal("100"), **kw)

def test_owner_sets_collected_partial_then_full(api_client, owner):
    api_client.force_authenticate(owner)
    order = make_order()
    r = api_client.post(f"/api/v1/admin/orders/{order.pk}/collected/",
                        {"collected_amount": "100"}, format="json")
    assert r.status_code == 200, r.data
    assert r.data["collected_amount"] == "100.00"
    assert r.data["collected_remaining"] == "100.00"
    assert r.data["payment_state"] == "PARTIAL"
    assert r.data["deposit_status"] == "VERIFIED"
    r = api_client.post(f"/api/v1/admin/orders/{order.pk}/collected/",
                        {"collected_amount": "200"}, format="json")
    assert r.data["payment_state"] == "FULLY_PAID"
    assert r.data["deposit_status"] == "FULLY_PAID"
    log = AuditLog.objects.filter(action="ORDER_COLLECTED_UPDATED").latest("id")
    assert log.metadata["old"] == "100.00" and log.metadata["new"] == "200.00"
    dash = api_client.get("/api/v1/admin/dashboard/").data
    assert dash["revenue"]["collected"] == "200.00"

def test_collected_validation_and_staff_only(api_client, owner, customer):
    order = make_order(idempotency_key="c2")
    url = f"/api/v1/admin/orders/{order.pk}/collected/"
    assert api_client.post(url, {"collected_amount": "1"}, format="json").status_code in (401, 403)
    api_client.force_authenticate(customer)
    assert api_client.post(url, {"collected_amount": "1"}, format="json").status_code == 403
    api_client.force_authenticate(owner)
    assert api_client.post(url, {"collected_amount": "-1"}, format="json").status_code == 400
    assert api_client.post(url, {"collected_amount": "201"}, format="json").status_code == 400
    assert api_client.post(url, {"collected_amount": "abc"}, format="json").status_code == 400
    order.refresh_from_db(); assert order.collected_amount == 0
