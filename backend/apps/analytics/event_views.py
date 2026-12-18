"""Public first-party event ingest: POST /api/v1/events/.

Strict by design:
- Unknown fields are REJECTED (400), so cost/wholesale prices, IPs,
  user ids or any other sensitive payload can never be stored.
- ``session_key`` is stored only as its SHA-256 hash.
- ``path`` is stored without query string/fragment.
- ``search_term`` is normalized (trim, collapse whitespace, casefold).
- No IP address is persisted anywhere on the event row. The throttle
  keys on (trusted-hop IP, hashed session) in the cache only, so
  visitors sharing the Vercel egress address do not lock each other
  out, while one session still gets at most the scoped rate.

Authentication: default session auth is kept, so a logged-in visitor's
events carry their user FK; anonymous events carry user=None. CSRF
therefore applies to authenticated posts exactly like cart/checkout.
"""
import hashlib
import re

from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.catalog.models import Category, Product, ProductStatus
from apps.core.throttling import trusted_client_ip

from .models import DeviceType, StoreEvent, StoreEventType, TrafficSource

_ALLOWED_FIELDS = {
    "event_type", "product_id", "category_slug", "search_term",
    "results_count", "session_key", "path", "traffic_source",
    "referrer_domain",
}
_PRODUCT_REQUIRED = {StoreEventType.PRODUCT_VIEW, StoreEventType.ADD_TO_CART}
_SLUG_RE = re.compile(r"^[-a-zA-Z0-9_]+$")
# Hostname only: labels + a real TLD. Rejects schemes, paths, ports,
# userinfo, IP literals, localhost and anything with an underscore,
# so a full referrer URL can never be stored in this field.
_HOSTNAME_RE = re.compile(
    r"^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$")


class StoreEventThrottle(ScopedRateThrottle):
    """Scoped throttle keyed by trusted-hop IP + hashed session key."""

    def get_ident(self, request):
        return trusted_client_ip(request)

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        session_key = ""
        try:
            data = request.data
            if hasattr(data, "get"):
                session_key = str(data.get("session_key", "") or "")
        except Exception:
            session_key = ""
        if session_key:
            digest = hashlib.sha256(session_key.encode()).hexdigest()[:16]
            ident = f"{ident}:{digest}"
        return self.cache_format % {"scope": self.scope, "ident": ident}


def normalize_search_term(value: str) -> str:
    return " ".join(str(value or "").split()).casefold()[:120]


class _StrictIntegerField(serializers.IntegerField):
    """Reject bools/floats that int() would silently coerce."""

    def to_internal_value(self, data):
        if isinstance(data, bool) or isinstance(data, float):
            self.fail("invalid")
        return super().to_internal_value(data)


