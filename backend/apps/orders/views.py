from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from rest_framework.permissions import AllowAny, IsAuthenticated

from apps.accounts.permissions import IsStaffRole
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.audit.services import record_audit
from apps.catalog.models import Product, ProductVariant
from apps.customers.models import Address
from apps.payments.services import collect_remaining_balance, create_payment_attempt

from .models import CartItem, Order
from .serializers import (
    AddToCartSerializer, CartSerializer, CheckoutSerializer,
    GuestCheckoutSerializer, GuestTrackSerializer, InvoiceSerializer,
    OrderSerializer,
    TransitionSerializer, UpdateCartItemSerializer,
)
from .services import (
    GuestOrderLimit, add_to_cart, checkout, get_guest_order, get_or_create_cart,
    get_invoice_order, guest_checkout, transition_order,
)


def _drf_errors(exc):
    if isinstance(exc, DjangoPermissionDenied):
        raise PermissionDenied(str(exc))
    raise ValidationError(str(exc))


class MyCartView(APIView):
    serializer_class = CartSerializer
    permission_classes = [IsAuthenticated]

    def get(self, request):
        cart = get_or_create_cart(request.user)
        return Response(CartSerializer(cart, context={"request": request}).data)


class CartItemView(APIView):
    serializer_class = AddToCartSerializer
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = AddToCartSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            product = Product.objects.get(pk=data["product"])
            variant = (
                ProductVariant.objects.get(pk=data["variant"])
                if data.get("variant") else None
            )
        except (Product.DoesNotExist, ProductVariant.DoesNotExist):
            raise ValidationError("Unknown product or variant.")
        try:
            add_to_cart(user=request.user, product=product, variant=variant,
                        quantity=data["quantity"])
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            _drf_errors(exc)
        cart = get_or_create_cart(request.user)
        return Response(CartSerializer(cart, context={"request": request}).data,
                        status=status.HTTP_201_CREATED)

    def patch(self, request, item_id):
        serializer = UpdateCartItemSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        item = CartItem.objects.filter(
            pk=item_id, cart__user=request.user
        ).first()
        if item is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        item.quantity = serializer.validated_data["quantity"]
        item.save(update_fields=["quantity", "updated_at"])
        cart = get_or_create_cart(request.user)
        return Response(CartSerializer(cart, context={"request": request}).data)

    def delete(self, request, item_id):
        deleted, _ = CartItem.objects.filter(
            pk=item_id, cart__user=request.user
        ).delete()
        if not deleted:
            return Response(status=status.HTTP_404_NOT_FOUND)
        return Response(status=status.HTTP_204_NO_CONTENT)


