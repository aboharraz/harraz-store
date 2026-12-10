"""Custom user manager — hardened creation paths (Security Correction Pass).

Threat model: create_user() may be reachable from registration or
import code that carries untrusted input, so it must NEVER be usable
to mint a privileged account:

- create_user() enforces role=CUSTOMER. Passing any other role
  (OWNER, ADMINISTRATOR, STAFF, WHOLESALE_CUSTOMER) is rejected.
- create_user() rejects is_staff=True and is_superuser=True.
- create_superuser() ENFORCES role=OWNER, is_staff=True,
  is_superuser=True, is_active=True. Contradictory arguments
  (a different role, is_staff=False, is_superuser=False) are
  rejected instead of silently overridden or silently accepted.

Privileged accounts are created only by: createsuperuser (owner),
an authorized admin action, or the role service
(apps.accounts.services) — never by the plain creation path.
Test fixtures that need privileged users seed them with a direct
queryset update, which is a database-level operation, not an
application creation path.
"""
from django.contrib.auth.base_user import BaseUserManager


def normalize_email_address(email: str) -> str:
    if not email:
        raise ValueError("An email address is required.")
    return email.strip().lower()


_PRIVILEGED_ROLES = {"OWNER", "ADMINISTRATOR", "STAFF", "WHOLESALE_CUSTOMER"}


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email: str, password: str | None = None, **extra_fields):
        role = extra_fields.get("role", "CUSTOMER")
        if role != "CUSTOMER":
            raise ValueError(
                "create_user() cannot create accounts with role "
                f"{role!r}; normal creation is CUSTOMER only. "
                "Privileged roles are granted through the role service."
            )
        if extra_fields.get("is_staff"):
            raise ValueError("create_user() cannot create staff accounts.")
        if extra_fields.get("is_superuser"):
            raise ValueError("create_user() cannot create superuser accounts.")
        if extra_fields.get("is_wholesale_approved"):
            raise ValueError(
                "create_user() cannot create pre-approved wholesale accounts."
            )
        extra_fields["role"] = "CUSTOMER"
        extra_fields.setdefault("is_staff", False)
        extra_fields.setdefault("is_superuser", False)
        email = normalize_email_address(email)
        user = self.model(email=email, **extra_fields)
        user.set_password(password)  # Django PBKDF2 hashing; never stored raw.
        user.full_clean(exclude=["password"])
        user.save(using=self._db)
        return user

    def create_superuser(self, email: str, password: str | None = None, **extra_fields):
        if "role" in extra_fields and extra_fields["role"] != "OWNER":
            raise ValueError("create_superuser() enforces role=OWNER.")
        if "is_staff" in extra_fields and extra_fields["is_staff"] is not True:
            raise ValueError("Superuser must have is_staff=True.")
        if "is_superuser" in extra_fields and extra_fields["is_superuser"] is not True:
            raise ValueError("Superuser must have is_superuser=True.")
        if "is_active" in extra_fields and extra_fields["is_active"] is not True:
            raise ValueError("Superuser must have is_active=True.")
        if extra_fields.get("is_wholesale_approved"):
            raise ValueError("Superuser creation does not carry wholesale approval.")
        extra_fields["role"] = "OWNER"
        extra_fields["is_staff"] = True
        extra_fields["is_superuser"] = True
        extra_fields["is_active"] = True
        email = normalize_email_address(email)
        user = self.model(email=email, **extra_fields)
        user.set_password(password)
        user.full_clean(exclude=["password"])
        user.save(using=self._db)
        return user
