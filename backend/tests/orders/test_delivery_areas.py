"""Al-Dahshan delivery areas (2026-12-13): 226 Dakahlia areas seeded,
area fee resolved server-side, tampered client fee ignored, other
governorates honest-unknown, admin editor."""
from decimal import Decimal

import pytest
from django.core.cache import cache

from apps.orders.models import Order
from apps.shipping.areas_data import DAHSHAN_DAKAHLIA_AREAS
from apps.shipping.models import DeliveryArea, Governorate

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _clear_throttles():
    cache.clear()
    yield
    cache.clear()


def _area(name):
    return DeliveryArea.objects.get(
        governorate__name="Dakahlia", name_ar=name)


def _guest(api_client, product, governorate, key, area=None, qty=1,
           **extra):
    payload = {
        "idempotency_key": key.ljust(16, "0"), "recipient_name": "Buyer",
        "phone": "01012345678", "governorate_id": governorate.pk,
        "address": "Street 1",
        "items": [{"product_id": product.pk, "quantity": qty}],
        **extra,
    }
    if area is not None:
        payload["delivery_area_id"] = area.pk
    return api_client.post("/api/v1/orders/guest-checkout/", payload,
                           format="json")


def test_seed_has_226_areas_with_owner_fees(governorate):
    assert len(DAHSHAN_DAKAHLIA_AREAS) == 226
    assert DeliveryArea.objects.filter(
        governorate=governorate, is_active=True).count() == 226
    # Ahmed correction 01:05: نبروه 15 (not Dahshan نبروة 120) +
    # القرى المجاورة لنبروه 30, both «سعر خاص».
    assert _area("نبروه").fee == Decimal("15.00")
    assert "سعر خاص" in _area("نبروه").note
    assert _area("القرى المجاورة لنبروه").fee == Decimal("30.00")
    assert "سعر خاص" in _area("القرى المجاورة لنبروه").note
    assert not DeliveryArea.objects.filter(name_ar="نبروة").exists()
    assert _area("جديلة").fee == Decimal("30.00")
    assert _area("دكرنس").fee == Decimal("180.00")
    assert _area("البيضا").fee == Decimal("195.00")


def test_public_areas_api_lists_governorate_areas(api_client, governorate):
    resp = api_client.get(
        f"/api/v1/shipping/areas/?governorate={governorate.pk}")
    assert resp.status_code == 200
    assert len(resp.data) == 226
    gadila = [a for a in resp.data if a["name_ar"] == "جديلة"]
    assert gadila and Decimal(gadila[0]["fee"]) == Decimal("30.00")
    # Deactivated areas disappear from the public selector.
    area = _area("جديلة")
    area.is_active = False
    area.save(update_fields=["is_active"])
    resp = api_client.get(
        f"/api/v1/shipping/areas/?governorate={governorate.pk}")
    assert len(resp.data) == 225
    assert not [a for a in resp.data if a["name_ar"] == "جديلة"]


def test_guest_gadila_total_and_deposit(api_client, product, governorate):
    # Product 200 + جديلة 30 = 230, deposit 50% = 115.
    resp = _guest(api_client, product, governorate, "a-gadila",
                  area=_area("جديلة"))
    assert resp.status_code == 201, resp.data
    assert Decimal(resp.data["subtotal"]) == Decimal("200.00")
    assert Decimal(resp.data["shipping_fee"]) == Decimal("18.00")  # 60% of 30
    assert resp.data["shipping_fee_known"] is True
    assert Decimal(resp.data["total"]) == Decimal("218.00")
    assert Decimal(resp.data["deposit_amount"]) == Decimal("109.00")
    assert Decimal(resp.data["remaining_amount"]) == Decimal("109.00")
    assert resp.data["delivery_area_name"] == "جديلة"
    order = Order.objects.get(number=resp.data["number"])
    assert order.delivery_area_name == "جديلة"
    assert order.delivery_area_id == _area("جديلة").pk


