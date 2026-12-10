"""Django admin for User — server-side authorization enforcement.

Field hiding / readonly fields are NOT the protection. Enforcement
lives in save_model(), delete_model(), delete_queryset() and
save_related(), which re-validate the acting admin's CURRENT
database role before anything is persisted.

EXACT PERMISSION DEFINITION (Final Security Patch)
--------------------------------------------------
Sensitive fields: role, is_active, is_staff, is_superuser,
is_wholesale_approved. "Privileged target" = a user whose CURRENT
role is OWNER or ADMINISTRATOR.

OWNER actor:
  - May change any sensitive field on OTHER users, including
    granting OWNER, is_staff, is_superuser, groups and direct
    user_permissions.
  - May activate/deactivate any other user, including administrators.
  - May delete any other user (individual or bulk).
  - May NOT modify their own sensitive fields or delete themselves.

ADMINISTRATOR actor:
  - May change role on non-privileged targets, except granting OWNER.
  - May NOT establish wholesale status in the admin at all: the pair
    (WHOLESALE_CUSTOMER, is_wholesale_approved=True) is created only
    by services.approve_wholesale(). Setting the role, the flag, or
    both together in the admin is rejected, as is any inconsistent
    final combination. Leaving the wholesale role in the admin is
    allowed only as a consistent exit (role changed away AND the
    flag cleared in the same save).
  - May activate/deactivate ONLY non-privileged targets
    (STAFF / WHOLESALE_CUSTOMER / CUSTOMER).
  - May delete ONLY non-privileged targets.
  - May NOT: deactivate an OWNER, activate/deactivate another
    ADMINISTRATOR, change is_staff/is_superuser, modify groups or
    user_permissions, modify their own sensitive fields, or delete
    themselves, an OWNER, or another ADMINISTRATOR.

Any other actor: no sensitive changes, no permission assignment,
no deletions through this admin.

Django groups / user_permissions relationship: they govern DJANGO
admin and model-permission access only. HARRAZ STORE business roles
govern API/business authorization. Neither substitutes for the
other, a business role grants no Django permissions automatically,
and Django permissions grant no business role. Because Django
permissions can confer powerful administrative capabilities, only
an OWNER may assign groups or direct user_permissions.
"""
from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as DjangoUserAdmin
from django.core.exceptions import PermissionDenied

from .models import Role, User

SENSITIVE_FIELDS = (
    "role",
    "is_active",
    "is_superuser",
    "is_staff",
    "is_wholesale_approved",
)
_OWNER_ONLY_FIELDS = ("is_superuser", "is_staff")
_PRIVILEGED_TARGET_ROLES = (Role.OWNER, Role.ADMINISTRATOR)


def _fresh_actor_role(request) -> str | None:
    actor_id = getattr(request.user, "pk", None)
    if actor_id is None:
        return None
    return User.objects.filter(pk=actor_id).values_list("role", flat=True).first()


def enforce_sensitive_change_rules(request, obj: User, *, change: bool) -> None:
    """Raise PermissionDenied if the pending save violates the rules."""
    actor_role = _fresh_actor_role(request)
    actor_id = getattr(request.user, "pk", None)

    if change:
        old = User.objects.filter(pk=obj.pk).values(*SENSITIVE_FIELDS).first()
        if old is None:
            return
        changed = {
            field for field in SENSITIVE_FIELDS if getattr(obj, field) != old[field]
        }
        if not changed:
            return
        old_role = old["role"]
    else:
        changed = {
            field
            for field in ("role", "is_superuser", "is_staff", "is_wholesale_approved")
            if getattr(obj, field) not in (Role.CUSTOMER, False)
        }
        if getattr(obj, "is_active") is False:
            changed.add("is_active")
        if not changed:
            return
        old_role = None

    if actor_id is not None and obj.pk is not None and actor_id == obj.pk:
        raise PermissionDenied("You cannot modify your own role or privilege fields.")
    if actor_role not in (Role.OWNER, Role.ADMINISTRATOR):
        raise PermissionDenied(
            "Only an owner or administrator may change role or privilege fields."
        )
    if "role" in changed and getattr(obj, "role") == Role.OWNER and actor_role != Role.OWNER:
        raise PermissionDenied("Only an owner may grant the OWNER role.")
    if changed & set(_OWNER_ONLY_FIELDS) and actor_role != Role.OWNER:
        raise PermissionDenied("Only an owner may change is_staff or is_superuser.")
    if "is_active" in changed and actor_role == Role.ADMINISTRATOR and change:
        if old_role in _PRIVILEGED_TARGET_ROLES:
            raise PermissionDenied(
                "An administrator cannot activate or deactivate an owner "
                "or another administrator."
            )
    # Wholesale invariant (Final Micro-Fix): the pair
    # (role=WHOLESALE_CUSTOMER, is_wholesale_approved=True) may ONLY
    # be established by apps.accounts.services.approve_wholesale().
    # The admin must never establish it — not by setting the role,
    # not by setting the flag, and not by setting both in one request.
    if "role" in changed and getattr(obj, "role") == Role.WHOLESALE_CUSTOMER:
        raise PermissionDenied(
            "WHOLESALE_CUSTOMER can only be established through "
            "approve_wholesale()."
        )
    if "is_wholesale_approved" in changed and obj.is_wholesale_approved:
        raise PermissionDenied(
            "is_wholesale_approved can only be set through "
            "approve_wholesale()."
        )
    if changed & {"role", "is_wholesale_approved"}:
        # Reject any final state that pairs the flag with a
        # non-wholesale role, or the wholesale role without the flag.
        if obj.is_wholesale_approved != (obj.role == Role.WHOLESALE_CUSTOMER):
            raise PermissionDenied(
                "Inconsistent wholesale state: the wholesale role and "
                "its approval flag must be established together, only "
                "through approve_wholesale()."
            )


