"""Guest-checkout limit contract (security finding 4, 2026-12-14).

The anti-hoarding caps must answer with an actionable 400
(error.code == "guest_limit" + details.limit) so the storefront can tell
the guest what to do; a generic "request could not be processed" left
the customer retrying an order that could never succeed.
"""
from decimal import Decimal

import pytest
from django.core.cache import cache

from apps.orders.models import Order

from tests.orders.test_guest_checkout_repair import _guest

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _clear_cache():
    cache.clear()
    yield
    cache.clear()


def _assert_guest_limit(resp, limit):
    assert resp.status_code == 400, resp.content
    body = resp.json()
    assert body["error"]["code"] == "guest_limit", body
    assert body["error"]["details"] == {"limit": limit}, body
    assert body["error"]["message"], "the message must explain the limit"


def test_per_line_cap_is_actionable(api_client, stocked_product, governorate):
    resp = _guest(api_client, stocked_product, governorate, key="lim-line",
                  qty=11)
    _assert_guest_limit(resp, "units_per_line")


def test_per_order_cap_is_actionable(api_client, stocked_product,
                                     governorate):
    # Three duplicate lines of 10 = 30 units of one item: duplicate
    # lines aggregate toward the per-line cap (audit 2026-12-16), so
    # units_per_line fires before the per-order cap.
    resp = api_client.post("/api/v1/orders/guest-checkout/", {
        "idempotency_key": "lim-order-000000", "recipient_name": "Guest Buyer",
        "phone": "01012345678", "governorate_id": governorate.pk,
        "address": "12 Nile St", "notes": "",
        "items": [{"product_id": stocked_product.pk, "quantity": 10}]
                 * 3,
    }, format="json")
    _assert_guest_limit(resp, "units_per_line")


def test_open_order_cap_is_actionable(api_client, stocked_product,
                                      governorate):
    for i in range(2):
        assert _guest(api_client, stocked_product, governorate,
                      key=f"lim-open-{i}", qty=1).status_code == 201
    assert Order.objects.count() == 2
    resp = _guest(api_client, stocked_product, governorate, key="lim-open-3",
                  qty=1)
    _assert_guest_limit(resp, "open_orders")
