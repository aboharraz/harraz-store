"""Customer feedback: submit, honeypot, spam limits, admin inbox."""
import pytest
from django.core.cache import cache

from apps.analytics.models import CustomerFeedback

pytestmark = pytest.mark.django_db

URL = "/api/v1/feedback/"


@pytest.fixture(autouse=True)
def _clear_throttle_cache():
    cache.clear()
    yield
    cache.clear()


def test_anon_feedback_stored(api_client):
    r = api_client.post(URL, {"kind": "improvement",
                              "message": "ضيفوا بحث بالصورة",
                              "page_path": "/shop/?x=1"}, format="json")
    assert r.status_code == 201
    fb = CustomerFeedback.objects.get()
    assert fb.kind == "improvement" and fb.status == "new"
    assert fb.page_path == "/shop/" and fb.user is None


def test_honeypot_stores_nothing(api_client):
    r = api_client.post(URL, {"kind": "opinion", "message": "spam spam spam",
                              "website": "http://spam.example"},
                        format="json")
    assert r.status_code == 201
    assert CustomerFeedback.objects.count() == 0


def test_unknown_field_and_link_spam_rejected(api_client):
    r = api_client.post(URL, {"kind": "opinion", "message": "hello there",
                              "is_admin": True}, format="json")
    assert r.status_code == 400
    r = api_client.post(URL, {"kind": "opinion",
                              "message": "a http://x.co http://y.co www.z.co"},
                        format="json")
    assert r.status_code == 400
    assert CustomerFeedback.objects.count() == 0


def test_throttle_blocks_flood(api_client):
    for i in range(5):
        r = api_client.post(URL, {"kind": "opinion",
                                  "message": f"رأي رقم {i} في المتجر"},
                            format="json")
        assert r.status_code == 201
    r = api_client.post(URL, {"kind": "opinion",
                              "message": "رسالة سادسة في نفس الساعة"},
                        format="json")
    assert r.status_code == 429


def test_admin_inbox_staff_only_and_triage(api_client, customer, staff):
    CustomerFeedback.objects.create(kind="error", message="زرار مش شغال")
    assert api_client.get("/api/v1/admin/feedback/").status_code in (401, 403)
    api_client.force_authenticate(customer)
    assert api_client.get("/api/v1/admin/feedback/").status_code == 403
    api_client.force_authenticate(staff)
    r = api_client.get("/api/v1/admin/feedback/?status=new")
    assert r.status_code == 200 and r.data["count"] == 1
    fb_id = r.data["results"][0]["id"]
    r = api_client.patch(f"/api/v1/admin/feedback/{fb_id}/",
                         {"status": "done"}, format="json")
    assert r.status_code == 200 and r.data["status"] == "done"
