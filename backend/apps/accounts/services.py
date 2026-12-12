"""Server-side role and wholesale-approval operations.

UPDATE 2026-12-12 (Ahmed, binding): wholesale registration is OPEN —
register_wholesale_customer() below creates a wholesale account
(role + approval flag together) with no admin approval, so wholesale
prices are visible only to registered wholesale accounts and never
public. approve_wholesale() remains for upgrading existing retail
accounts. Open registration means anyone who registers can see
wholesale prices; that is the owner's chosen trade-off.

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

from .models import Role, User

_PRIVILEGED = (Role.OWNER, Role.ADMINISTRATOR)


def _locked_fresh_actor_and_target(actor: User, target: User) -> tuple[User, User]:
    fresh_actor = User.objects.select_for_update().get(pk=actor.pk)
    locked_target = User.objects.select_for_update().get(pk=target.pk)
    if not fresh_actor.is_active:
        raise PermissionDenied("Inactive accounts cannot perform this action.")
    return fresh_actor, locked_target


@transaction.atomic
def assign_role(*, actor: User, target: User, new_role: str) -> User:
    if new_role not in Role.values:
        raise ValueError(f"Unknown role: {new_role}")
    actor, target = _locked_fresh_actor_and_target(actor, target)
    if actor.pk == target.pk:
        raise PermissionDenied("Users cannot change their own role.")
    if actor.role not in _PRIVILEGED:
        raise PermissionDenied("Only an owner or administrator may change roles.")
    if new_role == Role.OWNER and actor.role != Role.OWNER:
        raise PermissionDenied("Only an owner may grant the OWNER role.")
    if new_role == Role.WHOLESALE_CUSTOMER:
        raise PermissionDenied(
            "WHOLESALE_CUSTOMER is granted only through approve_wholesale(), "
            "so the role and its approval flag can never diverge."
        )
    target.role = new_role
    if new_role != Role.WHOLESALE_CUSTOMER:
        target.is_wholesale_approved = False
    target.save(update_fields=["role", "is_wholesale_approved", "updated_at"])
    return target


@transaction.atomic
def approve_wholesale(*, actor: User, target: User) -> User:
    actor, target = _locked_fresh_actor_and_target(actor, target)
    if actor.pk == target.pk:
        raise PermissionDenied("Users cannot approve their own wholesale status.")
    if actor.role not in _PRIVILEGED:
        raise PermissionDenied(
            "Only an owner or administrator may approve wholesale accounts."
        )
    target.role = Role.WHOLESALE_CUSTOMER
    target.is_wholesale_approved = True
    target.save(update_fields=["role", "is_wholesale_approved", "updated_at"])
    return target


@transaction.atomic
def register_wholesale_customer(*, email, password, first_name,
                                last_name="", phone="",
                                business_name="") -> User:
    """Open wholesale registration (2026-12-12): creates the account
    AND establishes wholesale status in one transaction.

    This and approve_wholesale() are the only two paths that set the
    (WHOLESALE_CUSTOMER, is_wholesale_approved=True) pair. The plain
    create_user() path still refuses both, so retail registration can
    never mint a wholesale account by mass assignment. Email
    uniqueness/password rules are enforced by the serializer +
    manager full_clean before this is called; the DB unique
    constraints are the final guard.
    """
    user = User.objects.create_user(
        email=email, password=password, first_name=first_name,
        last_name=last_name, phone=phone, business_name=business_name,
    )
    User.objects.filter(pk=user.pk).update(
        role=Role.WHOLESALE_CUSTOMER, is_wholesale_approved=True)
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
