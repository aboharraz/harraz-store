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
from django.contrib import admin, messages
from django.contrib.auth.admin import UserAdmin as DjangoUserAdmin
from django.core.exceptions import PermissionDenied

from .models import Role, User, WholesaleRequest, WholesaleStatus

SENSITIVE_FIELDS = (
    "role",
    "is_active",
    "is_superuser",
    "is_staff",
    "is_wholesale_approved",
    "wholesale_status",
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
            for field in ("role", "is_superuser", "is_staff",
                          "is_wholesale_approved", "wholesale_status")
            if getattr(obj, field) not in (
                Role.CUSTOMER, False, WholesaleStatus.NONE)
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
    # Wholesale invariant: APPROVED wholesale (status=approved +
    # is_wholesale_approved=True) may ONLY be established by
    # apps.accounts.services.approve_wholesale() — via the Requests
    # queue/API — never by editing fields here. Pending applicants
    # legitimately hold role=WHOLESALE_CUSTOMER (or their kept
    # retail/owner role) with the flag False.
    if "role" in changed and getattr(obj, "role") == Role.WHOLESALE_CUSTOMER:
        raise PermissionDenied(
            "WHOLESALE_CUSTOMER can only be established through "
            "wholesale registration / approve_wholesale()."
        )
    if "is_wholesale_approved" in changed and obj.is_wholesale_approved:
        raise PermissionDenied(
            "is_wholesale_approved can only be set through "
            "approve_wholesale()."
        )
    if ("wholesale_status" in changed
            and obj.wholesale_status == WholesaleStatus.APPROVED):
        raise PermissionDenied(
            "wholesale_status=approved can only be set through "
            "approve_wholesale()."
        )
    if "role" in changed and obj.is_wholesale_approved:
        # Role change must not silently retain wholesale approval
        # (same rule as services.assign_role): clear flag + status
        # in the same save for a consistent exit, or use Requests.
        raise PermissionDenied(
            "Changing the role of an approved wholesale account "
            "requires clearing wholesale approval in the same save."
        )
    if changed & {"role", "is_wholesale_approved", "wholesale_status"}:
        if obj.is_wholesale_approved != (
                obj.wholesale_status == WholesaleStatus.APPROVED):
            # Consistent exit (flag cleared while status left
            # approved): normalise status to none in the same save.
            if (not obj.is_wholesale_approved
                    and obj.wholesale_status == WholesaleStatus.APPROVED
                    and "wholesale_status" not in changed):
                obj.wholesale_status = WholesaleStatus.NONE
            else:
                raise PermissionDenied(
                    "Inconsistent wholesale state: approved status "
                    "and its flag are established together, only "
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
    list_display = ["email", "role", "wholesale_status",
                    "is_wholesale_approved", "is_active", "is_staff"]
    list_filter = ["role", "wholesale_status", "is_wholesale_approved",
                   "is_active"]
    search_fields = ["email", "first_name", "last_name", "business_name",
                     "phone"]
    fieldsets = (
        (None, {"fields": ("email", "password")}),
        ("Personal info", {"fields": ("first_name", "last_name", "phone",
                                      "business_name")}),
        ("HARRAZ STORE role", {"fields": ("role", "wholesale_status",
                                          "is_wholesale_approved")}),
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


@admin.register(WholesaleRequest)
class WholesaleRequestAdmin(admin.ModelAdmin):
    """«Wholesale requests» queue: pending applications only.

    Approve/reject actions delegate to the hardened services
    (fresh-role re-check; OWNER may approve their own application)
    and are audit-logged. Visible to staff users whose business
    role is OWNER/ADMINISTRATOR only.
    """

    list_display = ["business_name", "owner_name", "email", "phone",
                    "wholesale_status", "date_joined"]
    list_filter = ["wholesale_status"]
    search_fields = ["business_name", "email", "phone", "first_name",
                     "last_name"]
    ordering = ["date_joined"]
    actions = ["approve_requests", "reject_requests"]
    readonly_fields = ["email", "first_name", "last_name", "phone",
                       "business_name", "role", "wholesale_status",
                       "is_wholesale_approved", "email_verified",
                       "date_joined"]

    def owner_name(self, obj):
        return obj.get_full_name().strip() or obj.first_name

    owner_name.short_description = "Owner name"

    def get_queryset(self, request):
        return super().get_queryset(request).filter(
            wholesale_status=WholesaleStatus.PENDING)

    def _is_privileged(self, request):
        return _fresh_actor_role(request) in (
            Role.OWNER, Role.ADMINISTRATOR)

    def has_module_permission(self, request):
        return self._is_privileged(request)

    def has_view_permission(self, request, obj=None):
        return self._is_privileged(request)

    def has_change_permission(self, request, obj=None):
        return self._is_privileged(request)

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def _run_action(self, request, queryset, *, approve):
        from apps.audit.services import record_audit

        from .services import approve_wholesale, reject_wholesale

        fn = approve_wholesale if approve else reject_wholesale
        done = 0
        for target in queryset:
            try:
                result = fn(actor=request.user, target=target)
            except (PermissionDenied, ValueError) as exc:
                self.message_user(
                    request, f"{target.email}: {exc}",
                    level=messages.ERROR)
                continue
            record_audit(
                actor=request.user,
                action="WHOLESALE_APPROVED" if approve
                else "WHOLESALE_REJECTED",
                target_type="User", target_id=target.pk,
                metadata={"business_name": result.business_name,
                          "via": "django_admin"})
            done += 1
        if done:
            self.message_user(
                request,
                f"{done} wholesale request(s) "
                f"{'approved' if approve else 'rejected'}.")

    @admin.action(description="Approve selected wholesale requests")
    def approve_requests(self, request, queryset):
        self._run_action(request, queryset, approve=True)

    @admin.action(description="Reject selected wholesale requests")
    def reject_requests(self, request, queryset):
        self._run_action(request, queryset, approve=False)
