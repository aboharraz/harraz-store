"""Reusable DRF permission classes enforcing the role matrix server-side.

Frontend visibility is never an authorization mechanism; every
protected endpoint must use one of these (or an equivalent check).
"""
from rest_framework.permissions import BasePermission

from .models import Role


class _RolePermission(BasePermission):
    allowed_roles: tuple[str, ...] = ()

    def has_permission(self, request, view) -> bool:
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.role in self.allowed_roles
        )


class IsOwner(_RolePermission):
    allowed_roles = (Role.OWNER,)


class IsAdministrator(_RolePermission):
    allowed_roles = (Role.ADMINISTRATOR,)


class IsOwnerOrAdministrator(_RolePermission):
    allowed_roles = (Role.OWNER, Role.ADMINISTRATOR)


class IsStaffRole(_RolePermission):
    allowed_roles = (Role.STAFF, Role.ADMINISTRATOR, Role.OWNER)


class IsWholesaleCustomer(_RolePermission):
    allowed_roles = (Role.WHOLESALE_CUSTOMER,)

    def has_permission(self, request, view) -> bool:
        return super().has_permission(request, view) and bool(
            request.user.is_wholesale_approved
        )
