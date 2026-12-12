"""Wholesale gating (Ahmed, 2026-12-12 08:20 EET).

Wholesale registration/application is PENDING until owner/admin
approval: wholesale prices are visible/applied ONLY to APPROVED
wholesale accounts (status+flag, any role), at/above the product
MOQ (30 for the current intake). Pending accounts price as retail.
"""
from decimal import Decimal

import pytest
from django.conf import settings

from apps.accounts.models import Role, User
from apps.audit.models import AuditLog
from apps.catalog.models import Product, ProductStatus, ProductVariant
from apps.catalog.pricing import resolve_unit_price

pytestmark = pytest.mark.django_db

STRONG = "Str0ng!Passphrase-42"


def _keys_recursive(data):
    if isinstance(data, dict):
        for k, v in data.items():
            yield k
            yield from _keys_recursive(v)
    elif isinstance(data, (list, tuple)):
        for v in data:
            yield from _keys_recursive(v)


@pytest.fixture
def moq30_product(db, category):
    p = Product.objects.create(
        name="Charger 25W", slug="charger-25w", sku="CHG-25",
        category=category, base_price=Decimal("200.00"),
        wholesale_price=Decimal("150.00"), cost_price=Decimal("100.00"),
        min_wholesale_qty=30, status=ProductStatus.ACTIVE,
    )
    ProductVariant.objects.create(
        product=p, sku="CHG-25-A", name="Type-C",
        price=Decimal("210.00"), wholesale_price=Decimal("155.00"))
    return p


@pytest.fixture
def wholesale_user(make_user):
    return make_user(role=Role.WHOLESALE_CUSTOMER,
                     is_wholesale_approved=True)


# --- Serializer gating: field absent, not nulled ---------------------------

@pytest.mark.parametrize("who", ["anon", "retail"])
def test_no_wholesale_keys_for_anon_or_retail(api_client, customer,
                                             moq30_product, who):
    if who == "retail":
        api_client.force_authenticate(customer)
    for url in ("/api/v1/catalog/products/",
                f"/api/v1/catalog/products/{moq30_product.pk}/",
                "/api/v1/catalog/products/?search=Charger"):
        resp = api_client.get(url)
        assert resp.status_code == 200
        assert "wholesale_price" not in set(_keys_recursive(resp.data)), url
        assert "cost_price" not in set(_keys_recursive(resp.data)), url


def test_wholesale_account_sees_product_and_variant_wholesale(
        api_client, wholesale_user, moq30_product):
    api_client.force_authenticate(wholesale_user)
    resp = api_client.get(f"/api/v1/catalog/products/{moq30_product.pk}/")
    assert resp.status_code == 200
    assert Decimal(resp.data["wholesale_price"]) == Decimal("150.00")
    assert Decimal(resp.data["variants"][0]["wholesale_price"]) == Decimal("155.00")
    assert "cost_price" not in set(_keys_recursive(resp.data))


def test_unapproved_wholesale_role_sees_no_wholesale(
        api_client, make_user, moq30_product):
    api_client.force_authenticate(
        make_user(role=Role.WHOLESALE_CUSTOMER, is_wholesale_approved=False))
    resp = api_client.get(f"/api/v1/catalog/products/{moq30_product.pk}/")
    assert "wholesale_price" not in set(_keys_recursive(resp.data))


# --- Pricing matrix ---------------------------------------------------------

def test_pricing_matrix(moq30_product, customer, wholesale_user):
    variant = moq30_product.variants.get()
    # guest qty 30 = retail
    assert resolve_unit_price(user=None, product=moq30_product,
                              quantity=30) == (Decimal("200.00"), False)
    # retail qty 30 = retail
    assert resolve_unit_price(user=customer, product=moq30_product,
                              quantity=30) == (Decimal("200.00"), False)
    # wholesale qty 29 = retail
    assert resolve_unit_price(user=wholesale_user, product=moq30_product,
                              quantity=29) == (Decimal("200.00"), False)
    # wholesale qty 30 = wholesale (variant price wins)
    assert resolve_unit_price(user=wholesale_user, product=moq30_product,
                              variant=variant,
                              quantity=30) == (Decimal("155.00"), True)
    assert resolve_unit_price(user=wholesale_user, product=moq30_product,
                              quantity=30) == (Decimal("150.00"), True)


def test_checkout_variants_aggregate_for_wholesale_only(
        api_client, wholesale_user, customer, moq30_product, category,
        address, shipping_rate):
    """15 + 15 across variants of one product = MOQ 30 aggregated.
    Wholesale account pays wholesale; retail account pays retail."""
    from apps.inventory.services import adjust_stock
    owner = User.objects.create_superuser(
        email="stockgate@example.com", password=STRONG)
    adjust_stock(actor=owner, product=moq30_product, delta=200,
                 reason="initial")
    variant = moq30_product.variants.get()
    adjust_stock(actor=owner, product=moq30_product, variant=variant,
                 delta=200, reason="variant stock")

    def buy(user, key):
        api_client.force_authenticate(user)
        # Address belongs to `customer`; wholesale checkout uses pickup
        # to avoid address ownership coupling in this pricing test.
        assert api_client.post("/api/v1/cart/items/", {
            "product": moq30_product.pk, "quantity": 15},
            format="json").status_code == 201
        assert api_client.post("/api/v1/cart/items/", {
            "product": moq30_product.pk, "variant": variant.pk,
            "quantity": 15}, format="json").status_code == 201
        return api_client.post("/api/v1/checkout/", {
            "idempotency_key": key, "delivery_method": "PICKUP"},
            format="json")

    resp = buy(wholesale_user, "gate-ws-1")
    assert resp.status_code == 201, resp.data
    # 15 x 150 (product wholesale) + 15 x 155 (variant wholesale)
    assert Decimal(resp.data["subtotal"]) == Decimal("4575.00")
    assert resp.data["is_wholesale"] is True
    # Deposit rule untouched: 50% of total.
    assert Decimal(resp.data["deposit_amount"]) == Decimal("2287.50")

    resp = buy(customer, "gate-retail-1")
    assert resp.status_code == 201, resp.data
    # 15 x 200 + 15 x 210 retail, quantity alone unlocks nothing.
    assert Decimal(resp.data["subtotal"]) == Decimal("6150.00")
    assert resp.data["is_wholesale"] is False


