from decimal import Decimal

import pytest

from apps.inventory.models import StockLevel
from apps.orders.models import Order
from apps.payments.models import PaymentAttempt

pytestmark = pytest.mark.django_db


def _add(api_client, product, qty=1):
    return api_client.post("/api/v1/cart/items/", {
        "product": product.pk, "quantity": qty,
    }, format="json")


def _checkout(api_client, address, key="key-1", method="DELIVERY"):
    payload = {"idempotency_key": key, "delivery_method": method}
    if address is not None:
        payload["address"] = address.pk
    return api_client.post("/api/v1/checkout/", payload, format="json")


def test_cart_and_checkout_totals_are_server_side(api_client, customer,
                                                  stocked_product, address,
                                                  shipping_rate):
    api_client.force_authenticate(customer)
    assert _add(api_client, stocked_product, qty=2).status_code == 201
    resp = _checkout(api_client, address)
    assert resp.status_code == 201
    # 2 x 200 retail + 50 configured shipping fee. Any client-supplied
    # totals would be ignored: the serializer does not accept them.
    assert Decimal(resp.data["subtotal"]) == Decimal("400.00")
    assert Decimal(resp.data["shipping_fee"]) == Decimal("30.00")  # 60% of 50
    assert Decimal(resp.data["shipping_store_share"]) == Decimal("20.00")  # store 40%
    assert Decimal(resp.data["total"]) == Decimal("430.00")
    # Stock reserved, not yet deducted.
    level = StockLevel.objects.get(product=stocked_product)
    assert (level.quantity, level.reserved) == (20, 2)
    # A COD payment attempt was created for the exact total.
    attempt = PaymentAttempt.objects.get(order__number=resp.data["number"])
    assert attempt.method == "COD"
    assert attempt.amount == Decimal("430.00")


def test_checkout_idempotency_returns_same_order(api_client, customer,
                                                 stocked_product, address,
                                                 shipping_rate):
    api_client.force_authenticate(customer)
    _add(api_client, stocked_product, qty=1)
    first = _checkout(api_client, address, key="dup-1")
    assert first.status_code == 201
    second = _checkout(api_client, address, key="dup-1")
    assert second.status_code == 200
    assert second.data["number"] == first.data["number"]
    assert Order.objects.count() == 1
    level = StockLevel.objects.get(product=stocked_product)
    assert level.reserved == 1  # reserved once, not twice


def test_checkout_oversell_is_rejected_atomically(api_client, customer,
                                                  stocked_product, address,
                                                  shipping_rate):
    api_client.force_authenticate(customer)
    _add(api_client, stocked_product, qty=21)  # only 20 in stock
    resp = _checkout(api_client, address)
    assert resp.status_code == 400
    assert Order.objects.count() == 0
    level = StockLevel.objects.get(product=stocked_product)
    assert level.reserved == 0


def test_checkout_without_shipping_rate_is_refused(api_client, customer,
                                                   stocked_product, address):
    # No ShippingRate fixture: delivery fee is never fabricated.
    api_client.force_authenticate(customer)
    _add(api_client, stocked_product, qty=1)
    resp = _checkout(api_client, address)
    assert resp.status_code == 400
    assert Order.objects.count() == 0


def test_checkout_with_other_users_address_forbidden(api_client, customer,
                                                     stocked_product, address,
                                                     shipping_rate, make_user):
    other = make_user()
    api_client.force_authenticate(other)
    _add(api_client, stocked_product, qty=1)
    resp = _checkout(api_client, address)  # address belongs to `customer`
    assert resp.status_code in (400, 403)
    assert Order.objects.count() == 0


def test_order_idor_hidden_from_other_customers(api_client, customer,
                                                stocked_product, address,
                                                shipping_rate, make_user):
    api_client.force_authenticate(customer)
    _add(api_client, stocked_product, qty=1)
    created = _checkout(api_client, address)
    order_id = created.data["id"]
    other = make_user()
    api_client.force_authenticate(other)
    assert api_client.get(f"/api/v1/orders/{order_id}/").status_code == 404


def test_order_lifecycle_and_stock_commit(api_client, customer, staff,
                                          stocked_product, address,
                                          shipping_rate):
    api_client.force_authenticate(customer)
    _add(api_client, stocked_product, qty=3)
    created = _checkout(api_client, address)
    order_id = created.data["id"]
    # Customer cannot confirm their own order.
    resp = api_client.post(f"/api/v1/orders/{order_id}/transition/",
                           {"status": "CONFIRMED"}, format="json")
    assert resp.status_code in (400, 403)
    # Staff walks the lifecycle; invalid jumps are rejected.
    api_client.force_authenticate(staff)
    resp = api_client.post(f"/api/v1/orders/{order_id}/transition/",
                           {"status": "DELIVERED"}, format="json")
    assert resp.status_code == 400
    for target in ("CONFIRMED", "PREPARING", "SHIPPED", "DELIVERED"):
        resp = api_client.post(f"/api/v1/orders/{order_id}/transition/",
                               {"status": target}, format="json")
        assert resp.status_code == 200, target
    level = StockLevel.objects.get(product=stocked_product)
    assert (level.quantity, level.reserved) == (17, 0)


