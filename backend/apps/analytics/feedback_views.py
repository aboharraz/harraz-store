"""Customer feedback: opinions, error reports, improvement ideas.

POST /api/v1/feedback/          public, throttled, honeypot-guarded
GET  /api/v1/admin/feedback/    staff inbox (?status=&kind=&page=)
PATCH /api/v1/admin/feedback/<id>/  staff triage {status}

Spam protection: scoped throttle keyed by trusted-hop IP (5/hour)
plus an IP-only ceiling, a honeypot field bots fill and humans never
see, strict unknown-field rejection, message length bounds, and a
link-count cap. No IP address is stored on the row.
"""
import re

from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.accounts.permissions import IsStaffRole
from apps.core.throttling import trusted_client_ip

from .models import CustomerFeedback, FeedbackKind, FeedbackStatus

_ALLOWED_FIELDS = {"kind", "message", "name", "contact", "page_path",
                   "website"}
_LINK_RE = re.compile(r"(https?://|www\.)", re.IGNORECASE)


class FeedbackThrottle(ScopedRateThrottle):
    scope = "feedback"

    def get_ident(self, request):
        return trusted_client_ip(request)


class FeedbackSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=FeedbackKind.values)
    message = serializers.CharField(min_length=5, max_length=2000)
    name = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=80)
    contact = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=120)
    page_path = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=512)
    # Honeypot: rendered hidden; humans leave it empty.
    website = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=200)

    def to_internal_value(self, data):
        if not isinstance(data, dict):
            raise serializers.ValidationError(
                {"detail": "A JSON object is required."})
        unknown = sorted(set(data.keys()) - _ALLOWED_FIELDS)
        if unknown:
            raise serializers.ValidationError(
                {field: "Unknown field." for field in unknown})
        return super().to_internal_value(data)

    def validate_message(self, value):
        value = value.strip()
        if len(value) < 5:
            raise serializers.ValidationError("Message is too short.")
        if len(_LINK_RE.findall(value)) > 2:
            raise serializers.ValidationError("Too many links.")
        return value

    def validate_page_path(self, value):
        value = value.strip().split("?", 1)[0].split("#", 1)[0]
        if value and (not value.startswith("/") or "://" in value):
            raise serializers.ValidationError("Invalid page path.")
        return value[:512]


def _row(fb):
    return {
        "id": fb.pk, "kind": fb.kind, "message": fb.message,
        "name": fb.name, "contact": fb.contact,
        "page_path": fb.page_path, "status": fb.status,
        "user_email": fb.user.email if fb.user_id else "",
        "created_at": fb.created_at.isoformat(),
    }


class FeedbackCreateView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [FeedbackThrottle]
    throttle_scope = "feedback"

    def post(self, request):
        serializer = FeedbackSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if data.pop("website", ""):
            # Honeypot tripped: pretend success, store nothing.
            return Response({"ok": True}, status=status.HTTP_201_CREATED)
        user = request.user if request.user.is_authenticated else None
        fb = CustomerFeedback.objects.create(user=user, **data)
        return Response({"ok": True, "id": fb.pk},
                        status=status.HTTP_201_CREATED)


class _Pagination(PageNumberPagination):
    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 200


class AdminFeedbackListView(APIView):
    permission_classes = [IsStaffRole]

    def get(self, request):
        qs = CustomerFeedback.objects.select_related("user")
        status_filter = request.query_params.get("status", "")
        kind_filter = request.query_params.get("kind", "")
        if status_filter in FeedbackStatus.values:
            qs = qs.filter(status=status_filter)
        if kind_filter in FeedbackKind.values:
            qs = qs.filter(kind=kind_filter)
        paginator = _Pagination()
        page = paginator.paginate_queryset(qs, request)
        return paginator.get_paginated_response([_row(f) for f in page])


class AdminFeedbackUpdateView(APIView):
    permission_classes = [IsStaffRole]

    def patch(self, request, pk):
        fb = get_object_or_404(CustomerFeedback, pk=pk)
        new_status = str(request.data.get("status", ""))
        if new_status not in FeedbackStatus.values:
            return Response({"detail": "Invalid status."},
                            status=status.HTTP_400_BAD_REQUEST)
        fb.status = new_status
        fb.save(update_fields=["status", "updated_at"])
        return Response(_row(fb))
