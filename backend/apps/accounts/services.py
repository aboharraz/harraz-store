"""Server-side role and wholesale-approval operations.

UPDATE 2026-12-12 08:20 EET (Ahmed, binding, supersedes the brief
open-wholesale rule): wholesale registration/application lands in
wholesale_status=PENDING with is_wholesale_approved=False — NO
wholesale prices are visible or applied until an OWNER/ADMINISTRATOR
approves in Requests. Existing retail/OWNER accounts apply via
apply_for_wholesale() without changing role; the pricing gate checks
approved status + flag regardless of role. An OWNER may approve
their own application (no privilege gain: owner already administers
the store); nobody else may approve themselves.

These are the ONLY supported paths for changing a user's role or
wholesale status. Hardening (Security Correction Pass):

- The actor is RE-FETCHED from the database inside the transaction
  (with row locks where the database supports them), so a stale
  in-memory instance — e.g. an administrator who was demoted after
  login — cannot authorize anything with its old role.
- Operations run in transaction.atomic(); actor and target rows are
  locked with select_for_update() (a no-op on SQLite, real locking
  on PostgreSQL).
- Rules: nobody changes their own role or approves themselves;
  only OWNER/ADMINISTRATOR actors may act; only an OWNER may grant
  the OWNER role; an inactive actor may not act.
- Wholesale consistency: assign_role() REFUSES the WHOLESALE_CUSTOMER
  role entirely. That role exists only together with
  is_wholesale_approved=True, and the single path that sets both is
  approve_wholesale(). Leaving the wholesale role through
  assign_role() always clears the approval flag.
"""
from django.core.exceptions import PermissionDenied
from django.db import transaction

from .models import Role, User, WholesaleStatus

_PRIVILEGED = (Role.OWNER, Role.ADMINISTRATOR)


def _locked_fresh_actor_and_target(actor: User, target: User) -> tuple[User, User]:
    fresh_actor = User.objects.select_for_update().get(pk=actor.pk)
    locked_target = User.objects.select_for_update().get(pk=target.pk)
    if not fresh_actor.is_active:
        raise PermissionDenied("Inactive accounts cannot perform this action.")
    return fresh_actor, locked_target


@transaction.atomic
def assign_role(*, actor: User, target: User, new_role: str) -> User:
    # NOTE: leaving via assign_role also clears wholesale approval
    # and status (below), returning the account to retail pricing.
    if new_role not in Role.values:
        raise ValueError(f"Unknown role: {new_role}")
    actor, target = _locked_fresh_actor_and_target(actor, target)
    if actor.pk == target.pk:
        raise PermissionDenied("Users cannot change their own role.")
    if actor.role not in _PRIVILEGED:
        raise PermissionDenied("Only an owner or administrator may change roles.")
    if new_role == Role.OWNER and actor.role != Role.OWNER:
        raise PermissionDenied("Only an owner may grant the OWNER role.")
    # Audit 2026-12-16: an ADMINISTRATOR must not demote an OWNER or a
    # fellow ADMINISTRATOR (sole-owner lockout), nor mint new
    # ADMINISTRATORs — privileged targets/grants are OWNER-only,
    # mirroring set_account_active's protection.
    if actor.role == Role.ADMINISTRATOR and (
            target.role in _PRIVILEGED or new_role == Role.ADMINISTRATOR):
        raise PermissionDenied(
            "An administrator cannot change the role of an owner or "
            "administrator, nor grant the administrator role.")
    if new_role == Role.WHOLESALE_CUSTOMER:
        raise PermissionDenied(
            "WHOLESALE_CUSTOMER is granted only through approve_wholesale(), "
            "so the role and its approval flag can never diverge."
        )
    target.role = new_role
    if new_role != Role.WHOLESALE_CUSTOMER:
        target.is_wholesale_approved = False
        target.wholesale_status = WholesaleStatus.NONE
    target.save(update_fields=[
        "role", "is_wholesale_approved", "wholesale_status", "updated_at"])
    return target


