"""Attempt unauthorized changes through the Django admin save path."""
from types import SimpleNamespace

import pytest
from django.contrib.admin.sites import AdminSite
from django.core.exceptions import PermissionDenied
from django.test import RequestFactory

from apps.accounts.admin import UserAdmin
from apps.accounts.models import Role, User

pytestmark = pytest.mark.django_db

factory = RequestFactory()


def _admin():
    return UserAdmin(User, AdminSite())


def _request_for(actor):
    request = factory.post("/admin/accounts/user/")
    request.user = actor
    return request


def _attempt(actor, target, **changes):
    """Simulate an admin form save carrying the given field changes."""
    for field, value in changes.items():
        setattr(target, field, value)
    form = SimpleNamespace(changed_data=list(changes))
    _admin().save_model(_request_for(actor), target, form, change=True)


def test_administrator_cannot_grant_owner_via_admin(administrator, make_user):
    target = make_user()
    with pytest.raises(PermissionDenied):
        _attempt(administrator, target, role=Role.OWNER)
    target.refresh_from_db()
    assert target.role == Role.CUSTOMER


def test_administrator_cannot_promote_themselves_via_admin(administrator):
    with pytest.raises(PermissionDenied):
        _attempt(administrator, administrator, role=Role.OWNER)
    administrator.refresh_from_db()
    assert administrator.role == Role.ADMINISTRATOR


def test_administrator_cannot_flip_superuser_via_admin(administrator, make_user):
    target = make_user()
    with pytest.raises(PermissionDenied):
        _attempt(administrator, target, is_superuser=True)
    target.refresh_from_db()
    assert target.is_superuser is False


def test_administrator_cannot_flip_is_staff_via_admin(administrator, make_user):
    target = make_user()
    with pytest.raises(PermissionDenied):
        _attempt(administrator, target, is_staff=True)
    target.refresh_from_db()
    assert target.is_staff is False


def test_staff_actor_cannot_change_roles_via_admin(staff, make_user):
    target = make_user()
    with pytest.raises(PermissionDenied):
        _attempt(staff, target, role=Role.STAFF)
    target.refresh_from_db()
    assert target.role == Role.CUSTOMER


def test_customer_actor_cannot_change_wholesale_via_admin(customer, make_user):
    target = make_user()
    with pytest.raises(PermissionDenied):
        _attempt(customer, target, is_wholesale_approved=True)
    target.refresh_from_db()
    assert target.is_wholesale_approved is False


def test_owner_can_assign_role_via_admin(owner, make_user):
    target = make_user()
    _attempt(owner, target, role=Role.STAFF)
    target.refresh_from_db()
    assert target.role == Role.STAFF


def test_administrator_can_assign_non_owner_role_via_admin(administrator, make_user):
    target = make_user()
    _attempt(administrator, target, role=Role.STAFF)
    target.refresh_from_db()
    assert target.role == Role.STAFF


def test_non_sensitive_admin_edit_is_allowed(administrator, make_user):
    target = make_user()
    target.first_name = "Renamed"
    form = SimpleNamespace(changed_data=["first_name"])
    _admin().save_model(_request_for(administrator), target, form, change=True)
    target.refresh_from_db()
    assert target.first_name == "Renamed"
