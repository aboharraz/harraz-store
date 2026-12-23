"""Supplier two-letter codes (Ahmed, 2026-12-23).

Public API exposes only the code (never the company name, never
cost/wholesale to anon); blank means unassigned; staff can assign
via PATCH, invalid codes are rejected, customers cannot write.
"""
import pytest

from apps.catalog.models import SupplierCode

pytestmark = pytest.mark.django_db


def test_default_blank_and_public_api_exposes_code_only(api_client, product):
    assert product.supplier_code == ""
    resp = api_client.get(f"/api/v1/catalog/products/{product.pk}/")
    assert resp.status_code == 200
    assert resp.data["supplier_code"] == ""
    assert "cost_price" not in resp.data
    assert "wholesale_price" not in resp.data
    for name in ("فوكس", "طاهر المحمدي"):
        assert name not in str(resp.data)


def test_staff_assigns_and_invalid_rejected(api_client, product, staff, customer):
    url = f"/api/v1/catalog/products/{product.pk}/"
    api_client.force_authenticate(customer)
    assert api_client.patch(url, {"supplier_code": "FX"}, format="json").status_code == 403
    api_client.force_authenticate(staff)
    resp = api_client.patch(url, {"supplier_code": "FX"}, format="json")
    assert resp.status_code == 200
    product.refresh_from_db()
    assert product.supplier_code == SupplierCode.FX
    resp = api_client.patch(url, {"supplier_code": "ZZ"}, format="json")
    assert resp.status_code == 400
    resp = api_client.patch(url, {"supplier_code": ""}, format="json")
    assert resp.status_code == 200
