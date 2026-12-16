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
    # The first XFF entry is client-forgeable. Render's edge appends
    # (client, cloudflare-edge), so the second-from-right entry is
    # the address the edge actually saw; CF-Connecting-IP (set by
    # Cloudflare, rejected if client-supplied) is preferred when
    # present. Admin is reached directly, not via the Vercel rewrite.
    cf = request.META.get("HTTP_CF_CONNECTING_IP", "").strip()
    if cf:
        return cf
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
    addrs = [a.strip() for a in forwarded.split(",") if a.strip()]
    if len(addrs) >= 2:
        return addrs[-2]
    if addrs:
        return addrs[-1]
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


class ContentSecurityPolicyMiddleware:
    """Baseline CSP for the API origin (audit 2026-12-16).

    The API serves JSON + product images only, so the default policy
    denies everything; Django admin (same origin, inline styles/
    scripts from Django itself) and the owner-only Swagger UI get a
    narrow same-origin policy. The storefront's own CSP lives in the
    frontend deployment and is unaffected.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if "Content-Security-Policy" not in response:
            if request.path.startswith(("/admin/", "/api/docs/")):
                response["Content-Security-Policy"] = (
                    "default-src 'self'; img-src 'self' data:; "
                    "style-src 'self' 'unsafe-inline'; "
                    "script-src 'self' 'unsafe-inline'; "
                    "frame-ancestors 'none'; base-uri 'self'; "
                    "form-action 'self'")
            else:
                response["Content-Security-Policy"] = (
                    "default-src 'none'; frame-ancestors 'none'; "
                    "base-uri 'none'; form-action 'none'")
        return response