# --- Pending wholesale registration + dedicated login -----------------------

def _register_payload(**over):
    data = {"email": "Trader@Example.com", "password": STRONG,
            "first_name": "Trader", "phone": "01012345678",
            "business_name": "Trader Shop"}
    data.update(over)
    return data


def test_wholesale_registration_is_pending(api_client):
    resp = api_client.post("/api/v1/auth/wholesale/register/",
                           _register_payload(), format="json")
    assert resp.status_code == 201, resp.data
    # Pending: no wholesale access until approved.
    assert resp.data["is_wholesale"] is False
    assert resp.data["wholesale_status"] == "pending"
    assert resp.data["role"] == "WHOLESALE_CUSTOMER"
    user = User.objects.get(email="trader@example.com")
    assert not user.is_wholesale
    assert user.wholesale_status == "pending"
    assert user.is_wholesale_approved is False
    assert user.phone == "01012345678"
    assert user.business_name == "Trader Shop"
    assert AuditLog.objects.filter(
        action="WHOLESALE_ACCOUNT_REGISTERED", actor=user).exists()
    # Session started by registration (OTP off by default).
    me = api_client.get("/api/v1/auth/me/")
    assert me.status_code == 200
    assert me.data["wholesale_status"] == "pending"


def test_wholesale_registration_validation(api_client, customer):
    from django.core.cache import cache
    cache.clear()  # scoped throttle (5/hour) is proven separately below
    url = "/api/v1/auth/wholesale/register/"
    # duplicate email (case-insensitive)
    resp = api_client.post(url, _register_payload(email=customer.email.upper()),
                           format="json")
    assert resp.status_code == 400
    # weak password rejected by existing validators
    resp = api_client.post(url, _register_payload(password="12345678"),
                           format="json")
    assert resp.status_code == 400
    # bad Egyptian phone
    resp = api_client.post(url, _register_payload(phone="123"),
                           format="json")
    assert resp.status_code == 400
    # missing phone / owner name / shop name / email / password
    for missing in ("phone", "first_name", "business_name",
                    "email", "password"):
        data = _register_payload()
        del data[missing]
        cache.clear()
        assert api_client.post(url, data, format="json").status_code == 400
    cache.clear()
    resp = api_client.post(url, _register_payload(business_name="  "),
                           format="json")
    assert resp.status_code == 400
    # mass assignment cannot mint staff/owner via wholesale register
    cache.clear()
    resp = api_client.post(url, _register_payload(
        email="sneaky@example.com", role="OWNER", is_staff=True,
        is_superuser=True), format="json")
    assert resp.status_code == 201
    sneaky = User.objects.get(email="sneaky@example.com")
    assert sneaky.role == "WHOLESALE_CUSTOMER"
    assert sneaky.wholesale_status == "pending"
    assert not sneaky.is_wholesale
    assert not sneaky.is_staff and not sneaky.is_superuser


def test_retail_registration_stays_retail(api_client):
    resp = api_client.post("/api/v1/auth/register/", {
        "email": "retail@example.com", "password": STRONG,
        "first_name": "Retail", "last_name": "",
        "role": "WHOLESALE_CUSTOMER", "is_wholesale_approved": True,
    }, format="json")
    assert resp.status_code == 201
    user = User.objects.get(email="retail@example.com")
    assert user.role == "CUSTOMER" and not user.is_wholesale


def test_wholesale_login_dedicated(api_client, wholesale_user, customer):
    url = "/api/v1/auth/wholesale/login/"
    # retail credentials: generic rejection, no type leak
    resp = api_client.post(url, {"email": customer.email,
                                 "password": "Str0ng!Passphrase"},
                           format="json")
    assert resp.status_code == 400
    assert resp.data["error"]["code"] == "invalid_credentials"
    # wholesale credentials work + audit
    resp = api_client.post(url, {"email": wholesale_user.email,
                                 "password": "Str0ng!Passphrase"},
                           format="json")
    assert resp.status_code == 200, resp.data
    assert resp.data["is_wholesale"] is True
    assert AuditLog.objects.filter(
        action="WHOLESALE_LOGIN", actor=wholesale_user).exists()


def test_wholesale_auth_throttles_configured():
    from apps.accounts.auth_views import (
        LoginView, RegisterView, WholesaleLoginView, WholesaleRegisterView)
    rates = settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]
    assert WholesaleRegisterView.throttle_scope == "wholesale_register"
    assert WholesaleLoginView.throttle_scope == "wholesale_login"
    assert rates["wholesale_register"] == "5/hour"
    assert rates["wholesale_login"] == "5/min"
    assert rates[LoginView.throttle_scope] == "5/min"
    assert rates[RegisterView.throttle_scope] == "10/hour"
    for view in (WholesaleRegisterView, WholesaleLoginView):
        assert view.throttle_classes, view


def test_wholesale_login_throttle_trips(api_client):
    from django.core.cache import cache
    cache.clear()
    url = "/api/v1/auth/wholesale/login/"
    codes = [api_client.post(url, {"email": "nobody@example.com",
                                   "password": "wrong-password-1"},
                             format="json").status_code
             for _ in range(7)]
    assert 429 in codes  # 5/min scoped rate
    cache.clear()