class CheckoutView(APIView):
    serializer_class = CheckoutSerializer
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "checkout"

    def post(self, request):
        serializer = CheckoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        address = None
        if data.get("address"):
            address = Address.objects.filter(
                pk=data["address"], user=request.user
            ).first()
            if address is None:
                raise ValidationError("Address not found.")
        try:
            # Order + payment attempt + audit commit together: a retry
            # can never find an order missing its COD attempt.
            with transaction.atomic():
                order, created = checkout(
                    user=request.user,
                    idempotency_key=data["idempotency_key"],
                    delivery_method=data["delivery_method"],
                    address=address,
                    customer_notes=data.get("customer_notes", ""),
                    delivery_area_id=data.get("delivery_area_id"),
                )
                if created:
                    create_payment_attempt(order=order, method="COD")
                    record_audit(actor=request.user, action="ORDER_PLACED",
                                 target_type="Order", target_id=order.pk,
                                 metadata={"number": order.number})
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            _drf_errors(exc)
        return Response(
            OrderSerializer(order).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class OrderViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = OrderSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        qs = Order.objects.prefetch_related("items").all()
        if user.role in ("STAFF", "ADMINISTRATOR", "OWNER"):
            return qs
        return qs.filter(user=user)

    @action(detail=True, methods=["post"], url_path="transition")
    def transition(self, request, pk=None):
        order = self.get_object()
        serializer = TransitionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            result = transition_order(
                actor=request.user, order=order,
                new_status=serializer.validated_data["status"],
            )
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            _drf_errors(exc)
        record_audit(actor=request.user, action="ORDER_TRANSITION",
                     target_type="Order", target_id=order.pk,
                     metadata={"to": result.status, "number": result.number})
        return Response(OrderSerializer(result).data)

    @action(detail=True, methods=["post"], url_path="collect-remaining",
            permission_classes=[IsStaffRole])
    def collect_remaining(self, request, pk=None):
        """Staff records remaining COD cash collected on delivery;
        completes FULLY_PAID only from a verified deposit + this
        verified collection (see payments.services)."""
        order = self.get_object()
        try:
            attempt = collect_remaining_balance(
                actor=request.user, order=order)
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            _drf_errors(exc)
        order.refresh_from_db()
        data = OrderSerializer(order).data
        data["remaining_payment_attempt"] = (
            {"id": attempt.pk, "amount": str(attempt.amount),
             "status": attempt.status} if attempt else None)
        return Response(data)

    @action(detail=True, methods=["post"], url_path="cancel")
    def cancel(self, request, pk=None):
        order = self.get_object()
        try:
            result = transition_order(actor=request.user, order=order,
                                      new_status="CANCELLED")
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            _drf_errors(exc)
        record_audit(actor=request.user, action="ORDER_CANCELLED",
                     target_type="Order", target_id=order.pk)
        return Response(OrderSerializer(result).data)


class GuestCheckoutView(APIView):
    """Persistent guest checkout (no account). AllowAny with
    authentication_classes=[] so no session identity/CSRF applies —
    the guest is identified by phone + lookup token only, priced
    retail server-side, and rate-limited per source."""
    serializer_class = GuestCheckoutSerializer
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "guest_checkout"

    def post(self, request):
        serializer = GuestCheckoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            with transaction.atomic():
                order, created, token = guest_checkout(
                    idempotency_key=data["idempotency_key"],
                    recipient_name=data["recipient_name"],
                    phone=data["phone"],
                    governorate_id=data["governorate_id"],
                    address=data["address"], notes=data.get("notes", ""),
                    items=data["items"],
                    delivery_area_id=data.get("delivery_area_id"))
                if created:
                    create_payment_attempt(order=order, method="COD")
                    record_audit(
                        action="GUEST_ORDER_PLACED", target_type="Order",
                        target_id=order.pk,
                        metadata={"number": order.number,
                                  "shipping_fee_known":
                                      order.shipping_fee_known})
        except GuestOrderLimit as exc:
            # Actionable 400 for the guest caps (finding 4): the storefront
            # maps error.code to localized copy, so a guest learns WHY the
            # order was refused and what to do instead.
            return Response(
                {"error": {"code": "guest_limit",
                           "message": str(exc),
                           "details": {"limit": exc.limit}}},
                status=status.HTTP_400_BAD_REQUEST)
        except (DjangoValidationError, DjangoPermissionDenied) as exc:
            _drf_errors(exc)
        body = OrderSerializer(order).data
        body["guest_lookup_token"] = token
        return Response(
            body,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class GuestTrackView(APIView):
    """Guest order tracking by order number + lookup token."""
    serializer_class = GuestTrackSerializer
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "guest_tracking"

    def post(self, request):
        serializer = GuestTrackSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        order = get_guest_order(
            order_number=data["order_number"],
            guest_lookup_token=data["guest_lookup_token"],
            phone=data.get("phone", ""))
        if order is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        return Response(OrderSerializer(order).data)


class InvoiceView(APIView):
    """Online buyer invoice by signed link (no login needed — the
    HMAC token in the URL is the credential). Generic 404 on any
    mismatch, throttled like guest tracking, never cached/indexed."""
    serializer_class = InvoiceSerializer
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "guest_tracking"

    def get(self, request, order_number, token):
        order = get_invoice_order(order_number=order_number, token=token)
        if order is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        response = Response(InvoiceSerializer(order).data)
        response["Cache-Control"] = "no-store"
        response["X-Robots-Tag"] = "noindex, nofollow"
        return response
