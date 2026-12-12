"""Staff attach endpoints (images/variants/specs) + DB media storage."""
import io

import pytest
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from apps.catalog.models import ProductImage, ProductVariant, Specification
from apps.core.models import StoredFile

pytestmark = pytest.mark.django_db

def _png_bytes():
    buf = io.BytesIO()
    Image.new("RGB", (4, 4), (10, 20, 30)).save(buf, "PNG")
    return buf.getvalue()


PNG_BYTES = _png_bytes()


def png_upload(name="front.png"):
    return SimpleUploadedFile(name, PNG_BYTES, content_type="image/png")


def test_staff_attaches_image_by_id_and_it_is_served(api_client, staff, product):
    api_client.force_authenticate(staff)
    resp = api_client.post(
        f"/api/v1/catalog/products/{product.pk}/images/",
        {"image": png_upload(), "alt_text": "Front", "sort_order": 0},
        format="multipart")
    assert resp.status_code == 201, resp.data
    assert resp.data[0]["image"].endswith("/media/products/front.png") or \
        "/media/products/front" in resp.data[0]["image"]
    image = ProductImage.objects.get(product=product)
    # Bytes are in the database, not the ephemeral filesystem.
    stored = StoredFile.objects.get(name=image.image.name)
    assert bytes(stored.content) == PNG_BYTES
    # Public serving + ETag revalidation.
    api_client.force_authenticate(None)
    served = api_client.get(f"/media/{image.image.name}")
    assert served.status_code == 200
    assert served["Content-Type"] == "image/png"
    assert served.content == PNG_BYTES
    again = api_client.get(f"/media/{image.image.name}",
                           HTTP_IF_NONE_MATCH=served["ETag"])
    assert again.status_code == 304


def test_staff_attaches_multiple_images_by_sku_with_replace(
        api_client, staff, product):
    api_client.force_authenticate(staff)
    url = f"/api/v1/catalog/products/by-sku/{product.sku}/images/"
    resp = api_client.post(url, {"image": [png_upload("a.png"),
                                           png_upload("b.png")]},
                           format="multipart")
    assert resp.status_code == 201, resp.data
    assert [row["sort_order"] for row in resp.data] == [0, 1]
    assert product.images.count() == 2
    # Re-upload with replace does not duplicate rows at same sort_order.
    resp = api_client.post(
        url, {"image": [png_upload("a2.png"), png_upload("b2.png")],
              "replace": "true"}, format="multipart")
    assert resp.status_code == 201, resp.data
    assert product.images.count() == 2
    assert StoredFile.objects.filter(name__startswith="products/").count() == 2


def test_image_attach_rejects_non_staff_and_bad_files(
        api_client, customer, staff, product):
    url = f"/api/v1/catalog/products/{product.pk}/images/"
    assert api_client.post(url, {"image": png_upload()},
                           format="multipart").status_code in (401, 403)
    api_client.force_authenticate(customer)
    assert api_client.post(url, {"image": png_upload()},
                           format="multipart").status_code == 403
    api_client.force_authenticate(staff)
    bad = SimpleUploadedFile("evil.exe", b"MZ....",
                             content_type="application/octet-stream")
    assert api_client.post(url, {"image": bad},
                           format="multipart").status_code == 400
    fake_png = SimpleUploadedFile("fake.png", b"not an image",
                                  content_type="image/png")
    assert api_client.post(url, {"image": fake_png},
                           format="multipart").status_code == 400
    assert api_client.post(url, {}, format="multipart").status_code == 400
    assert ProductImage.objects.count() == 0


def test_staff_attaches_variant_by_sku_and_id(api_client, staff, customer,
                                              product):
    api_client.force_authenticate(customer)
    url = f"/api/v1/catalog/products/by-sku/{product.sku}/variants/"
    payload = {"sku": "CASE-001-BLK", "name": "Black", "price": "210.00",
               "wholesale_price": "160.00", "cost_price": "100.00"}
    assert api_client.post(url, payload, format="json").status_code == 403
    api_client.force_authenticate(staff)
    resp = api_client.post(url, payload, format="json")
    assert resp.status_code == 201, resp.data
    assert resp.data["sku"] == "CASE-001-BLK"
    assert "cost_price" not in resp.data  # internal, never exposed
    # Duplicate variant SKU and non-positive price are rejected.
    assert api_client.post(url, payload, format="json").status_code == 400
    bad = {**payload, "sku": "CASE-001-WHT", "price": "0"}
    assert api_client.post(url, bad, format="json").status_code == 400
    by_id = api_client.post(
        f"/api/v1/catalog/products/{product.pk}/variants/",
        {"sku": "CASE-001-WHT", "name": "White"}, format="json")
    assert by_id.status_code == 201, by_id.data
    assert ProductVariant.objects.filter(product=product).count() == 2


def test_staff_attaches_specification_upsert(api_client, staff, product):
    api_client.force_authenticate(staff)
    url = f"/api/v1/catalog/products/by-sku/{product.sku}/specifications/"
    resp = api_client.post(url, {"key": "Warranty", "value": "2 years"},
                           format="json")
    assert resp.status_code == 201, resp.data
    resp = api_client.post(url, {"key": "Warranty", "value": "2-year warranty"},
                           format="json")
    assert resp.status_code == 200, resp.data
    assert Specification.objects.filter(product=product).count() == 1
    assert api_client.post(url, {"key": " ", "value": "x"},
                           format="json").status_code == 400
    missing = api_client.post(
        "/api/v1/catalog/products/by-sku/NOPE-404/specifications/",
        {"key": "Warranty", "value": "2 years"}, format="json")
    assert missing.status_code == 404


def test_database_storage_roundtrip_and_private_prefix_not_served(api_client):
    name = default_storage.save(
        "products/roundtrip.png", ContentFile(PNG_BYTES))
    assert default_storage.exists(name)
    assert default_storage.size(name) == len(PNG_BYTES)
    with default_storage.open(name) as fh:
        assert fh.read() == PNG_BYTES
    assert default_storage.url(name) == "/media/products/roundtrip.png"
    # Receipts persist in DB too but are never publicly served.
    default_storage.save("receipts/2026/12/proof.png",
                         ContentFile(PNG_BYTES))
    assert api_client.get("/media/receipts/2026/12/proof.png").status_code == 404
    assert api_client.get("/media/products/../receipts/2026/12/proof.png").status_code == 404
    assert api_client.get("/media/products/missing.png").status_code == 404
    default_storage.delete(name)
    assert not default_storage.exists(name)


def test_product_detail_exposes_absolute_media_url(api_client, staff, product):
    api_client.force_authenticate(staff)
    api_client.post(f"/api/v1/catalog/products/{product.pk}/images/",
                    {"image": png_upload()}, format="multipart")
    api_client.force_authenticate(None)
    resp = api_client.get(f"/api/v1/catalog/products/{product.pk}/")
    assert resp.status_code == 200
    assert resp.data["images"][0]["image"].startswith(
        "http://testserver/media/products/")


def test_oversize_image_rejected(api_client, staff, product):
    api_client.force_authenticate(staff)
    buf = io.BytesIO()
    # Noise image that compresses poorly, padded past the 5MB cap.
    Image.effect_noise((64, 64), 100).convert("RGB").save(buf, "PNG")
    big = SimpleUploadedFile(
        "big.png", buf.getvalue() + b"\0" * (5 * 1024 * 1024),
        content_type="image/png")
    resp = api_client.post(
        f"/api/v1/catalog/products/{product.pk}/images/",
        {"image": big}, format="multipart")
    assert resp.status_code == 400
    assert ProductImage.objects.count() == 0