def test_guest_dekernes_total_and_deposit(api_client, product, governorate):
    # Product 200 + دكرنس 180 = 380, deposit 190.
    resp = _guest(api_client, product, governorate, "a-dekernes",
                  area=_area("دكرنس"))
    assert resp.status_code == 201, resp.data
    assert Decimal(resp.data["shipping_fee"]) == Decimal("108.00")  # 60% of 180
    assert Decimal(resp.data["total"]) == Decimal("308.00")
    assert Decimal(resp.data["deposit_amount"]) == Decimal("154.00")
    assert resp.data["delivery_area_name"] == "دكرنس"


def test_guest_nabroh_special_fee(api_client, product, governorate):
    # Ahmed override: نبروه 15 (Dahshan نبروة was 120).
    # Product 200 + 15 = 215, deposit 107.50.
    resp = _guest(api_client, product, governorate, "a-nabroh",
                  area=_area("نبروه"))
    assert resp.status_code == 201, resp.data
    assert Decimal(resp.data["shipping_fee"]) == Decimal("9.00")  # 60% of 15
    assert Decimal(resp.data["total"]) == Decimal("209.00")
    assert Decimal(resp.data["deposit_amount"]) == Decimal("104.50")
    assert resp.data["delivery_area_name"] == "نبروه"
    # القرى المجاورة لنبروه is its own selectable area at 30.
    resp = _guest(api_client, product, governorate, "a-nabroh-villages",
                  area=_area("القرى المجاورة لنبروه"))
    assert resp.status_code == 201, resp.data
    assert Decimal(resp.data["shipping_fee"]) == Decimal("18.00")  # 60% of 30
    assert Decimal(resp.data["total"]) == Decimal("218.00")


def test_client_tampered_fee_is_ignored(api_client, product, governorate):
    # A client-sent fee/total/deposit must never change the server
    # figures: جديلة stays 30 whatever the browser claims.
    resp = _guest(api_client, product, governorate, "a-tamper",
                  area=_area("جديلة"),
                  shipping_fee="0.00", fee="0", total="1.00",
                  deposit_amount="0.00")
    assert resp.status_code == 201, resp.data
    assert Decimal(resp.data["shipping_fee"]) == Decimal("18.00")  # 60% of 30
    assert Decimal(resp.data["total"]) == Decimal("218.00")
    assert Decimal(resp.data["deposit_amount"]) == Decimal("109.00")


def test_dakahlia_without_area_is_refused(api_client, product, governorate):
    resp = _guest(api_client, product, governorate, "a-noarea")
    assert resp.status_code == 400
    assert Order.objects.count() == 0


def test_area_from_other_governorate_is_refused(api_client, product,
                                                governorate):
    cairo, _ = Governorate.objects.get_or_create(name="Cairo")
    resp = _guest(api_client, product, cairo, "a-mismatch",
                  area=_area("جديلة"))
    assert resp.status_code == 400
    assert Order.objects.count() == 0


def test_inactive_area_is_refused(api_client, product, governorate):
    area = _area("جديلة")
    area.is_active = False
    area.save(update_fields=["is_active"])
    resp = _guest(api_client, product, governorate, "a-inactive",
                  area=area)
    assert resp.status_code == 400
    assert Order.objects.count() == 0


def test_other_governorate_unknown_fee_label(api_client, product):
    # Cairo: no areas, no rate -> fee unknown, deposit on known total.
    cairo, _ = Governorate.objects.get_or_create(
        name="Cairo", defaults={"name_ar": "القاهرة"})
    resp = _guest(api_client, product, cairo, "a-cairo")
    assert resp.status_code == 201, resp.data
    assert resp.data["shipping_fee_known"] is False
    assert Decimal(resp.data["shipping_fee"]) == Decimal("0")
    assert Decimal(resp.data["total"]) == Decimal("200.00")
    assert Decimal(resp.data["deposit_amount"]) == Decimal("100.00")
    assert resp.data["delivery_area_name"] == ""


