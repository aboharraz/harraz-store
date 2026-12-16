from decimal import Decimal

import pytest

from apps.orders.services import add_to_cart, checkout
from apps.payments.services import create_payment_attempt, mark_cod_collected

pytestmark = pytest.mark.django_db


def test_analytics_are_owner_only(api_client, administrator, customer):
    for user in (administrator, customer):
        api_client.force_authenticate(user)
        assert api_client.get("/api/v1/analytics/overview/").status_code == 403
    api_client.force_authenticate(user=None)
    assert api_client.get("/api/v1/analytics/overview/").status_code in (401, 403)


def test_overview_and_profit_definitions(api_client, owner, customer, staff,
                                         stocked_product, address,
                                         shipping_rate):
    add_to_cart(user=customer, product=stocked_product, quantity=1)
    order, _ = checkout(user=customer, idempotency_key="an-1",
                        delivery_method="DELIVERY", address=address)
    # 1 x case @200 retail + customer 60% of 50 shipping (=30)
    # = 230 revenue; cost 100. (40/60 split, Ahmed 2026-12-16.)
    api_client.force_authenticate(owner)
    overview = api_client.get("/api/v1/analytics/overview/").data
    assert overview["orders_count"] == 1
    assert Decimal(str(overview["gross_order_revenue_egp"])) == Decimal("230.00")
    profit = api_client.get("/api/v1/analytics/profit/").data
    assert Decimal(str(profit["gross_profit_on_costed_items_egp"])) == Decimal("100.00")
    assert profit["cost_coverage_percent"] == 100.0
    # Revenue is never labelled profit in the overview payload.
    assert "profit" not in str(overview).lower()


def test_collected_revenue_counts_only_confirmed_money(api_client, owner,
                                                        customer, staff,
                                                        stocked_product,
                                                        address,
                                                        shipping_rate):
    add_to_cart(user=customer, product=stocked_product, quantity=1)
    order, _ = checkout(user=customer, idempotency_key="an-2",
                        delivery_method="PICKUP", address=None)
    attempt = create_payment_attempt(order=order, method="COD")
    api_client.force_authenticate(owner)
    before = api_client.get("/api/v1/analytics/overview/").data
    assert Decimal(str(before["collected_revenue_egp"])) == Decimal("0")
    # Deliver then collect the cash.
    from apps.orders.services import transition_order

    for target in ("CONFIRMED", "PREPARING", "SHIPPED", "DELIVERED"):
        transition_order(actor=staff, order=order, new_status=target)
    mark_cod_collected(actor=staff, attempt=attempt)
    after = api_client.get("/api/v1/analytics/overview/").data
    assert Decimal(str(after["collected_revenue_egp"])) == Decimal("200.00")


def test_inventory_and_customer_stats(api_client, owner, stocked_product,
                                      customer):
    api_client.force_authenticate(owner)
    inv = api_client.get("/api/v1/analytics/inventory/").data
    assert Decimal(str(inv["inventory_valuation_at_cost_egp"])) == Decimal("2000.00")
    stats = api_client.get("/api/v1/analytics/customers/").data
    assert stats["total_customers"] >= 1
