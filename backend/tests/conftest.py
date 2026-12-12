import pytest

from apps.accounts.models import Role, User


@pytest.fixture
def make_user(db):
    """Create users for tests.

    Privileged roles are seeded with a direct queryset UPDATE — a
    database-level test setup operation — because the application
    creation path (create_user) correctly refuses to mint them.
    """
    counter = {"n": 0}

    def _make(role=Role.CUSTOMER, **kwargs):
        counter["n"] += 1
        kwargs.setdefault("password", "Str0ng!Passphrase")
        wholesale = kwargs.pop("is_wholesale_approved", False)
        user = User.objects.create_user(
            email=f"user{counter['n']}@example.com", **kwargs
        )
        if role != Role.CUSTOMER or wholesale:
            User.objects.filter(pk=user.pk).update(
                role=role, is_wholesale_approved=wholesale,
                wholesale_status="approved" if wholesale else "none",
            )
            user.refresh_from_db()
        return user

    return _make


@pytest.fixture
def owner(make_user):
    return make_user(role=Role.OWNER)


@pytest.fixture
def administrator(make_user):
    return make_user(role=Role.ADMINISTRATOR)


@pytest.fixture
def staff(make_user):
    return make_user(role=Role.STAFF)


@pytest.fixture
def customer(make_user):
    return make_user(role=Role.CUSTOMER)


# --- Backend (Phases 02-11) shared fixtures -------------------------------

@pytest.fixture
def api_client():
    from rest_framework.test import APIClient

    return APIClient()


@pytest.fixture
def category(db):
    from apps.catalog.models import Category

    return Category.objects.create(name="Cases", slug="cases")


@pytest.fixture
def product(db, category):
    from decimal import Decimal

    from apps.catalog.models import Product, ProductStatus

    return Product.objects.create(
        name="Silicone Case", slug="silicone-case", sku="CASE-001",
        category=category, base_price=Decimal("200.00"),
        wholesale_price=Decimal("150.00"), cost_price=Decimal("100.00"),
        min_wholesale_qty=5, status=ProductStatus.ACTIVE,
    )


@pytest.fixture
def stocked_product(db, product):
    from apps.inventory.services import adjust_stock, default_warehouse
    from apps.accounts.models import User

    stock_owner = User.objects.create_superuser(
        email="stockowner@example.com", password="Str0ng!Passphrase"
    )
    adjust_stock(actor=stock_owner, product=product, delta=20,
                 reason="initial stock")
    return product


@pytest.fixture
def governorate(db):
    from apps.shipping.models import Governorate

    gov, _ = Governorate.objects.get_or_create(name="Dakahlia")
    return gov


@pytest.fixture
def city(db, governorate):
    from apps.shipping.models import City

    city_obj, _ = City.objects.get_or_create(
        governorate=governorate, name="Mansoura"
    )
    return city_obj


@pytest.fixture
def shipping_rate(db, governorate):
    from decimal import Decimal

    from apps.shipping.models import ShippingRate

    rate, _ = ShippingRate.objects.get_or_create(
        governorate=governorate, defaults={"fee": Decimal("50.00")}
    )
    return rate


@pytest.fixture
def address(db, customer, governorate, city):
    from apps.customers.models import Address

    return Address.objects.create(
        user=customer, recipient_name="Test Customer", phone="01012345678",
        governorate=governorate, city=city, street="Main Street 1",
    )
