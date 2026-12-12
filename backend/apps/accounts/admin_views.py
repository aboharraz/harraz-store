"""User administration API (Phase 03).

Every action delegates to the hardened service layer (the same rules
as the Django admin) and writes an audit record. Only OWNER and
ADMINISTRATOR actors can use these endpoints at all.
"""
from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.services import record_audit

from .models import Role, User, WholesaleStatus
from .permissions import IsOwnerOrAdministrator, IsStaffRole
from .serializers import UserSerializer
from .services import (
    approve_wholesale,
    assign_role,
    reject_wholesale,
    set_account_active,
)


class RoleAssignmentSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=Role.choices)


class ActiveSerializer(serializers.Serializer):
    is_active = serializers.BooleanField()


class AdminUserViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = User.objects.all().order_by("email")
    serializer_class = UserSerializer
    permission_classes = [IsOwnerOrAdministrator]

    def _run(self, request, fn, action_name, **kwargs):
        target = self.get_object()
        try:
            result = fn(actor=request.user, target=target, **kwargs)
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc))
        record_audit(actor=request.user, action=action_name,
                     target_type="User", target_id=target.pk)
        return Response(UserSerializer(result).data)

    @action(detail=True, methods=["post"], url_path="assign-role")
    def assign_role_action(self, request, pk=None):
        serializer = RoleAssignmentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return self._run(request, assign_role, "ADMIN_ASSIGN_ROLE",
                         new_role=serializer.validated_data["role"])

    @action(detail=True, methods=["post"], url_path="approve-wholesale")
    def approve_wholesale_action(self, request, pk=None):
        return self._run(request, approve_wholesale, "ADMIN_APPROVE_WHOLESALE")

    @action(detail=True, methods=["post"], url_path="set-active")
    def set_active_action(self, request, pk=None):
        serializer = ActiveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return self._run(request, set_account_active, "ADMIN_SET_ACTIVE",
                         active=serializer.validated_data["is_active"])


class WholesaleRequestSerializer(serializers.ModelSerializer):
    """Store-admin «Requests» row: shop, owner, contact, date."""

    owner_name = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id", "business_name", "owner_name", "first_name",
            "last_name", "email", "phone", "role",
            "wholesale_status", "is_wholesale_approved",
            "email_verified", "is_active", "date_joined",
        ]
        read_only_fields = fields

    def get_owner_name(self, obj):
        return obj.get_full_name().strip() or obj.first_name


class WholesaleRequestListView(APIView):
    """GET /admin/wholesale-requests/ — staff queue.

    Defaults to pending applications (oldest first);
    ?status=pending|approved|rejected|all filters explicitly.
    """

    permission_classes = [IsStaffRole]

    def get(self, request):
        status_filter = request.query_params.get("status", "pending")
        qs = User.objects.exclude(
            wholesale_status=WholesaleStatus.NONE).order_by("date_joined")
        if status_filter != "all":
            if status_filter not in WholesaleStatus.values:
                return Response(
                    {"error": {"code": "invalid_status",
                               "message": "Unknown wholesale status.",
                               "details": {}}},
                    status=status.HTTP_400_BAD_REQUEST)
            qs = qs.filter(wholesale_status=status_filter)
        return Response(WholesaleRequestSerializer(qs, many=True).data)


class WholesaleRequestActionView(APIView):
    """POST /admin/wholesale-requests/<id>/approve|reject/.

    OWNER/ADMINISTRATOR only (service re-checks fresh DB role;
    an OWNER may approve their own application). Audit-logged.
    """

    permission_classes = [IsOwnerOrAdministrator]
    action_name = None  # "approve" | "reject", set in urls

    def post(self, request, pk=None):
        target = get_object_or_404(User, pk=pk)
        if target.wholesale_status != WholesaleStatus.PENDING:
            return Response(
                {"error": {"code": "wholesale_not_pending",
                           "message": "Wholesale request is not pending.",
                           "details": {}}},
                status=status.HTTP_400_BAD_REQUEST)
        fn = approve_wholesale if self.action_name == "approve" \
            else reject_wholesale
        try:
            result = fn(actor=request.user, target=target)
        except DjangoPermissionDenied as exc:
            raise PermissionDenied(str(exc))
        except ValueError:
            return Response(
                {"error": {"code": "wholesale_not_pending",
                           "message": "Wholesale request is not pending.",
                           "details": {}}},
                status=status.HTTP_400_BAD_REQUEST)
        record_audit(
            actor=request.user,
            action=("WHOLESALE_APPROVED" if self.action_name == "approve"
                    else "WHOLESALE_REJECTED"),
            target_type="User", target_id=target.pk,
            metadata={"business_name": result.business_name})
        return Response(WholesaleRequestSerializer(result).data)
