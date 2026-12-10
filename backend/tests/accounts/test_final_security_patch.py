"""Final Security Patch — adversarial tests, exact exceptions only."""
from types import SimpleNamespace

import pytest
from django.contrib.admin.sites import AdminSite
from django.contrib.auth.models import Group, Permission
from django.core.exceptions import PermissionDenied
from django.test import RequestFactory

from apps.accounts.admin import UserAdmin
from apps.accounts.models import Role, User
from apps.accounts.services import approve_wholesale, assign_role

pytestmark = pytest.mark.django_db
factory = RequestFactory()


def _admin():
    return UserAdmin(User, AdminSite())


def _request_for(actor):
    request = factory.post("/admin/accounts/user/")
    request.user = actor
    return request


def _save(actor, target, **changes):
    for field, value in changes.items():
        setattr(target, field, value)
    form = SimpleNamespace(changed_data=list(changes))
    _admin().save_model(_request_for(actor), target, form, change=True)


# --- 1. is_active protection ---------------------------------------------

def test_administrator_cannot_deactivate_owner(administrator, owner):
    with pytest.raises(PermissionDenied):
        _save(administrator, owner, is_active=False)
    owner.refresh_from_db()
    assert owner.is_active is True


def test_administrator_cannot_deactivate_another_administrator(administrator, make_user):
    other_admin = make_user(role=Role.ADMINISTRATOR)
    with pytest.raises(PermissionDenied):
        _save(administrator, other_admin, is_active=False)
    other_admin.refresh_from_db()
    assert other_admin.is_active is True


def test_administrator_cannot_reactivate_administrator(administrator, make_user):
    other_admin = make_user(role=Role.ADMINISTRATOR)
    User.objects.filter(pk=other_admin.pk).update(is_active=False)
    other_admin.refresh_from_db()
    with pytest.raises(PermissionDenied):
        _save(administrator, other_admin, is_active=True)


def test_administrator_cannot_change_own_status(administrator):
    with pytest.raises(PermissionDenied):
        _save(administrator, administrator, is_active=False)
    administrator.refresh_from_db()
    assert administrator.is_active is True


def test_administrator_can_deactivate_customer(administrator, customer):
    _save(administrator, customer, is_active=False)
    customer.refresh_from_db()
    assert customer.is_active is False


def test_owner_can_deactivate_administrator(owner, administrator):
    _save(owner, administrator, is_active=False)
    administrator.refresh_from_db()
    assert administrator.is_active is False


# --- 2. Deletion protection ------------------------------------------------

def test_administrator_cannot_delete_owner(administrator, owner):
    with pytest.raises(PermissionDenied):
        _admin().delete_model(_request_for(administrator), owner)
    assert User.objects.filter(pk=owner.pk).exists()


def test_administrator_cannot_bulk_delete_owner(administrator, owner, customer):
    qs = User.objects.filter(pk__in=[owner.pk, customer.pk])
    with pytest.raises(PermissionDenied):
        _admin().delete_queryset(_request_for(administrator), qs)
    # Bulk protection is all-or-nothing: even the deletable row survives.
    assert User.objects.filter(pk__in=[owner.pk, customer.pk]).count() == 2


def test_administrator_cannot_delete_themselves(administrator):
    with pytest.raises(PermissionDenied):
        _admin().delete_model(_request_for(administrator), administrator)
    assert User.objects.filter(pk=administrator.pk).exists()


def test_administrator_cannot_delete_another_administrator(administrator, make_user):
    other_admin = make_user(role=Role.ADMINISTRATOR)
    with pytest.raises(PermissionDenied):
        _admin().delete_model(_request_for(administrator), other_admin)
    assert User.objects.filter(pk=other_admin.pk).exists()


def test_administrator_can_delete_customer(administrator, customer):
    _admin().delete_model(_request_for(administrator), customer)
    assert not User.objects.filter(pk=customer.pk).exists()


