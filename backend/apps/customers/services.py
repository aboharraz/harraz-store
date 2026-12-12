"""Wholesale application review workflow."""
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import Role
from apps.accounts.services import approve_wholesale
from apps.audit.services import record_audit

from .models import WholesaleApplication, WholesaleApplicationStatus


@transaction.atomic
def review_application(*, actor, application: WholesaleApplication,
                       approve: bool, notes: str = "") -> WholesaleApplication:
    if actor.role not in (Role.OWNER, Role.ADMINISTRATOR):
        raise PermissionDenied(
            "Only an owner or administrator may review wholesale applications."
        )
    application = WholesaleApplication.objects.select_for_update().get(
        pk=application.pk
    )
    if application.status != WholesaleApplicationStatus.PENDING:
        raise ValidationError("This application has already been reviewed.")
    if approve:
        # The ONLY path that establishes wholesale status.
        approve_wholesale(actor=actor, target=application.user)
        application.status = WholesaleApplicationStatus.APPROVED
    else:
        application.status = WholesaleApplicationStatus.REJECTED
        # Keep the account-level status in sync (pending -> rejected);
        # approved accounts are never downgraded by a stale review.
        from apps.accounts.models import User as _User
        _User.objects.filter(
            pk=application.user_id, wholesale_status="pending",
        ).update(wholesale_status="rejected", is_wholesale_approved=False)
    application.reviewed_by = actor
    application.reviewed_at = timezone.now()
    application.review_notes = notes
    application.save(update_fields=[
        "status", "reviewed_by", "reviewed_at", "review_notes", "updated_at",
    ])
    record_audit(actor=actor, action="WHOLESALE_APPLICATION_REVIEWED",
                 target_type="WholesaleApplication", target_id=application.pk,
                 metadata={"decision": application.status})
    return application
