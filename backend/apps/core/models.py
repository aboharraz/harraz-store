from django.db import models


class TimeStampedModel(models.Model):
    """Abstract base adding creation/update timestamps."""

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class StoredFile(TimeStampedModel):
    """One uploaded file's bytes, persisted in the database.

    Backing table for ``apps.core.storage.DatabaseStorage`` so media
    survives Render's ephemeral filesystem without object storage.
    ``name`` is the storage-relative path (e.g. ``products/x.jpg``).
    """

    name = models.CharField(max_length=255, unique=True)
    content = models.BinaryField()
    content_type = models.CharField(max_length=120,
                                    default="application/octet-stream")
    size = models.PositiveIntegerField(default=0)
    sha256 = models.CharField(max_length=64, blank=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name
