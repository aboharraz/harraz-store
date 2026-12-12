"""Public serving of database-stored product media.

Only allowlisted public prefixes (product / used-iPhone images) are
served. Everything else — above all private deposit receipts under
``receipts/`` — returns 404 here even though the bytes are in the
same table; receipts stay behind the staff-only receipt endpoint.
"""
from django.conf import settings
from django.http import Http404, HttpResponse
from django.views.decorators.http import require_GET

from .models import StoredFile

PUBLIC_MEDIA_PREFIXES = ("products/", "used-iphones/")


@require_GET
def serve_media(request, path):
    prefixes = getattr(settings, "MEDIA_PUBLIC_PREFIXES", PUBLIC_MEDIA_PREFIXES)
    if ".." in path.split("/") or not path.startswith(tuple(prefixes)):
        raise Http404("Not found.")
    row = StoredFile.objects.filter(name=path).first()
    if row is None:
        raise Http404("Not found.")
    etag = f'"{row.sha256}"'
    if request.headers.get("If-None-Match") == etag:
        response = HttpResponse(status=304)
    else:
        # Never serve a stored client-supplied type verbatim: only
        # raster image types inline; anything else is an inert
        # attachment (blocks stored-HTML via admin upload spoofing).
        safe_type = row.content_type if row.content_type in (
            "image/jpeg", "image/png", "image/webp", "image/gif",
            "image/avif") else "application/octet-stream"
        response = HttpResponse(bytes(row.content), content_type=safe_type)
        if safe_type == "application/octet-stream":
            response["Content-Disposition"] = "attachment"
    # Bytes for a given name can be replaced by a re-upload, so cache
    # briefly and always allow ETag revalidation instead of immutable.
    response["Cache-Control"] = "public, max-age=3600"
    response["ETag"] = etag
    response["X-Content-Type-Options"] = "nosniff"
    return response
