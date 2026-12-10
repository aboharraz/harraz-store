from django.http import JsonResponse
from django.views.decorators.http import require_GET


@require_GET
def health_check(request):
    """Liveness probe. Returns no version, database, or config details."""
    return JsonResponse({"status": "ok", "service": "harraz-store"})
