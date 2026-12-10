"""Stale-actor tests: authorization uses the CURRENT database role."""
import pytest
from django.core.exceptions import PermissionDenied

from apps.accounts.models import Role, User
from apps.accounts.services import approve_wholesale, assign_role

pytestmark = pytest.mark.django_db


def _demote_in_db(user, role=Role.CUSTOMER):
    """Change the DB role behind the in-memory instance's back."""
    User.objects.filter(pk=user.pk).update(role=role)


def test_stale_administrator_instance_cannot_assign_roles(administrator, make_user):
    target = make_user()
    _demote_in_db(administrator)  # in-memory instance still says ADMINISTRATOR
    assert administrator.role == Role.ADMINISTRATOR  # stale copy
    with pytest.raises(PermissionDenied):
        assign_role(actor=administrator, target=target, new_role=Role.STAFF)
    target.refresh_from_db()
    assert target.role == Role.CUSTOMER


def test_stale_owner_instance_cannot_grant_owner(owner, make_user):
    target = make_user()
    _demote_in_db(owner)
    with pytest.raises(PermissionDenied):
        assign_role(actor=owner, target=target, new_role=Role.OWNER)
    target.refresh_from_db()
    assert target.role != Role.OWNER


def test_stale_administrator_cannot_approve_wholesale(administrator, make_user):
    target = make_user()
    _demote_in_db(administrator)
    with pytest.raises(PermissionDenied):
        approve_wholesale(actor=administrator, target=target)
    target.refresh_from_db()
    assert target.is_wholesale_approved is False


def test_deactivated_actor_cannot_act(administrator, make_user):
    target = make_user()
    User.objects.filter(pk=administrator.pk).update(is_active=False)
    with pytest.raises(PermissionDenied):
        assign_role(actor=administrator, target=target, new_role=Role.STAFF)


def test_fresh_privileged_actor_still_works(administrator, make_user):
    target = make_user()
    assign_role(actor=administrator, target=target, new_role=Role.STAFF)
    target.refresh_from_db()
    assert target.role == Role.STAFF
