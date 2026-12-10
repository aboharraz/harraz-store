"""Negative tests: every manager-level privilege bypass must fail."""
import pytest

from apps.accounts.models import Role, User

pytestmark = pytest.mark.django_db

PWD = "Str0ng!Passphrase"


@pytest.mark.parametrize(
    "role", [Role.OWNER, Role.ADMINISTRATOR, Role.STAFF, Role.WHOLESALE_CUSTOMER]
)
def test_create_user_rejects_privileged_roles(role):
    with pytest.raises(ValueError):
        User.objects.create_user(email="x@example.com", password=PWD, role=role)
    assert User.objects.count() == 0


def test_create_user_rejects_is_staff():
    with pytest.raises(ValueError):
        User.objects.create_user(email="x@example.com", password=PWD, is_staff=True)
    assert User.objects.count() == 0


def test_create_user_rejects_is_superuser():
    with pytest.raises(ValueError):
        User.objects.create_user(email="x@example.com", password=PWD, is_superuser=True)
    assert User.objects.count() == 0


def test_create_user_rejects_preapproved_wholesale():
    with pytest.raises(ValueError):
        User.objects.create_user(
            email="x@example.com", password=PWD, is_wholesale_approved=True
        )
    assert User.objects.count() == 0


def test_create_user_still_creates_plain_customer():
    user = User.objects.create_user(email="ok@example.com", password=PWD)
    assert user.role == Role.CUSTOMER
    assert user.is_staff is False and user.is_superuser is False


def test_create_superuser_enforces_owner():
    user = User.objects.create_superuser(email="root@example.com", password=PWD)
    assert user.role == Role.OWNER
    assert user.is_staff is True and user.is_superuser is True


@pytest.mark.parametrize(
    "kwargs",
    [
        {"role": Role.CUSTOMER},
        {"role": Role.ADMINISTRATOR},
        {"is_staff": False},
        {"is_superuser": False},
        {"is_active": False},
    ],
)
def test_create_superuser_rejects_contradictory_arguments(kwargs):
    with pytest.raises(ValueError):
        User.objects.create_superuser(email="root@example.com", password=PWD, **kwargs)
    assert User.objects.count() == 0
