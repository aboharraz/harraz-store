"""Phase 03 — administration API: same rules as services/admin."""
import pytest

from apps.accounts.models import Role
from apps.audit.models import AuditLog

pytestmark = pytest.mark.django_db


def test_customer_cannot_use_admin_api(api_client, customer, make_user):
    api_client.force_authenticate(customer)
    assert api_client.get("/api/v1/admin/users/").status_code == 403
    target = make_user()
    resp = api_client.post(f"/api/v1/admin/users/{target.pk}/assign-role/",
                           {"role": "STAFF"}, format="json")
    assert resp.status_code == 403


def test_administrator_cannot_grant_owner_via_api(api_client, administrator, make_user):
    api_client.force_authenticate(administrator)
    target = make_user()
    resp = api_client.post(f"/api/v1/admin/users/{target.pk}/assign-role/",
                           {"role": "OWNER"}, format="json")
    assert resp.status_code == 403
    target.refresh_from_db()
    assert target.role == Role.CUSTOMER


def test_owner_assigns_role_via_api_and_it_is_audited(api_client, owner, make_user):
    api_client.force_authenticate(owner)
    target = make_user()
    resp = api_client.post(f"/api/v1/admin/users/{target.pk}/assign-role/",
                           {"role": "STAFF"}, format="json")
    assert resp.status_code == 200
    target.refresh_from_db()
    assert target.role == Role.STAFF
    assert AuditLog.objects.filter(action="ADMIN_ASSIGN_ROLE",
                                   target_id=str(target.pk)).exists()


def test_wholesale_approval_via_api_uses_service(api_client, administrator, make_user):
    api_client.force_authenticate(administrator)
    target = make_user()
    resp = api_client.post(
        f"/api/v1/admin/users/{target.pk}/approve-wholesale/", {}, format="json")
    assert resp.status_code == 200
    target.refresh_from_db()
    assert target.role == Role.WHOLESALE_CUSTOMER
    assert target.is_wholesale_approved is True


def test_assign_role_cannot_establish_wholesale(api_client, owner, make_user):
    api_client.force_authenticate(owner)
    target = make_user()
    resp = api_client.post(f"/api/v1/admin/users/{target.pk}/assign-role/",
                           {"role": "WHOLESALE_CUSTOMER"}, format="json")
    assert resp.status_code == 403
    target.refresh_from_db()
    assert target.role == Role.CUSTOMER


def test_admin_cannot_deactivate_owner_via_api(api_client, administrator, owner):
    api_client.force_authenticate(administrator)
    resp = api_client.post(f"/api/v1/admin/users/{owner.pk}/set-active/",
                           {"is_active": False}, format="json")
    assert resp.status_code == 403
    owner.refresh_from_db()
    assert owner.is_active is True
