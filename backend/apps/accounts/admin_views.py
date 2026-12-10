"""User administration API (Phase 03).

Every action delegates to the hardened service layer (the same rules
as the Django admin) and writes an audit record. Only OWNER and
ADMINISTRATOR actors can use these endpoints at all.
"""
from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from apps.audit.services import record_audit

from .models import Role, User
from .permissions import IsOwnerOrAdministrator
from .serializers import UserSerializer
from .services import approve_wholesale, assign_role, set_account_active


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
