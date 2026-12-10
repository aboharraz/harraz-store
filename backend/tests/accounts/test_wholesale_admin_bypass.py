"""Final Micro-Fix — wholesale establishment via Django Admin must fail.

Invariant: (WHOLESALE_CUSTOMER, is_wholesale_approved=True) is created
ONLY by services.approve_wholesale(). Every admin route to it —
role alone, flag alone, both together, inconsistent leftovers — is
rejected with exactly PermissionDenied, for OWNER and ADMINISTRATOR.
"""
from types import SimpleNamespace

import pytest
from django.contrib.admin.sites import AdminSite
from django.core.exceptions import PermissionDenied
from django.test import RequestFactory

from apps.accounts.admin import UserAdmin
from apps.accounts.models import Role, User
from apps.accounts.services import approve_wholesale, assign_role

pytestmark = pytest.mark.django_db
factory = RequestFactory()


def _save(actor, target, **changes):
    for field, value in changes.items():
        setattr(target, field, value)
    form = SimpleNamespace(changed_data=list(changes))
    request = factory.post("/admin/accounts/user/")
    request.user = actor
    UserAdmin(User, AdminSite()).save_model(request, target, form, change=True)


@pytest.mark.parametrize("actor_fixture", ["owner", "administrator"])
def test_admin_rejects_role_and_flag_set_together(actor_fixture, make_user, request):
    actor = request.getfixturevalue(actor_fixture)
    target = make_user()
    with pytest.raises(PermissionDenied):
        _save(actor, target, role=Role.WHOLESALE_CUSTOMER, is_wholesale_approved=True)
    target.refresh_from_db()
    assert target.role == Role.CUSTOMER
    assert target.is_wholesale_approved is False


@pytest.mark.parametrize("actor_fixture", ["owner", "administrator"])
def test_admin_rejects_flag_alone(actor_fixture, make_user, request):
    actor = request.getfixturevalue(actor_fixture)
    target = make_user()
    with pytest.raises(PermissionDenied):
        _save(actor, target, is_wholesale_approved=True)
    target.refresh_from_db()
    assert target.role == Role.CUSTOMER
    assert target.is_wholesale_approved is False


@pytest.mark.parametrize("actor_fixture", ["owner", "administrator"])
def test_admin_rejects_role_alone(actor_fixture, make_user, request):
    actor = request.getfixturevalue(actor_fixture)
    target = make_user()
    with pytest.raises(PermissionDenied):
        _save(actor, target, role=Role.WHOLESALE_CUSTOMER)
    target.refresh_from_db()
    assert target.role == Role.CUSTOMER


def test_admin_rejects_inconsistent_exit_flag_left_set(administrator, owner, make_user):
    target = make_user()
    # approve_wholesale() returns the fresh persisted instance; use it,
    # exactly as a real admin form would load the current DB state.
    target = approve_wholesale(actor=owner, target=target)
    # Admin tries to move the role away but leaves the flag set:
    # final state (STAFF, True) is inconsistent and must be rejected.
    with pytest.raises(PermissionDenied):
        _save(administrator, target, role=Role.STAFF)
    target.refresh_from_db()
    assert target.role == Role.WHOLESALE_CUSTOMER
    assert target.is_wholesale_approved is True


def test_admin_consistent_wholesale_exit_is_allowed(administrator, owner, make_user):
    target = make_user()
    target = approve_wholesale(actor=owner, target=target)
    # Consistent exit: role away AND flag cleared in the same save.
    _save(administrator, target, role=Role.CUSTOMER, is_wholesale_approved=False)
    target.refresh_from_db()
    assert target.role == Role.CUSTOMER
    assert target.is_wholesale_approved is False


def test_service_paths_still_work(owner, make_user):
    target = make_user()
    approve_wholesale(actor=owner, target=target)
    target.refresh_from_db()
    assert (target.role, target.is_wholesale_approved) == (
        Role.WHOLESALE_CUSTOMER,
        True,
    )
    # Leaving wholesale through the authorized service also still works.
    assign_role(actor=owner, target=target, new_role=Role.CUSTOMER)
    target.refresh_from_db()
    assert (target.role, target.is_wholesale_approved) == (Role.CUSTOMER, False)


def test_non_wholesale_admin_role_change_still_works(owner, administrator, make_user):
    target = make_user()
    _save(administrator, target, role=Role.STAFF)
    target.refresh_from_db()
    assert target.role == Role.STAFF
