"""Lightweight brute-force guard for the Django admin login.

The API login endpoint already has a scoped DRF throttle (5/min).
Django's own admin login has none, so this middleware counts failed
admin login attempts per client IP in the cache and returns HTTP 429
once the limit is hit, for a cooling-off window. With the default
local-memory cache this is per-process, which matches the single
free-tier worker; move to a shared cache if the deployment scales.
"""
from django.core.cache import cache
from django.http import HttpResponse

ADMIN_LOGIN_PATH = "/admin/login/"
MAX_FAILURES = 5
WINDOW_SECONDS = 15 * 60


def _client_ip(request) -> str:
    # Behind Render's proxy the real client is the first
    # X-Forwarded-For entry; fall back to REMOTE_ADDR.
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR", "unknown")


class AdminLoginThrottleMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        is_admin_login = (
            request.path == ADMIN_LOGIN_PATH and request.method == "POST"
        )
        key = f"admin-login-failures:{_client_ip(request)}"
        if is_admin_login and (cache.get(key) or 0) >= MAX_FAILURES:
            return HttpResponse(
                "Too many failed login attempts. Try again later.",
                status=429,
            )
        response = self.get_response(request)
        if is_admin_login:
            if response.status_code == 302:
                cache.delete(key)  # successful login clears the count
            elif response.status_code == 200:
                # Admin login re-renders the form (200) on failure.
                try:
                    cache.incr(key)
                except ValueError:
                    cache.set(key, 1, WINDOW_SECONDS)
        return response
