import pytest
from django.core.exceptions import ValidationError

from apps.customers.models import Address, CustomerProfile, WholesaleApplication
from apps.customers.services import review_application

pytestmark = pytest.mark.django_db


def test_egyptian_phone_validation(customer):
    profile = CustomerProfile(user=customer, phone="12345")
    with pytest.raises(ValidationError):
        profile.full_clean()
    profile.phone = "01012345678"
    profile.full_clean()  # valid


def test_address_city_governorate_mismatch_rejected(api_client, customer, governorate):
    from apps.shipping.models import City, Governorate

    other_gov = Governorate.objects.get(name="Cairo")
    cairo_city = City.objects.get(governorate=other_gov, name="Nasr City")
    api_client.force_authenticate(customer)
    resp = api_client.post("/api/v1/customers/addresses/", {
        "recipient_name": "X", "phone": "01012345678",
        "governorate": governorate.pk, "city": cairo_city.pk,
        "street": "Somewhere",
    }, format="json")
    assert resp.status_code == 400


def test_address_idor_other_users_address_hidden(api_client, customer, address, make_user):
    other = make_user()
    api_client.force_authenticate(other)
    resp = api_client.get(f"/api/v1/customers/addresses/{address.pk}/")
    assert resp.status_code == 404
    resp = api_client.get("/api/v1/customers/addresses/")
    assert resp.data["results"] == []


def test_wholesale_application_approval_flow(api_client, customer, administrator):
    api_client.force_authenticate(customer)
    resp = api_client.post("/api/v1/customers/wholesale-applications/", {
        "business_name": "Harraz Mobile Shop", "tax_id": "123-456",
    }, format="json")
    assert resp.status_code == 201
    app = WholesaleApplication.objects.get()
    assert app.status == "PENDING"
    result = review_application(actor=administrator, application=app, approve=True)
    assert result.status == "APPROVED"
    customer.refresh_from_db()
    assert customer.role == "WHOLESALE_CUSTOMER"
    assert customer.is_wholesale_approved is True


def test_wholesale_application_rejection_keeps_customer_role(customer, administrator):
    app = WholesaleApplication.objects.create(
        user=customer, business_name="Small Shop")
    result = review_application(actor=administrator, application=app, approve=False)
    assert result.status == "REJECTED"
    customer.refresh_from_db()
    assert customer.role == "CUSTOMER"


def test_customer_cannot_review_application(customer, make_user):
    from django.core.exceptions import PermissionDenied

    applicant = make_user()
    app = WholesaleApplication.objects.create(
        user=applicant, business_name="Shop")
    with pytest.raises(PermissionDenied):
        review_application(actor=customer, application=app, approve=True)


def test_double_review_rejected(administrator, customer):
    app = WholesaleApplication.objects.create(
        user=customer, business_name="Shop")
    review_application(actor=administrator, application=app, approve=False)
    with pytest.raises(ValidationError):
        review_application(actor=administrator, application=app, approve=True)
