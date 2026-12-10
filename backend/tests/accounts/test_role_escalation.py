"""Every protection gets a test that attempts the unauthorized action."""
import pytest
from django.core.exceptions import PermissionDenied

from apps.accounts.models import Role
from apps.accounts.services import approve_wholesale, assign_role

pytestmark = pytest.mark.django_db


def test_customer_cannot_promote_themselves(customer):
    with pytest.raises(PermissionDenied):
        assign_role(actor=customer, target=customer, new_role=Role.OWNER)
    customer.refresh_from_db()
    assert customer.role == Role.CUSTOMER


def test_customer_cannot_promote_another_user(customer, make_user):
    other = make_user()
    with pytest.raises(PermissionDenied):
        assign_role(actor=customer, target=other, new_role=Role.ADMINISTRATOR)


def test_staff_cannot_change_roles(staff, make_user):
    other = make_user()
    with pytest.raises(PermissionDenied):
        assign_role(actor=staff, target=other, new_role=Role.STAFF)


def test_administrator_cannot_grant_owner(administrator, make_user):
    other = make_user()
    with pytest.raises(PermissionDenied):
        assign_role(actor=administrator, target=other, new_role=Role.OWNER)
    other.refresh_from_db()
    assert other.role != Role.OWNER


def test_administrator_cannot_promote_themselves_to_owner(administrator):
    with pytest.raises(PermissionDenied):
        assign_role(actor=administrator, target=administrator, new_role=Role.OWNER)


def test_owner_can_assign_roles(owner, make_user):
    other = make_user()
    assign_role(actor=owner, target=other, new_role=Role.STAFF)
    other.refresh_from_db()
    assert other.role == Role.STAFF


def test_administrator_can_assign_non_owner_roles(administrator, make_user):
    other = make_user()
    assign_role(actor=administrator, target=other, new_role=Role.STAFF)
    other.refresh_from_db()
    assert other.role == Role.STAFF


def test_customer_cannot_self_approve_wholesale(customer):
    with pytest.raises(PermissionDenied):
        approve_wholesale(actor=customer, target=customer)
    customer.refresh_from_db()
    assert customer.is_wholesale_approved is False


def test_staff_cannot_approve_wholesale(staff, make_user):
    other = make_user()
    with pytest.raises(PermissionDenied):
        approve_wholesale(actor=staff, target=other)


def test_owner_can_approve_wholesale(owner, make_user):
    other = make_user()
    approve_wholesale(actor=owner, target=other)
    other.refresh_from_db()
    assert other.role == Role.WHOLESALE_CUSTOMER
    assert other.is_wholesale_approved is True
