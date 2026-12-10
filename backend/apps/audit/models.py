from django.conf import settings
from django.core.exceptions import PermissionDenied
from django.db import models

from apps.core.models import TimeStampedModel

IMMUTABILITY_MESSAGE = (
    "Audit log records cannot be modified or deleted through the "
    "application. Corrections are made by recording a new entry."
)


class AuditLogQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise PermissionDenied(IMMUTABILITY_MESSAGE)

    def delete(self):
        raise PermissionDenied(IMMUTABILITY_MESSAGE)


class AuditResult(models.TextChoices):
    SUCCESS = "SUCCESS", "Success"
    FAILURE = "FAILURE", "Failure"


class AuditLog(TimeStampedModel):
    """Audit record with APPLICATION-LEVEL immutability enforcement.

    Once created, a record cannot be updated or deleted through the
    model, its queryset, or the Django admin (read-only there).
    This is NOT database-level immutability: anyone with direct
    database access (DBA, raw SQL, a compromised DB credential) can
    still alter rows. That limitation is documented in
    docs/SECURITY_BASELINE.md; database-level enforcement (e.g.
    revoked UPDATE/DELETE grants, rules/triggers) is a deployment
    phase task and is not claimed here.
    """

    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="audit_entries",
    )
    action = models.CharField(max_length=100)
    target_type = models.CharField(max_length=100, blank=True)
    target_id = models.CharField(max_length=64, blank=True)
    result = models.CharField(
        max_length=16, choices=AuditResult.choices, default=AuditResult.SUCCESS
    )
    metadata = models.JSONField(default=dict, blank=True)

    objects = AuditLogQuerySet.as_manager()

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["action", "created_at"]),
            models.Index(fields=["target_type", "target_id"]),
        ]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise PermissionDenied(IMMUTABILITY_MESSAGE)
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise PermissionDenied(IMMUTABILITY_MESSAGE)

    def __str__(self) -> str:
        return f"{self.created_at:%Y-%m-%d %H:%M} {self.action} ({self.result})"
