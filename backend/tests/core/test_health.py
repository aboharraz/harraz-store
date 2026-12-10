import pytest
from django.urls import reverse


@pytest.mark.django_db
def test_health_endpoint_ok_for_anonymous(client):
    response = client.get(reverse("health-check"))
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"


@pytest.mark.django_db
def test_health_endpoint_leaks_no_sensitive_info(client):
    response = client.get(reverse("health-check"))
    body = response.content.decode().lower()
    for forbidden in ("secret", "password", "version", "database", "token"):
        assert forbidden not in body
