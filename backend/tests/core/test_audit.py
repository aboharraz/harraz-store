import pytest

from apps.audit.models import AuditLog
from apps.audit.services import record_audit, sanitize_metadata

pytestmark = pytest.mark.django_db


def test_audit_record_created(customer):
    entry = record_audit(actor=customer, action="TEST_ACTION",
                         target_type="User", target_id=customer.pk,
                         metadata={"ip": "127.0.0.1"})
    assert AuditLog.objects.filter(pk=entry.pk).exists()
    assert entry.actor == customer


def test_audit_metadata_strips_secrets():
    clean = sanitize_metadata(
        {"password": "p", "token": "t", "nested": {"secret_key": "s", "ok": 1}, "safe": "yes"}
    )
    assert clean == {"nested": {"ok": 1}, "safe": "yes"}


def test_audit_record_never_stores_password(customer):
    entry = record_audit(actor=customer, action="LOGIN_ATTEMPT",
                         metadata={"password": "should-not-be-stored"})
    entry.refresh_from_db()
    assert "password" not in entry.metadata
