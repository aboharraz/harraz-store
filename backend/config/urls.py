from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from rest_framework.permissions import IsAdminUser

from apps.core.media_views import serve_media

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include("apps.core.urls")),
    path("api/v1/", include("apps.accounts.urls")),
    path("api/v1/", include("apps.catalog.urls")),
    path("api/v1/", include("apps.inventory.urls")),
    path("api/v1/", include("apps.customers.urls")),
    path("api/v1/", include("apps.orders.urls")),
    path("api/v1/", include("apps.payments.urls")),
    path("api/v1/", include("apps.shipping.urls")),
    path("api/v1/", include("apps.analytics.urls")),
    path("api/schema/", SpectacularAPIView.as_view(permission_classes=[IsAdminUser]), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema", permission_classes=[IsAdminUser]), name="swagger-ui"),
    # Public product media, served from database storage in every
    # environment: Render's filesystem is ephemeral, so bytes live in
    # PostgreSQL (apps.core.storage.DatabaseStorage). The view
    # allowlists public prefixes only; receipts are NEVER served
    # here, they go through the staff-only receipt endpoint.
    path("media/<path:path>", serve_media, name="media-serve"),
]

# Local-filesystem media (only relevant if MEDIA_STORAGE_BACKEND is
# switched back to FileSystemStorage for local development).
if settings.DEBUG and "FileSystemStorage" in settings.STORAGES["default"]["BACKEND"]:
    urlpatterns += static(settings.MEDIA_URL,
                          document_root=settings.MEDIA_ROOT)