def test_owner_can_delete_administrator(owner, administrator):
    _admin().delete_model(_request_for(owner), administrator)
    assert not User.objects.filter(pk=administrator.pk).exists()


def test_owner_cannot_delete_themselves(owner):
    with pytest.raises(PermissionDenied):
        _admin().delete_model(_request_for(owner), owner)
    assert User.objects.filter(pk=owner.pk).exists()


def test_staff_actor_has_no_delete_permission(staff):
    assert _admin().has_delete_permission(_request_for(staff)) is False


# --- 3. Wholesale consistency ------------------------------------------------

def test_owner_cannot_bypass_wholesale_approval_via_assign_role(owner, make_user):
    target = make_user()
    with pytest.raises(PermissionDenied):
        assign_role(actor=owner, target=target, new_role=Role.WHOLESALE_CUSTOMER)
    target.refresh_from_db()
    assert target.role == Role.CUSTOMER
    assert target.is_wholesale_approved is False


def test_administrator_cannot_bypass_wholesale_approval_via_assign_role(administrator, make_user):
    target = make_user()
    with pytest.raises(PermissionDenied):
        assign_role(actor=administrator, target=target, new_role=Role.WHOLESALE_CUSTOMER)
    target.refresh_from_db()
    assert target.role != Role.WHOLESALE_CUSTOMER


def test_approve_wholesale_remains_the_only_consistent_path(owner, make_user):
    target = make_user()
    approve_wholesale(actor=owner, target=target)
    target.refresh_from_db()
    assert target.role == Role.WHOLESALE_CUSTOMER
    assert target.is_wholesale_approved is True


def test_leaving_wholesale_role_clears_approval_flag(owner, make_user):
    target = make_user()
    approve_wholesale(actor=owner, target=target)
    assign_role(actor=owner, target=target, new_role=Role.CUSTOMER)
    target.refresh_from_db()
    assert target.role == Role.CUSTOMER
    assert target.is_wholesale_approved is False


def test_admin_cannot_set_wholesale_role_without_flag(administrator, make_user):
    target = make_user()
    with pytest.raises(PermissionDenied):
        _save(administrator, target, role=Role.WHOLESALE_CUSTOMER)
    target.refresh_from_db()
    assert target.role == Role.CUSTOMER


# --- 4. Groups / user_permissions surface -------------------------------------

def _m2m_form(target, groups=(), perms=()):
    def _save_m2m():
        target.groups.set(groups)
        target.user_permissions.set(perms)

    return SimpleNamespace(
        cleaned_data={"groups": list(groups), "user_permissions": list(perms)},
        instance=target,
        save_m2m=_save_m2m,
    )


def test_administrator_cannot_assign_group(administrator, make_user):
    target = make_user()
    group = Group.objects.create(name="ops")
    with pytest.raises(PermissionDenied):
        _admin().save_related(_request_for(administrator), _m2m_form(target, groups=[group]), [], change=True)
    assert target.groups.count() == 0


def test_administrator_cannot_assign_user_permission(administrator, make_user):
    target = make_user()
    perm = Permission.objects.first()
    with pytest.raises(PermissionDenied):
        _admin().save_related(_request_for(administrator), _m2m_form(target, perms=[perm]), [], change=True)
    assert target.user_permissions.count() == 0


def test_staff_actor_cannot_assign_group(staff, make_user):
    target = make_user()
    group = Group.objects.create(name="support")
    with pytest.raises(PermissionDenied):
        _admin().save_related(_request_for(staff), _m2m_form(target, groups=[group]), [], change=True)


def test_owner_can_assign_group(owner, make_user):
    target = make_user()
    group = Group.objects.create(name="owners-ops")
    _admin().save_related(_request_for(owner), _m2m_form(target, groups=[group]), [], change=True)
    assert list(target.groups.all()) == [group]


def test_unchanged_permission_fields_do_not_block_admin_edit(administrator, make_user):
    target = make_user()
    form = _m2m_form(target)  # both empty, matching the database state
    _admin().save_related(_request_for(administrator), form, [], change=True)
