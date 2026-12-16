from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsOwnerOrAdministrator

from .models import Address, CustomerProfile, WholesaleApplication
from .serializers import (
    AddressSerializer, CustomerProfileSerializer,
    WholesaleApplicationSerializer, WholesaleReviewSerializer,
)
from .services import review_application


class MyProfileView(APIView):
    serializer_class = CustomerProfileSerializer
    permission_classes = [IsAuthenticated]

    def get(self, request):
        profile, _ = CustomerProfile.objects.get_or_create(user=request.user)
        return Response(CustomerProfileSerializer(profile).data)

    def patch(self, request):
        profile, _ = CustomerProfile.objects.get_or_create(user=request.user)
        serializer = CustomerProfileSerializer(profile, data=request.data,
                                               partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class AddressViewSet(viewsets.ModelViewSet):
    """Own addresses only — the queryset is the IDOR protection."""
    serializer_class = AddressSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Address.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        self._apply_default(serializer)
        serializer.save(user=self.request.user)

    def perform_update(self, serializer):
        self._apply_default(serializer)
        serializer.save()

    def _apply_default(self, serializer):
        if serializer.validated_data.get("is_default"):
            Address.objects.filter(
                user=self.request.user, is_default=True
            ).update(is_default=False)


class WholesaleApplicationViewSet(viewsets.ModelViewSet):
    serializer_class = WholesaleApplicationSerializer
    permission_classes = [IsAuthenticated]
    # Applications are create/read + staff review only: no client
    # PATCH/DELETE of a submitted (or decided) application.
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        user = self.request.user
        if user.role in ("OWNER", "ADMINISTRATOR"):
            return WholesaleApplication.objects.select_related("user").all()
        return WholesaleApplication.objects.filter(user=user)

    def perform_create(self, serializer):
        application = serializer.save(user=self.request.user)
        # Legacy application path also moves the account to PENDING
        # (unless already approved/pending) so Profile/pricing agree.
        from apps.accounts.models import User as _User
        _User.objects.filter(
            pk=self.request.user.pk,
            wholesale_status__in=["none", "rejected"],
        ).update(
            wholesale_status="pending", is_wholesale_approved=False,
            business_name=application.business_name,
        )

    @action(detail=True, methods=["post"], url_path="review",
            permission_classes=[IsOwnerOrAdministrator])
    def review(self, request, pk=None):
        application = self.get_object()
        serializer = WholesaleReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            result = review_application(
                actor=request.user, application=application,
                approve=serializer.validated_data["approve"],
                notes=serializer.validated_data.get("notes", ""),
            )
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc))
        except DjangoValidationError as exc:
            raise ValidationError(str(exc))
        return Response(WholesaleApplicationSerializer(result).data,
                        status=status.HTTP_200_OK)