def _enforce_delete_rules(request, targets: list[User]) -> None:
    actor_role = _fresh_actor_role(request)
    actor_id = getattr(request.user, "pk", None)
    if actor_role not in (Role.OWNER, Role.ADMINISTRATOR):
        raise PermissionDenied("Only an owner or administrator may delete users.")
    for target in targets:
        if actor_id is not None and target.pk == actor_id:
            raise PermissionDenied("You cannot delete your own account.")
        if actor_role == Role.ADMINISTRATOR and target.role in _PRIVILEGED_TARGET_ROLES:
            raise PermissionDenied(
                "An administrator cannot delete an owner or another "
                "administrator; that requires the owner."
            )


def _enforce_permission_assignment(request, form, obj: User) -> None:
    """Groups / user_permissions may be assigned by an OWNER only."""
    cleaned = getattr(form, "cleaned_data", {}) or {}
    if "groups" not in cleaned and "user_permissions" not in cleaned:
        return
    def _ids(values):
        return {getattr(v, "pk", v) for v in (values or [])}

    changed = False
    if obj.pk:
        if "groups" in cleaned and _ids(cleaned["groups"]) != _ids(obj.groups.all()):
            changed = True
        if "user_permissions" in cleaned and _ids(cleaned["user_permissions"]) != _ids(
            obj.user_permissions.all()
        ):
            changed = True
    else:
        changed = bool(_ids(cleaned.get("groups"))) or bool(
            _ids(cleaned.get("user_permissions"))
        )
    if changed and _fresh_actor_role(request) != Role.OWNER:
        raise PermissionDenied(
            "Only an owner may assign groups or direct user permissions."
        )


@admin.register(User)
class UserAdmin(DjangoUserAdmin):
    ordering = ["email"]
    list_display = ["email", "role", "is_wholesale_approved", "is_active", "is_staff"]
    list_filter = ["role", "is_wholesale_approved", "is_active"]
    search_fields = ["email", "first_name", "last_name"]
    fieldsets = (
        (None, {"fields": ("email", "password")}),
        ("Personal info", {"fields": ("first_name", "last_name")}),
        ("HARRAZ STORE role", {"fields": ("role", "is_wholesale_approved")}),
        (
            "Permissions",
            {"fields": ("is_active", "is_staff", "is_superuser", "groups", "user_permissions")},
        ),
        ("Important dates", {"fields": ("last_login", "date_joined")}),
    )
    add_fieldsets = (
        (
            None,
            {
                "classes": ("wide",),
                "fields": ("email", "password1", "password2", "role"),
            },
        ),
    )

    def get_readonly_fields(self, request, obj=None):
        readonly = list(super().get_readonly_fields(request, obj))
        # Usability layer only — the save/delete methods are the enforcement.
        actor_role = _fresh_actor_role(request)
        if actor_role == Role.OWNER:
            protected = ()
        elif actor_role == Role.ADMINISTRATOR:
            protected = _OWNER_ONLY_FIELDS + ("groups", "user_permissions")
        else:
            protected = SENSITIVE_FIELDS + ("groups", "user_permissions")
        for field in protected:
            if field not in readonly:
                readonly.append(field)
        return readonly

    def save_model(self, request, obj, form, change):
        enforce_sensitive_change_rules(request, obj, change=change)
        super().save_model(request, obj, form, change)

    def save_related(self, request, form, formsets, change):
        _enforce_permission_assignment(request, form, form.instance)
        super().save_related(request, form, formsets, change)

    def has_delete_permission(self, request, obj=None):
        if _fresh_actor_role(request) not in (Role.OWNER, Role.ADMINISTRATOR):
            return False
        return super().has_delete_permission(request, obj)

    def delete_model(self, request, obj):
        _enforce_delete_rules(request, [obj])
        super().delete_model(request, obj)

    def delete_queryset(self, request, queryset):
        targets = list(queryset)
        _enforce_delete_rules(request, targets)
        super().delete_queryset(request, queryset)
