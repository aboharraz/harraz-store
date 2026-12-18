"""First-party storefront event tracking (admin rebuild, 2026-12-12).

Privacy by design:
- No IP address is ever stored on an event.
- The client session identifier is stored ONLY as its SHA-256 hash
  (``session_key_hash``); the raw value never reaches the database.
- No price/cost/wholesale data, no free-form metadata blob: the
  ingest serializer (apps.analytics.event_views) rejects unknown
  fields, so nothing sensitive can be smuggled into a row.
"""
from django.conf import settings
from django.db import models


class StoreEventType(models.TextChoices):
    PAGE_VIEW = "page_view", "Page view"
    PRODUCT_VIEW = "product_view", "Product view"
    SEARCH = "search", "Search"
    ADD_TO_CART = "add_to_cart", "Add to cart"
    CHECKOUT_START = "checkout_start", "Checkout start"


class TrafficSource(models.TextChoices):
    """Coarse first-touch source bucket — never a raw referrer/UTM."""

    UNKNOWN = "unknown", "Unknown"
    DIRECT = "direct", "Direct"
    GOOGLE = "google", "Google"
    FACEBOOK = "facebook", "Facebook"
    INSTAGRAM = "instagram", "Instagram"
    TIKTOK = "tiktok", "TikTok"
    WHATSAPP = "whatsapp", "WhatsApp"
    YOUTUBE = "youtube", "YouTube"
    X = "x", "X"
    SEARCH = "search", "Other search"
    SOCIAL = "social", "Other social"
    REFERRAL = "referral", "Other referral"
    CAMPAIGN = "campaign", "Campaign"


class DeviceType(models.TextChoices):
    """Coarse device bucket derived server-side; UA is never stored."""

    UNKNOWN = "unknown", "Unknown"
    MOBILE = "mobile", "Mobile"
    TABLET = "tablet", "Tablet"
    DESKTOP = "desktop", "Desktop"


class StoreEvent(models.Model):
    """One first-party storefront event.

    ``search_term`` is stored normalized (trimmed, whitespace
    collapsed, case-folded, max 120 chars) by the ingest serializer.
    ``path`` is stored without query string or fragment.
    """

    event_type = models.CharField(
        max_length=20, choices=StoreEventType.choices, db_index=True)
    product = models.ForeignKey(
        "catalog.Product", null=True, blank=True,
        on_delete=models.SET_NULL, related_name="store_events")
    category_slug = models.SlugField(max_length=120, blank=True, default="")
    search_term = models.CharField(max_length=120, blank=True, default="")
    results_count = models.PositiveIntegerField(null=True, blank=True)
    # SHA-256 hex digest of the client session key — never the raw key.
    session_key_hash = models.CharField(max_length=64, blank=True, default="")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name="store_events")
    path = models.CharField(max_length=512, blank=True, default="")
    traffic_source = models.CharField(
        max_length=20, choices=TrafficSource.choices,
        default=TrafficSource.UNKNOWN, db_index=True)
    # Exact referring SITE, hostname only (e.g. "l.facebook.com") —
    # never a path, query string, or full referrer URL. Blank for
    # direct/internal visits and rows recorded before this existed.
    referrer_domain = models.CharField(
        max_length=253, blank=True, default="", db_index=True)
    device_type = models.CharField(
        max_length=10, choices=DeviceType.choices,
        default=DeviceType.UNKNOWN, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["event_type", "created_at"],
                         name="ev_type_created_idx"),
            models.Index(fields=["product", "event_type"],
                         name="ev_product_idx"),
            models.Index(fields=["search_term", "event_type"],
                         name="ev_search_idx"),
            models.Index(fields=["session_key_hash", "created_at"],
                         name="ev_session_idx"),
            models.Index(fields=["category_slug", "event_type"],
                         name="ev_category_idx"),
        ]

    def __str__(self):
        return f"{self.event_type} @ {self.created_at:%Y-%m-%d %H:%M}"


class FeedbackKind(models.TextChoices):
    OPINION = "opinion", "Opinion"
    ERROR = "error", "Error report"
    IMPROVEMENT = "improvement", "Improvement suggestion"


class FeedbackStatus(models.TextChoices):
    NEW = "new", "New"
    READ = "read", "Read"
    DONE = "done", "Done"


class CustomerFeedback(models.Model):
    """Customer opinion / error report / improvement suggestion.

    Submitted from the public /feedback page (footer + account links).
    No IP address is stored; spam control is throttle + honeypot +
    link limits in apps.analytics.feedback_views.
    """

    kind = models.CharField(
        max_length=20, choices=FeedbackKind.choices, db_index=True)
    message = models.TextField(max_length=2000)
    name = models.CharField(max_length=80, blank=True, default="")
    # Optional phone or email the customer chose to leave for follow-up.
    contact = models.CharField(max_length=120, blank=True, default="")
    page_path = models.CharField(max_length=512, blank=True, default="")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name="feedback")
    status = models.CharField(
        max_length=10, choices=FeedbackStatus.choices,
        default=FeedbackStatus.NEW, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "created_at"],
                         name="fb_status_created_idx"),
            models.Index(fields=["kind", "created_at"],
                         name="fb_kind_created_idx"),
        ]

    def __str__(self):
        return f"{self.kind}: {self.message[:40]}"
