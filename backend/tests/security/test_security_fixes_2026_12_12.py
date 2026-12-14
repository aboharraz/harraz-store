"""Regression tests for the 2026-12-12 security-review fixes."""
import hashlib
import io

import pytest
from django.conf import settings
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from apps.catalog.models import Category, Product
from apps.core.middleware import _client_ip
from apps.core.models import StoredFile
from apps.core.throttling import trusted_client_ip

pytestmark = pytest.mark.django_db


class _Req:
    def __init__(self, meta):
        self.META = meta


def test_trusted_ip_ignores_forged_xff_prefix():
    # forged, real-client, cloudflare-edge -> real client
    req = _Req({"HTTP_X_FORWARDED_FOR": "1.2.3.4, 5.6.7.8, 104.23.0.1",
                "REMOTE_ADDR": "10.0.0.1"})
    assert trusted_client_ip(req) == "5.6.7.8"
    assert _client_ip(req) == "5.6.7.8"
    # Rotating the forged prefix must not change the bucket.
    req2 = _Req({"HTTP_X_FORWARDED_FOR": "9.9.9.9, 5.6.7.8, 104.23.0.1",
                 "REMOTE_ADDR": "10.0.0.1"})
    assert trusted_client_ip(req2) == "5.6.7.8"


def test_login_throttle_not_evaded_by_forged_xff(api_client):
    cache.clear()
    codes = []
    for i in range(7):
        resp = api_client.post(
            "/api/v1/auth/login/",
            {"email": "victim@example.com", "password": "wrong-password-1"},
            format="json",
            HTTP_X_FORWARDED_FOR=f"203.0.113.{i}, 198.51.100.9, 104.23.0.1")
        codes.append(resp.status_code)
    assert 429 in codes
    cache.clear()


def test_schema_and_docs_are_staff_only(api_client, customer, staff):
    assert api_client.get("/api/schema/").status_code in (401, 403)
    api_client.force_authenticate(customer)
    assert api_client.get("/api/schema/").status_code == 403
    staff.is_staff = True
    staff.save(update_fields=["is_staff"])
    api_client.force_authenticate(staff)
    assert api_client.get("/api/schema/").status_code == 403  # owner-only now


def test_no_credentialed_cors_preview_regex():
    assert settings.CORS_ALLOWED_ORIGIN_REGEXES == []


def test_stored_html_content_type_served_as_attachment(api_client):
    StoredFile.objects.create(
        name="products/evil.png", content=b"<script>1</script>",
        content_type="text/html", size=18,
        sha256=hashlib.sha256(b"<script>1</script>").hexdigest())
    resp = api_client.get("/media/products/evil.png")
    assert resp.status_code == 200
    assert resp["Content-Type"] == "application/octet-stream"
    assert "attachment" in resp["Content-Disposition"]


def test_inactive_category_hidden_from_public(api_client):
    Category.objects.create(name="Hidden", slug="hidden-cat", is_active=False)
    shown = Category.objects.create(name="Shown", slug="shown-cat", is_active=True)
    # Empty categories are hidden from the public by design (Ahmed's
    # rule): the shown category needs an ACTIVE product to render.
    Product.objects.create(name="P", slug="shown-p", sku="SHOWN-1",
                           category=shown, base_price="10.00",
                           status="ACTIVE")
    slugs = [c["slug"] for c in api_client.get(
        "/api/v1/catalog/categories/").data["results"]]
    assert "shown-cat" in slugs and "hidden-cat" not in slugs


def test_attach_rejects_more_than_10_files(api_client, staff):
    cat = Category.objects.create(name="C", slug="c1")
    product = Product.objects.create(
        name="P", slug="p1", sku="SKU1", category=cat,
        base_price="100.00", wholesale_price="60.00", status="ACTIVE")
    buf = io.BytesIO()
    Image.new("RGB", (4, 4)).save(buf, "PNG")
    files = [SimpleUploadedFile(f"{i}.png", buf.getvalue(),
                                content_type="image/png") for i in range(11)]
    api_client.force_authenticate(staff)
    resp = api_client.post(
        f"/api/v1/catalog/products/{product.pk}/images/",
        {"image": files}, format="multipart")
    assert resp.status_code == 400


def test_product_write_rejects_wholesale_not_below_retail(api_client, staff):
    cat = Category.objects.create(name="C", slug="c2")
    api_client.force_authenticate(staff)
    resp = api_client.post("/api/v1/catalog/products/", {
        "name": "Bad", "slug": "bad", "sku": "BAD1", "category": cat.pk,
        "base_price": "100.00", "wholesale_price": "100.00",
        "status": "ACTIVE"}, format="json")
    assert resp.status_code == 400
    resp = api_client.post("/api/v1/catalog/products/", {
        "name": "Zero", "slug": "zero", "sku": "ZERO1", "category": cat.pk,
        "base_price": "0.00", "status": "ACTIVE"}, format="json")
    assert resp.status_code == 400
