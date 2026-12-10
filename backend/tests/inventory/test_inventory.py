import pytest
from django.core.exceptions import ValidationError

from apps.inventory import services as stock
from apps.inventory.models import StockLevel, StockMovement

pytestmark = pytest.mark.django_db


def test_adjust_and_available(stocked_product):
    level = StockLevel.objects.get(product=stocked_product)
    assert level.quantity == 20
    assert level.available == 20
    assert StockMovement.objects.filter(stock_level=level).exists()


def test_reserve_and_oversell_prevention(stocked_product):
    stock.reserve_stock(product=stocked_product, quantity=15, reference="T1")
    level = StockLevel.objects.get(product=stocked_product)
    assert level.available == 5
    with pytest.raises(ValidationError):
        stock.reserve_stock(product=stocked_product, quantity=6, reference="T2")
    level.refresh_from_db()
    assert level.reserved == 15


def test_release_and_commit(stocked_product):
    stock.reserve_stock(product=stocked_product, quantity=10, reference="T1")
    stock.release_stock(product=stocked_product, quantity=4, reference="T1")
    level = StockLevel.objects.get(product=stocked_product)
    assert (level.quantity, level.reserved) == (20, 6)
    stock.commit_stock(product=stocked_product, quantity=6, reference="T1")
    level.refresh_from_db()
    assert (level.quantity, level.reserved) == (14, 0)


def test_adjust_cannot_go_negative(stocked_product, owner):
    with pytest.raises(ValidationError):
        stock.adjust_stock(actor=owner, product=stocked_product, delta=-21)
    level = StockLevel.objects.get(product=stocked_product)
    assert level.quantity == 20


def test_customer_cannot_view_stock_api(api_client, customer, stocked_product):
    api_client.force_authenticate(customer)
    assert api_client.get("/api/v1/inventory/stock/").status_code == 403


def test_staff_can_adjust_via_api(api_client, staff, product):
    api_client.force_authenticate(staff)
    resp = api_client.post("/api/v1/inventory/stock/adjust/", {
        "product": product.pk, "delta": 7, "reason": "delivery",
    }, format="json")
    assert resp.status_code == 200
    assert resp.data["quantity"] == 7