def test_customer_cancel_releases_reservation(api_client, customer,
                                              stocked_product, address,
                                              shipping_rate):
    api_client.force_authenticate(customer)
    _add(api_client, stocked_product, qty=4)
    created = _checkout(api_client, address)
    order_id = created.data["id"]
    resp = api_client.post(f"/api/v1/orders/{order_id}/cancel/", {}, format="json")
    assert resp.status_code == 200
    assert resp.data["status"] == "CANCELLED"
    level = StockLevel.objects.get(product=stocked_product)
    assert (level.quantity, level.reserved) == (20, 0)


def test_wholesale_checkout_uses_wholesale_pricing(api_client, stocked_product,
                                                   address, shipping_rate,
                                                   make_user):
    from apps.accounts.models import Role

    wholesale = make_user(role=Role.WHOLESALE_CUSTOMER,
                          is_wholesale_approved=True)
    from apps.customers.models import Address

    ws_address = Address.objects.create(
        user=wholesale, recipient_name="WS", phone="01012345678",
        governorate=address.governorate, city=address.city, street="S",
    )
    api_client.force_authenticate(wholesale)
    _add(api_client, stocked_product, qty=5)  # MOQ = 5
    resp = _checkout(api_client, ws_address)
    assert resp.status_code == 201
    assert Decimal(resp.data["subtotal"]) == Decimal("750.00")  # 5 x 150
    assert resp.data["is_wholesale"] is True


def test_wholesale_variants_of_same_product_aggregate_toward_moq(
        api_client, stocked_product, address, shipping_rate, make_user):
    """The MOQ is per PRODUCT: two variants of the same product, each
    below the threshold alone (3 < 5), reach it together (6 >= 5) and
    BOTH are priced wholesale. Before the aggregation fix each variant
    line was priced on its own quantity and stayed retail."""
    from apps.accounts.models import Role, User
    from apps.catalog.models import ProductVariant
    from apps.customers.models import Address
    from apps.inventory.services import adjust_stock

    wholesale = make_user(role=Role.WHOLESALE_CUSTOMER,
                          is_wholesale_approved=True)
    ws_address = Address.objects.create(
        user=wholesale, recipient_name="WS", phone="01012345678",
        governorate=address.governorate, city=address.city, street="S",
    )
    v1 = ProductVariant.objects.create(
        product=stocked_product, sku="CASE-001-A", name="Black")
    v2 = ProductVariant.objects.create(
        product=stocked_product, sku="CASE-001-B", name="Blue")
    stock_owner = User.objects.create_superuser(
        email="agg-owner@example.com", password="Str0ng!Passphrase")
    for v in (v1, v2):
        adjust_stock(actor=stock_owner, product=stocked_product,
                     variant=v, delta=10, reason="variant stock")
    api_client.force_authenticate(wholesale)
    for v in (v1, v2):
        resp = api_client.post("/api/v1/cart/items/", {
            "product": stocked_product.pk, "variant": v.pk, "quantity": 3,
        }, format="json")
        assert resp.status_code == 201
    resp = _checkout(api_client, ws_address, key="agg-1")
    assert resp.status_code == 201
    # 6 pieces of ONE product at its wholesale price 150 (not 200 retail).
    assert Decimal(resp.data["subtotal"]) == Decimal("900.00")
    assert resp.data["is_wholesale"] is True
    assert all(Decimal(i["unit_price"]) == Decimal("150.00")
               for i in resp.data["items"])


def test_pickup_checkout_has_no_shipping_fee(api_client, customer,
                                             stocked_product):
    api_client.force_authenticate(customer)
    _add(api_client, stocked_product, qty=1)
    resp = _checkout(api_client, None, key="pickup-1", method="PICKUP")
    assert resp.status_code == 201
    assert Decimal(resp.data["shipping_fee"]) == Decimal("0")


def test_checkout_address_without_city_snapshot(api_client, customer,
                                                stocked_product, governorate,
                                                shipping_rate):
    """City-less address checks out; order snapshot city_name is ''."""
    from apps.customers.models import Address

    addr = Address.objects.create(
        user=customer, recipient_name="No City", phone="01012345678",
        governorate=governorate, city=None, street="Main Street 1")
    api_client.force_authenticate(customer)
    assert _add(api_client, stocked_product, qty=1).status_code == 201
    resp = _checkout(api_client, addr, key="no-city-1")
    assert resp.status_code == 201, resp.data
    assert resp.data["city_name"] == ""
    assert resp.data["governorate_name"] == "Dakahlia"
    order = Order.objects.get(number=resp.data["number"])
    assert order.city_name == ""
