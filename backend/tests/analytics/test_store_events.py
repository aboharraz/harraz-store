"""First-party event ingest: validation, privacy, throttling."""
import hashlib

import pytest
from django.conf import settings
from django.core.cache import cache

from apps.analytics.event_views import (
    StoreEventIngestView, StoreEventIpThrottle, StoreEventThrottle)
from apps.analytics.models import StoreEvent
from apps.catalog.models import Product, ProductStatus

pytestmark = pytest.mark.django_db

URL = "/api/v1/events/"
SESSION = "anon-session-123456"


@pytest.fixture(autouse=True)
def _clear_throttle_cache():
    cache.clear()
    yield
    cache.clear()


def _post(api_client, payload):
    return api_client.post(URL, payload, format="json")


def test_anon_page_view_stored_hashed_without_ip(api_client):
    response = _post(api_client, {
        "event_type": "page_view",
        "session_key": SESSION,
        "path": "/shop/?utm_source=secret#top",
    })
    assert response.status_code == 201
    event = StoreEvent.objects.get()
    assert event.event_type == "page_view"
    assert event.user is None
    assert event.path == "/shop/"
    # Only the SHA-256 hash is stored — never the raw session key.
    assert event.session_key_hash == hashlib.sha256(
        SESSION.encode()).hexdigest()
    assert SESSION not in event.session_key_hash
    field_names = {f.name for f in StoreEvent._meta.fields}
    assert not any("ip" in name for name in field_names)


def test_product_view_inherits_category_and_user(api_client, customer,
                                                  product):
    api_client.force_authenticate(customer)
    response = _post(api_client, {
        "event_type": "product_view",
        "product_id": product.pk,
        "session_key": SESSION,
        "path": f"/products/{product.slug}/",
    })
    assert response.status_code == 201
    event = StoreEvent.objects.get()
    assert event.product_id == product.pk
    assert event.category_slug == product.category.slug
    assert event.user_id == customer.pk


def test_search_term_normalized_and_zero_results_kept(api_client):
    response = _post(api_client, {
        "event_type": "search",
        "search_term": "  USB   Cable ",
        "results_count": 0,
        "session_key": SESSION,
        "path": "/search/",
    })
    assert response.status_code == 201
    event = StoreEvent.objects.get()
    assert event.search_term == "usb cable"
    assert event.results_count == 0


@pytest.mark.parametrize("payload", [
    # Unknown / sensitive fields are rejected outright.
    {"event_type": "page_view", "session_key": SESSION,
     "cost_price": "10.00"},
    {"event_type": "page_view", "session_key": SESSION,
     "wholesale_price": "10.00"},
    {"event_type": "page_view", "session_key": SESSION,
     "ip_address": "203.0.113.7"},
    {"event_type": "page_view", "session_key": SESSION, "user_id": 1},
    {"event_type": "page_view", "session_key": SESSION,
     "metadata": {"anything": True}},
    # Bad event type / session.
    {"event_type": "purchase", "session_key": SESSION},
    {"event_type": "page_view"},
    {"event_type": "page_view", "session_key": "short"},
    # Product rules.
    {"event_type": "product_view", "session_key": SESSION},
    {"event_type": "add_to_cart", "session_key": SESSION},
    {"event_type": "product_view", "session_key": SESSION,
     "product_id": 999999},
    # Search rules.
    {"event_type": "search", "session_key": SESSION, "results_count": 3},
    {"event_type": "search", "session_key": SESSION,
     "search_term": "case"},
    {"event_type": "search", "session_key": SESSION,
     "search_term": "case", "results_count": -1},
    {"event_type": "search", "session_key": SESSION,
     "search_term": "x" * 121, "results_count": 0},
    {"event_type": "page_view", "session_key": SESSION,
     "search_term": "case"},
    {"event_type": "page_view", "session_key": SESSION,
     "results_count": 5},
    # Category / path rules.
    {"event_type": "page_view", "session_key": SESSION,
     "category_slug": "no-such-category"},
    {"event_type": "page_view", "session_key": SESSION,
     "path": "https://evil.example/phish"},
    {"event_type": "page_view", "session_key": SESSION,
     "path": "relative/path"},
])
def test_ingest_rejects_invalid_payloads(api_client, payload):
    response = _post(api_client, payload)
    assert response.status_code == 400
    assert StoreEvent.objects.count() == 0