class StoreEventIngestSerializer(serializers.Serializer):
    event_type = serializers.ChoiceField(choices=StoreEventType.values)
    product_id = _StrictIntegerField(
        required=False, allow_null=True, default=None, min_value=1)
    category_slug = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=120)
    search_term = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=120)
    results_count = _StrictIntegerField(
        required=False, allow_null=True, default=None,
        min_value=0, max_value=1_000_000)
    session_key = serializers.CharField(min_length=8, max_length=128)
    path = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=512)
    # Coarse bucket only (validated against the enum); a raw
    # referrer URL or UTM value can never be stored.
    traffic_source = serializers.ChoiceField(
        choices=TrafficSource.values, required=False,
        default=TrafficSource.UNKNOWN)
    # Exact referring site, hostname only — validated below.
    referrer_domain = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=253)

    def to_internal_value(self, data):
        if not isinstance(data, dict):
            raise serializers.ValidationError(
                {"detail": "A JSON object is required."})
        unknown = sorted(set(data.keys()) - _ALLOWED_FIELDS)
        if unknown:
            raise serializers.ValidationError(
                {field: "Unknown field." for field in unknown})
        return super().to_internal_value(data)

    def validate_category_slug(self, value):
        value = value.strip()
        if value and not _SLUG_RE.match(value):
            raise serializers.ValidationError("Invalid category slug.")
        return value

    def validate_referrer_domain(self, value):
        value = value.strip().lower().rstrip(".")
        if not value:
            return ""
        if not _HOSTNAME_RE.match(value) or value.endswith(".local"):
            raise serializers.ValidationError(
                "Referrer domain must be a hostname only.")
        return value

    def validate_path(self, value):
        value = value.strip()
        if not value:
            return ""
        # Store the path only — never a query string or fragment,
        # which could carry search terms or tokens.
        value = value.split("?", 1)[0].split("#", 1)[0]
        if not value.startswith("/") or "://" in value:
            raise serializers.ValidationError(
                "Path must be a site-relative path starting with '/'.")
        if any(ord(ch) < 32 for ch in value):
            raise serializers.ValidationError("Invalid path.")
        return value[:512]

    def validate(self, attrs):
        event_type = attrs["event_type"]
        product_id = attrs.get("product_id")
        search_term = normalize_search_term(attrs.get("search_term", ""))
        results_count = attrs.get("results_count")

        if event_type in _PRODUCT_REQUIRED and not product_id:
            raise serializers.ValidationError(
                {"product_id": "Required for this event type."})
        if event_type == StoreEventType.SEARCH:
            if not search_term:
                raise serializers.ValidationError(
                    {"search_term": "Required for search events."})
            if results_count is None:
                raise serializers.ValidationError(
                    {"results_count": "Required for search events."})
        else:
            if search_term:
                raise serializers.ValidationError(
                    {"search_term": "Only allowed for search events."})
            if results_count is not None:
                raise serializers.ValidationError(
                    {"results_count": "Only allowed for search events."})

        product = None
        if product_id:
            product = Product.objects.filter(
                pk=product_id, status=ProductStatus.ACTIVE).first()
            if product is None:
                raise serializers.ValidationError(
                    {"product_id": "Unknown product."})

        category_slug = attrs.get("category_slug", "")
        if category_slug and not Category.objects.filter(
                slug=category_slug).exists():
            raise serializers.ValidationError(
                {"category_slug": "Unknown category."})
        # A product event without an explicit category inherits the
        # product's real category slug (server-side fact, not client
        # input) so category funnels stay complete.
        if product is not None and not category_slug:
            category_slug = product.category.slug

        attrs["product"] = product
        attrs["category_slug"] = category_slug
        attrs["search_term"] = search_term
        return attrs


class StoreEventIpThrottle(ScopedRateThrottle):
    """Second, IP-only ceiling: rotating fake session_keys must not
    mint unlimited ingest buckets (analytics poisoning / DB flood).
    Generous because rewritten visitors share the Vercel egress IP."""

    scope = "store_events_ip"

    def get_ident(self, request):
        return trusted_client_ip(request)


def device_type_from_user_agent(user_agent: str) -> str:
    """Coarse bucket from the UA header; the UA itself is discarded."""
    ua = (user_agent or "").lower()
    if not ua:
        return DeviceType.UNKNOWN
    if any(k in ua for k in ("ipad", "tablet", "kindle", "silk/")) or (
            "android" in ua and "mobile" not in ua):
        return DeviceType.TABLET
    if any(k in ua for k in (
            "mobile", "iphone", "ipod", "android", "windows phone",
            "blackberry", "opera mini", "iemobile")):
        return DeviceType.MOBILE
    return DeviceType.DESKTOP


class StoreEventIngestView(APIView):
    permission_classes = [AllowAny]
    # Scoped throttle REPLACES the default anon/user throttles:
    # 100/hour anon would strangle legitimate page-view traffic.
    throttle_classes = [StoreEventThrottle, StoreEventIpThrottle]
    throttle_scope = "store_events"
    serializer_class = StoreEventIngestSerializer

    def post(self, request):
        serializer = StoreEventIngestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user = request.user if request.user.is_authenticated else None
        event = StoreEvent.objects.create(
            event_type=data["event_type"],
            product=data["product"],
            category_slug=data["category_slug"],
            search_term=data["search_term"],
            results_count=data["results_count"],
            session_key_hash=hashlib.sha256(
                data["session_key"].encode()).hexdigest(),
            user=user,
            path=data["path"],
            traffic_source=data["traffic_source"],
            referrer_domain=data["referrer_domain"],
            device_type=device_type_from_user_agent(
                request.META.get("HTTP_USER_AGENT", "")),
        )
        return Response(
            {"id": event.pk, "event_type": event.event_type},
            status=status.HTTP_201_CREATED)