def test_registered_checkout_with_area(api_client, customer, product,
                                       address):
    api_client.force_authenticate(customer)
    api_client.post("/api/v1/cart/items/",
                    {"product": product.pk, "quantity": 1}, format="json")
    resp = api_client.post("/api/v1/checkout/", {
        "idempotency_key": "a-reg", "delivery_method": "DELIVERY",
        "address": address.pk,
        "delivery_area_id": _area("دكرنس").pk,
        "shipping_fee": "0.00",  # tampered: ignored
    }, format="json")
    assert resp.status_code == 201, resp.data
    assert Decimal(resp.data["shipping_fee"]) == Decimal("108.00")  # 60% of 180
    assert Decimal(resp.data["total"]) == Decimal("308.00")
    assert Decimal(resp.data["deposit_amount"]) == Decimal("154.00")
    assert resp.data["delivery_area_name"] == "دكرنس"


def test_registered_other_governorate_unknown(api_client, customer,
                                              product):
    from apps.customers.models import Address

    cairo, _ = Governorate.objects.get_or_create(name="Cairo")
    addr = Address.objects.create(
        user=customer, recipient_name="C", phone="01012345678",
        governorate=cairo, street="S")
    api_client.force_authenticate(customer)
    api_client.post("/api/v1/cart/items/",
                    {"product": product.pk, "quantity": 1}, format="json")
    resp = api_client.post("/api/v1/checkout/", {
        "idempotency_key": "a-reg-cairo", "delivery_method": "DELIVERY",
        "address": addr.pk,
    }, format="json")
    assert resp.status_code == 201, resp.data
    assert resp.data["shipping_fee_known"] is False
    assert Decimal(resp.data["total"]) == Decimal("200.00")
    assert Decimal(resp.data["deposit_amount"]) == Decimal("100.00")


def test_admin_area_editor_crud(api_client, owner, customer, governorate):
    staff = owner  # writes are owner/admin only (finding 8)
    # Staff-only.
    assert api_client.get("/api/v1/admin/delivery-areas/").status_code \
        in (401, 403)
    api_client.force_authenticate(customer)
    assert api_client.get("/api/v1/admin/delivery-areas/").status_code \
        in (401, 403)
    api_client.force_authenticate(staff)
    resp = api_client.get(
        f"/api/v1/admin/delivery-areas/?governorate={governorate.pk}")
    assert resp.status_code == 200
    assert resp.data["count"] == 226
    # Search.
    resp = api_client.get("/api/v1/admin/delivery-areas/?q=جديلة")
    assert resp.data["count"] >= 1
    assert all("جديلة" in r["name_ar"] for r in resp.data["results"])
    # Edit fee + deactivate.
    area = _area("جديلة")
    resp = api_client.patch(f"/api/v1/admin/delivery-areas/{area.pk}/",
                            {"fee": "35.00"}, format="json")
    assert resp.status_code == 200, resp.data
    assert Decimal(resp.data["fee"]) == Decimal("35.00")
    resp = api_client.patch(f"/api/v1/admin/delivery-areas/{area.pk}/",
                            {"is_active": False}, format="json")
    assert resp.data["is_active"] is False
    # Add a new area; duplicate name refused.
    resp = api_client.post("/api/v1/admin/delivery-areas/", {
        "governorate_id": governorate.pk, "name_ar": "منطقة اختبار",
        "fee": "40.00"}, format="json")
    assert resp.status_code == 201, resp.data
    resp = api_client.post("/api/v1/admin/delivery-areas/", {
        "governorate_id": governorate.pk, "name_ar": "منطقة اختبار",
        "fee": "40.00"}, format="json")
    assert resp.status_code == 400
    # Negative fee refused.
    resp = api_client.patch(f"/api/v1/admin/delivery-areas/{area.pk}/",
                            {"fee": "-5"}, format="json")
    assert resp.status_code == 400


def test_admin_orders_carry_area_name(api_client, product, governorate,
                                      staff):
    created = _guest(api_client, product, governorate, "a-admin",
                     area=_area("جديلة"))
    assert created.status_code == 201
    api_client.force_authenticate(staff)
    for url in ("/api/v1/admin/orders/",
                "/api/v1/admin/order-completion/?state=pending"):
        resp = api_client.get(url)
        assert resp.status_code == 200
        row = resp.data["results"][0]
        assert row["delivery_area_name"] == "جديلة"
        assert Decimal(row["shipping_fee"]) == Decimal("18.00")
        assert Decimal(row["shipping_store_share"]) == Decimal("12.00")
        assert row["shipping_fee_known"] is True