def test_ingest_rejects_draft_product(api_client, category):
    draft = Product.objects.create(
        name="Draft", slug="draft-x", sku="DRAFT-X", category=category,
        base_price="10.00", status=ProductStatus.DRAFT)
    response = _post(api_client, {
        "event_type": "product_view", "product_id": draft.pk,
        "session_key": SESSION})
    assert response.status_code == 400
    assert StoreEvent.objects.count() == 0


def test_throttle_config_is_scoped_120_per_minute():
    rates = settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]
    assert rates["store_events"] == "120/min"
    assert StoreEventIngestView.throttle_scope == "store_events"
    assert StoreEventIngestView.throttle_classes == [
        StoreEventThrottle, StoreEventIpThrottle]


def test_throttle_actually_limits(api_client, monkeypatch):
    monkeypatch.setitem(
        StoreEventThrottle.THROTTLE_RATES, "store_events", "2/min")
    payload = {"event_type": "page_view", "session_key": SESSION,
               "path": "/"}
    assert _post(api_client, payload).status_code == 201
    assert _post(api_client, payload).status_code == 201
    assert _post(api_client, payload).status_code == 429
    assert StoreEvent.objects.count() == 2


def test_traffic_source_and_device_bucketed_privately(api_client):
    response = api_client.post(
        URL,
        {"event_type": "page_view", "session_key": SESSION, "path": "/",
         "traffic_source": "tiktok"},
        format="json",
        HTTP_USER_AGENT="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Mobile/15E148")
    assert response.status_code == 201
    event = StoreEvent.objects.get()
    assert event.traffic_source == "tiktok"
    assert event.device_type == "mobile"
    # No raw referrer/UTM/UA/IP field exists to leak into.
    field_names = {f.name for f in StoreEvent._meta.fields}
    assert not field_names & {"referrer", "utm_source", "user_agent", "ip"}


def test_referrer_domain_exact_site_hostname_only(api_client):
    response = _post(api_client, {
        "event_type": "page_view", "session_key": SESSION, "path": "/",
        "traffic_source": "facebook",
        "referrer_domain": "L.Facebook.com."})
    assert response.status_code == 201
    assert StoreEvent.objects.get().referrer_domain == "l.facebook.com"


def test_referrer_domain_rejects_urls_and_ips(api_client):
    for bad in ("https://facebook.com/post/1", "facebook.com/post",
                "facebook.com?x=1", "user@facebook.com", "facebook.com:443",
                "192.168.1.1", "localhost", "my_site.local", "facebook"):
        response = _post(api_client, {
            "event_type": "page_view", "session_key": SESSION,
            "referrer_domain": bad})
        assert response.status_code == 400, bad
    assert StoreEvent.objects.count() == 0


def test_traffic_source_rejects_raw_values(api_client):
    for bad in ("https://facebook.com/post/1", "my-secret-campaign", "fbclid123"):
        response = _post(api_client, {
            "event_type": "page_view", "session_key": SESSION,
            "traffic_source": bad})
        assert response.status_code == 400
    assert StoreEvent.objects.count() == 0


def test_device_desktop_and_tablet(api_client):
    api_client.post(URL, {"event_type": "page_view", "session_key": SESSION},
                    format="json",
                    HTTP_USER_AGENT="Mozilla/5.0 (Windows NT 10.0; Win64; x64)")
    api_client.post(URL, {"event_type": "page_view",
                          "session_key": SESSION + "2"},
                    format="json",
                    HTTP_USER_AGENT="Mozilla/5.0 (iPad; CPU OS 17_0)")
    assert list(StoreEvent.objects.order_by("id")
                .values_list("device_type", flat=True)) == ["desktop", "tablet"]