@transaction.atomic
def approve_wholesale(*, actor: User, target: User) -> User:
    actor, target = _locked_fresh_actor_and_target(actor, target)
    if actor.role not in _PRIVILEGED:
        raise PermissionDenied(
            "Only an owner or administrator may approve wholesale accounts."
        )
    if actor.pk == target.pk and actor.role != Role.OWNER:
        # The OWNER may approve their own application (Ahmed applied
        # from his owner account); anyone else approving themselves
        # would be self-service privilege escalation.
        raise PermissionDenied("Users cannot approve their own wholesale status.")
    # Privileged roles are kept (an approved OWNER stays OWNER);
    # retail/wholesale applicants become WHOLESALE_CUSTOMER.
    if target.role not in (Role.OWNER, Role.ADMINISTRATOR, Role.STAFF):
        target.role = Role.WHOLESALE_CUSTOMER
    target.is_wholesale_approved = True
    target.wholesale_status = WholesaleStatus.APPROVED
    target.save(update_fields=[
        "role", "is_wholesale_approved", "wholesale_status", "updated_at"])
    return target


@transaction.atomic
def reject_wholesale(*, actor: User, target: User) -> User:
    """Reject a PENDING wholesale application (owner/admin only).

    Status becomes REJECTED, approval flag cleared, role kept; the
    account is priced as retail and may reapply later.
    """
    actor, target = _locked_fresh_actor_and_target(actor, target)
    if actor.role not in _PRIVILEGED:
        raise PermissionDenied(
            "Only an owner or administrator may reject wholesale accounts."
        )
    if actor.pk == target.pk and actor.role != Role.OWNER:
        raise PermissionDenied("Users cannot reject their own wholesale status.")
    if target.wholesale_status != WholesaleStatus.PENDING:
        raise ValueError("wholesale_not_pending")
    target.is_wholesale_approved = False
    target.wholesale_status = WholesaleStatus.REJECTED
    target.save(update_fields=[
        "is_wholesale_approved", "wholesale_status", "updated_at"])
    return target


@transaction.atomic
def apply_for_wholesale(*, user: User, business_name: str, phone: str) -> User:
    """Authenticated existing account applies for wholesale.

    Keeps the account's role (retail or OWNER); status becomes
    PENDING and pricing stays retail until approval. Rejected
    accounts may reapply through this same path. Raises ValueError
    with a stable code when already pending/approved.
    """
    target = User.objects.select_for_update().get(pk=user.pk)
    if target.wholesale_status == WholesaleStatus.APPROVED or (
            target.is_wholesale_approved):
        raise ValueError("wholesale_already_approved")
    if target.wholesale_status == WholesaleStatus.PENDING:
        raise ValueError("wholesale_pending")
    target.business_name = business_name.strip()
    target.phone = phone
    target.is_wholesale_approved = False
    target.wholesale_status = WholesaleStatus.PENDING
    target.save(update_fields=[
        "business_name", "phone", "is_wholesale_approved",
        "wholesale_status", "updated_at"])
    return target


@transaction.atomic
def register_wholesale_customer(*, email, password, first_name,
                                last_name="", phone="",
                                business_name="") -> User:
    """Wholesale registration (2026-12-12 08:20): creates the account
    in PENDING wholesale status in one transaction.

    Role is WHOLESALE_CUSTOMER but is_wholesale_approved stays False
    and wholesale_status=PENDING, so no wholesale price is visible
    or applied until approve_wholesale() runs. The plain
    create_user() path still refuses privileged fields, so retail
    registration can never mint a wholesale account by mass
    assignment. Email uniqueness/password rules are enforced by the
    serializer + manager full_clean before this is called; the DB
    unique constraints are the final guard.
    """
    user = User.objects.create_user(
        email=email, password=password, first_name=first_name,
        last_name=last_name, phone=phone, business_name=business_name,
    )
    User.objects.filter(pk=user.pk).update(
        role=Role.WHOLESALE_CUSTOMER, is_wholesale_approved=False,
        wholesale_status=WholesaleStatus.PENDING)
    user.refresh_from_db()
    return user


@transaction.atomic
def set_account_active(*, actor: User, target: User, active: bool) -> User:
    """Activate/deactivate an account under the admin matrix rules.

    Nobody changes their own status. An ADMINISTRATOR may change the
    status of non-privileged targets only (never an OWNER or another
    ADMINISTRATOR). An OWNER may change any other account's status.
    """
    actor, target = _locked_fresh_actor_and_target(actor, target)
    if actor.pk == target.pk:
        raise PermissionDenied("Users cannot change their own account status.")
    if actor.role not in _PRIVILEGED:
        raise PermissionDenied(
            "Only an owner or administrator may change account status."
        )
    if actor.role == Role.ADMINISTRATOR and target.role in _PRIVILEGED:
        raise PermissionDenied(
            "An administrator cannot activate or deactivate an owner "
            "or another administrator."
        )
    target.is_active = active
    target.save(update_fields=["is_active", "updated_at"])
    return target
