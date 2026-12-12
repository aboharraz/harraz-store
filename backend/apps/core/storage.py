"""Database-backed media storage (Fajr unblock, 2026-12-12).

Render's free-tier filesystem is ephemeral: anything written to local
``media/`` vanishes on restart/redeploy (CT-03). No S3/R2 bucket is
wired (``django-storages``/``boto3`` are not installed and no bucket
env is confirmed), so uploaded bytes live in PostgreSQL instead —
the same Neon database that already persists the catalog. Images
therefore survive Render restarts with no new paid account.

Trade-off, stated honestly: bytes are served by Django (one query +
response per image, mitigated by ETag/304 + Cache-Control in
``apps.core.media_views``) and count against the Neon storage quota.
When a real object-storage bucket exists, install django-storages +
boto3 and point ``MEDIA_STORAGE_BACKEND`` at the S3 backend; no model
or API change is needed because everything goes through STORAGES.

Private files (deposit receipts under ``receipts/``) also land here —
that only makes them durable. They are NEVER served by the public
media view (prefix allowlist there); staff download stays behind the
permission-checked receipt endpoint.
"""
import hashlib
import mimetypes
import posixpath

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.storage import Storage
from django.utils.deconstruct import deconstructible


def _safe_name(name: str) -> str:
    name = posixpath.normpath(str(name).replace("\\", "/")).lstrip("/")
    if not name or name == "." or name.startswith("../") or "/../" in name:
        raise ValueError("Invalid storage file name.")
    return name


@deconstructible
class DatabaseStorage(Storage):
    """Django storage backend persisting file bytes in StoredFile rows."""

    def _model(self):
        from .models import StoredFile

        return StoredFile

    def _save(self, name, content):
        name = _safe_name(name)
        if hasattr(content, "seek"):
            try:
                content.seek(0)
            except (OSError, ValueError):
                pass
        data = content.read()
        if isinstance(data, str):
            data = data.encode()
        # Derive from the stored name's extension only; a
        # client-supplied content_type is never trusted (spoofed
        # text/html would otherwise be served from the API origin).
        content_type = (
            mimetypes.guess_type(name)[0] or "application/octet-stream"
        )
        self._model().objects.update_or_create(
            name=name,
            defaults={
                "content": data,
                "content_type": content_type,
                "size": len(data),
                "sha256": hashlib.sha256(data).hexdigest(),
            },
        )
        return name

    def _open(self, name, mode="rb"):
        name = _safe_name(name)
        try:
            row = self._model().objects.only("content").get(name=name)
        except self._model().DoesNotExist:
            raise FileNotFoundError(name) from None
        return ContentFile(bytes(row.content), name=name)

    def exists(self, name):
        return self._model().objects.filter(name=_safe_name(name)).exists()

    def delete(self, name):
        self._model().objects.filter(name=_safe_name(name)).delete()

    def size(self, name):
        row = (
            self._model().objects.filter(name=_safe_name(name))
            .values_list("size", flat=True)
            .first()
        )
        if row is None:
            raise FileNotFoundError(name)
        return row

    def url(self, name):
        base = getattr(settings, "MEDIA_URL", "/media/")
        if not base.endswith("/"):
            base += "/"
        return base + _safe_name(name)

    def get_modified_time(self, name):
        row = (
            self._model().objects.filter(name=_safe_name(name))
            .values_list("updated_at", flat=True)
            .first()
        )
        if row is None:
            raise FileNotFoundError(name)
        return row
