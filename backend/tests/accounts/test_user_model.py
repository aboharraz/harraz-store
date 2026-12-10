import pytest
from django.core.exceptions import ValidationError

from apps.accounts.models import Role, User

pytestmark = pytest.mark.django_db


def test_user_creation_defaults():
    user = User.objects.create_user(email="new@example.com", password="Str0ng!Passphrase")
    assert user.email == "new@example.com"
    assert user.role == Role.CUSTOMER
    assert user.is_active is True
    assert user.is_wholesale_approved is False
    assert user.date_joined is not None
    assert user.updated_at is not None


def test_duplicate_email_rejected():
    User.objects.create_user(email="dup@example.com", password="Str0ng!Passphrase")
    with pytest.raises(ValidationError):
        User.objects.create_user(email="dup@example.com", password="Str0ng!Passphrase")


def test_email_normalization_case_insensitive_uniqueness():
    User.objects.create_user(email="  MixedCase@Example.COM ", password="Str0ng!Passphrase")
    stored = User.objects.get()
    assert stored.email == "mixedcase@example.com"
    with pytest.raises(ValidationError):
        User.objects.create_user(email="MIXEDCASE@example.com", password="Str0ng!Passphrase")


def test_password_is_hashed():
    user = User.objects.create_user(email="hash@example.com", password="Str0ng!Passphrase")
    assert user.password != "Str0ng!Passphrase"
    assert user.check_password("Str0ng!Passphrase") is True
    assert user.check_password("wrong-password") is False


def test_authentication_by_email(client):
    User.objects.create_user(email="login@example.com", password="Str0ng!Passphrase")
    assert client.login(username="login@example.com", password="Str0ng!Passphrase") is True
    assert client.login(username="login@example.com", password="bad-password") is False


def test_superuser_is_owner():
    user = User.objects.create_superuser(email="root@example.com", password="Str0ng!Passphrase")
    assert user.role == Role.OWNER
    assert user.is_staff is True and user.is_superuser is True


def test_serializer_never_exposes_sensitive_fields():
    from apps.accounts.serializers import UserSerializer

    fields = set(UserSerializer().fields)
    assert "password" not in fields
    assert "is_superuser" not in fields
    assert "user_permissions" not in fields
