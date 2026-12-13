import json

from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsOwnerOrAdministrator, IsStaffRole
from apps.orders.models import Order

from .models import DepositVerification, PaymentAttempt, Refund
from .serializers import (
    CustomerDepositVerificationSerializer, DepositEvidenceSerializer,
    DepositVerificationSerializer, DepositVerifySerializer,
    PaymentAttemptSerializer, RefundProcessSerializer, RefundRequestSerializer,
    RefundSerializer,
)
from .services import (
    mark_cod_collected, process_mock_webhook, process_refund, request_refund,
    submit_deposit_evidence, verify_deposit,
)

_STAFF_ROLES = ("STAFF", "ADMINISTRATOR", "OWNER")


class PaymentAttemptViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = PaymentAttemptSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        qs = PaymentAttempt.objects.prefetch_related("transactions").all()
        if user.role in ("STAFF", "ADMINISTRATOR", "OWNER"):
            return qs
        return qs.filter(order__user=user)

    @action(detail=True, methods=["post"], url_path="collect-cod",
            permission_classes=[IsStaffRole])
    def collect_cod(self, request, pk=None):
        attempt = self.get_object()
        try:
            result = mark_cod_collected(actor=request.user, attempt=attempt)
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc))
        except DjangoValidationError as exc:
            raise ValidationError(str(exc))
        return Response(PaymentAttemptSerializer(result).data)


class DepositVerificationViewSet(viewsets.ModelViewSet):
    """Manual deposit verification.

    Customers submit evidence for their own orders and see their own
    records WITHOUT internal fields; staff see everything and decide
    via the verify action. Submitting evidence never confirms a
    payment — only the staff verify action does.
    """

    permission_classes = [IsAuthenticated]
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        user = self.request.user
        qs = DepositVerification.objects.select_related("order").all()
        if user.role in _STAFF_ROLES:
            order_id = self.request.query_params.get("order")
            if order_id:
                qs = qs.filter(order_id=order_id)
            return qs
        return qs.filter(order__user=user)

    def get_serializer_class(self):
        if self.request.user.role in _STAFF_ROLES:
            return DepositVerificationSerializer
        return CustomerDepositVerificationSerializer

    def create(self, request, *args, **kwargs):
        serializer = DepositEvidenceSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        order = Order.objects.filter(pk=data["order"]).first()
        if order is None:
            raise ValidationError("Unknown order.")
        try:
            record = submit_deposit_evidence(
                actor=request.user, order=order, channel=data["channel"],
                payment_reference=data.get("payment_reference", ""),
                evidence_reference=data.get("evidence_reference", ""),
                note=data.get("note", ""),
            )
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc))
        except DjangoValidationError as exc:
            raise ValidationError(str(exc))
        return Response(
            self.get_serializer(record).data,
            status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="verify",
            permission_classes=[IsStaffRole])
    def verify(self, request, pk=None):
        record = self.get_object()
        serializer = DepositVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            result = verify_deposit(
                actor=request.user, verification=record,
                approve=serializer.validated_data["approve"],
                rejection_reason=serializer.validated_data.get(
                    "rejection_reason", ""),
            )
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc))
        except DjangoValidationError as exc:
            raise ValidationError(str(exc))
        return Response(DepositVerificationSerializer(result).data)


class RefundViewSet(viewsets.ModelViewSet):
    serializer_class = RefundSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        user = self.request.user
        qs = Refund.objects.all()
        if user.role in ("STAFF", "ADMINISTRATOR", "OWNER"):
            return qs
        return qs.filter(order__user=user)

    def create(self, request, *args, **kwargs):
        serializer = RefundRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        order = Order.objects.filter(pk=serializer.validated_data["order"]).first()
        if order is None:
            raise ValidationError("Unknown order.")
        try:
            refund = request_refund(
                actor=request.user, order=order,
                amount=serializer.validated_data["amount"],
                reason=serializer.validated_data.get("reason", ""),
            )
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc))
        except DjangoValidationError as exc:
            raise ValidationError(str(exc))
        return Response(RefundSerializer(refund).data,
                        status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="process",
            permission_classes=[IsOwnerOrAdministrator])
    def process(self, request, pk=None):
        refund = self.get_object()
        serializer = RefundProcessSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            result = process_refund(
                actor=request.user, refund=refund,
                approve=serializer.validated_data["approve"],
            )
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc))
        except DjangoValidationError as exc:
            raise ValidationError(str(exc))
        return Response(RefundSerializer(result).data)


@csrf_exempt
def mock_webhook_view(request):
    """Mock provider webhook receiver.

    CSRF-exempt because providers cannot hold a session CSRF token;
    authenticity comes from the HMAC signature check inside the
    service, which runs before any state change.
    """
    if request.method != "POST":
        return JsonResponse({"error": "method not allowed"}, status=405)
    # Provider callbacks are small JSON envelopes, never file uploads.
    # Bound the body before reading it to avoid memory/CPU abuse.
    try:
        content_length = int(request.META.get("CONTENT_LENGTH") or 0)
    except (TypeError, ValueError):
        return JsonResponse({"error": "invalid content length"}, status=400)
    if content_length > 64 * 1024:
        return JsonResponse({"error": "payload too large"}, status=413)
    signature = request.headers.get("X-Signature", "")
    code, body = process_mock_webhook(raw_body=request.body, signature=signature)
    return JsonResponse(body, status=code)
