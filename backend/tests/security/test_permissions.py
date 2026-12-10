import pytest
from rest_framework.test import APIRequestFactory

from apps.accounts.permissions import (
    IsOwner,
    IsOwnerOrAdministrator,
    IsStaffRole,
    IsWholesaleCustomer,
)

factory = APIRequestFactory()
pytestmark = pytest.mark.django_db


def _request_for(user):
    request = factory.get("/")
    request.user = user
    return request


def test_anonymous_rejected_by_all_role_permissions(make_user):
    from django.contrib.auth.models import AnonymousUser

    request = _request_for(AnonymousUser())
    assert IsOwner().has_permission(request, None) is False
    assert IsOwnerOrAdministrator().has_permission(request, None) is False
    assert IsStaffRole().has_permission(request, None) is False


def test_owner_only_boundary(owner, administrator, staff, customer):
    assert IsOwner().has_permission(_request_for(owner), None) is True
    assert IsOwner().has_permission(_request_for(administrator), None) is False
    assert IsOwner().has_permission(_request_for(staff), None) is False
    assert IsOwner().has_permission(_request_for(customer), None) is False


def test_staff_permission_scope(owner, administrator, staff, customer):
    assert IsStaffRole().has_permission(_request_for(staff), None) is True
    assert IsStaffRole().has_permission(_request_for(customer), None) is False


def test_wholesale_requires_approval_flag(make_user):
    from apps.accounts.models import Role

    unapproved = make_user(role=Role.WHOLESALE_CUSTOMER, is_wholesale_approved=False)
    approved = make_user(role=Role.WHOLESALE_CUSTOMER, is_wholesale_approved=True)
    assert IsWholesaleCustomer().has_permission(_request_for(unapproved), None) is False
    assert IsWholesaleCustomer().has_permission(_request_for(approved), None) is True
