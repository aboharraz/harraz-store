"""Audit immutability: application-level enforcement tests."""
import pytest
from django.core.exceptions import PermissionDenied

from apps.audit.models import AuditLog
from apps.audit.services import record_audit, sanitize_metadata

pytestmark = pytest.mark.django_db


def _entry(customer):
    return record_audit(actor=customer, action="LOGIN", target_type="User",
                        target_id=customer.pk)


def test_audit_record_cannot_be_updated(customer):
    entry = _entry(customer)
    entry.action = "FORGED"
    with pytest.raises(PermissionDenied):
        entry.save()
    entry.refresh_from_db()
    assert entry.action == "LOGIN"


def test_audit_record_cannot_be_deleted(customer):
    entry = _entry(customer)
    with pytest.raises(PermissionDenied):
        entry.delete()
    assert AuditLog.objects.filter(pk=entry.pk).exists()


def test_audit_queryset_delete_blocked(customer):
    _entry(customer)
    with pytest.raises(PermissionDenied):
        AuditLog.objects.all().delete()
    assert AuditLog.objects.count() == 1


def test_audit_queryset_update_blocked(customer):
    _entry(customer)
    with pytest.raises(PermissionDenied):
        AuditLog.objects.all().update(action="FORGED")
    assert AuditLog.objects.get().action == "LOGIN"


def test_audit_admin_has_no_mutation_permissions():
    from django.contrib.admin.sites import AdminSite
    from django.test import RequestFactory

    from apps.audit.admin import AuditLogAdmin

    admin_obj = AuditLogAdmin(AuditLog, AdminSite())
    request = RequestFactory().get("/admin/")
    assert admin_obj.has_add_permission(request) is False
    assert admin_obj.has_change_permission(request) is False
    assert admin_obj.has_delete_permission(request) is False


# --- Adversarial sanitization -------------------------------------------

def test_sanitizer_recurses_into_lists_of_dicts():
    dirty = {
        "events": [
            {"password": "p1", "ok": 1},
            {"nested": [{"access_token": "t", "keep": "yes"}]},
        ],
        "safe": [{"note": "hello"}],
    }
    assert sanitize_metadata(dirty) == {
        "events": [{"ok": 1}, {"nested": [{"keep": "yes"}]}],
        "safe": [{"note": "hello"}],
    }


def test_sanitizer_catches_mixed_case_and_variant_keys():
    dirty = {
        "PaSsWoRd": "x",
        "API_KEY": "x",
        "client-secret": "x",
        "accessToken": "x",
        "PrivateKey": "x",
        "user_credential_id": "x",
        "SESSIONID": "x",
        "normal_field": "kept",
    }
    assert sanitize_metadata(dirty) == {"normal_field": "kept"}


def test_sanitizer_handles_tuples_and_scalars():
    assert sanitize_metadata({"items": ({"token": "t", "v": 2}, 5, "s")}) == {
        "items": [{"v": 2}, 5, "s"]
    }
    assert sanitize_metadata(None) is None
    assert sanitize_metadata({}) == {}


def test_recorded_audit_never_contains_nested_secrets(customer):
    entry = record_audit(
        actor=customer, action="ATTEMPT",
        metadata={"events": [{"Password": "leak", "ok": True}]},
    )
    entry.refresh_from_db()
    assert entry.metadata == {"events": [{"ok": True}]}


def test_audit_entry_survives_actor_deletion_with_actor_nulled(customer):
    entry = _entry(customer)
    customer_pk = customer.pk
    # Deleting the actor must not delete history; the FK nulls out.
    # (Django's collector applies SET_NULL below the queryset layer,
    # so application immutability does not block account lifecycle.)
    from apps.accounts.models import User

    User.objects.filter(pk=customer_pk).delete()
    entry.refresh_from_db()
    assert entry.actor is None
    assert entry.action == "LOGIN"
