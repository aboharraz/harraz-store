"""Throttle identity that cannot be spoofed via X-Forwarded-For.

Production chain: visitor -> (Vercel rewrite) -> Render edge
(Cloudflare) -> Django. Render's edge APPENDS to X-Forwarded-For:
the last entry is the Cloudflare edge address and the second-last
is the address the edge actually saw (the real client on direct
requests, Vercel egress on rewritten ones). Anything further left
is client-supplied and forgeable, so it is never trusted here.

DRF's default ident (NUM_PROXIES unset) is the WHOLE XFF string,
so rotating a forged prefix minted a fresh throttle bucket per
request — login/register throttles were evadable by anyone hitting
the Render origin directly. NUM_PROXIES=2 in settings fixes the
default throttles; this scoped throttle additionally keys auth
scopes by (trusted-hop IP, submitted email) so that visitors
sharing the Vercel egress address do not lock each other out,
while one source still gets only the scoped rate per account.
"""
import hashlib

from rest_framework.exceptions import APIException
from rest_framework.throttling import ScopedRateThrottle


def trusted_client_ip(request) -> str:
    xff = request.META.get("HTTP_X_FORWARDED_FOR", "")
    addrs = [a.strip() for a in xff.split(",") if a.strip()]
    if len(addrs) >= 2:
        return addrs[-2]
    if addrs:
        return addrs[-1]
    return request.META.get("REMOTE_ADDR", "unknown")


class AuthRateLimited(APIException):
    """429 with a real wait time the client can count down.

    DRF's ``Throttled`` would carry the wait too, but its code is
    ``throttled`` and this project's error envelope is what the
    storefront reads, so the code and retry_after are made explicit.
    """

    status_code = 429
    default_detail = "Too many attempts in a short time. Try again later."
    default_code = "rate_limited"

    def __init__(self, wait):
        self.wait = wait
        super().__init__()


class AuthScopedRateThrottle(ScopedRateThrottle):
    """Scoped throttle keyed by trusted-hop IP + submitted email."""

    def throttle_failure(self):
        raise AuthRateLimited(self.wait())

    def get_ident(self, request):
        return trusted_client_ip(request)

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        email = ""
        try:
            data = request.data
            if hasattr(data, "get"):
                email = str(data.get("email", "") or "").strip().lower()
        except Exception:
            email = ""
        if email:
            digest = hashlib.sha256(email.encode()).hexdigest()[:16]
            ident = f"{ident}:{digest}"
        return self.cache_format % {"scope": self.scope, "ident": ident}
