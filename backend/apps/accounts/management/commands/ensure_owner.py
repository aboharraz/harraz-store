"""Create/update the OWNER (admin) account from environment variables.

The owner sets these ONLY in the hosting dashboard (Render), never in
code, the repository, or chat:

    DJANGO_SUPERUSER_EMAIL     login identity (email is USERNAME_FIELD)
    DJANGO_SUPERUSER_PASSWORD  strong unique password chosen by owner
    DJANGO_SUPERUSER_USERNAME  optional alias for the email value

Idempotent: safe to run on every deploy. If the account exists its
role/flags are enforced; its password is left alone unless
DJANGO_SUPERUSER_RESET_PASSWORD=1 is set for that deploy (then it is
reset to the env value). Remove that flag again after the deploy.
If no variables are set the command skips (exit 0) so a first deploy
can boot before the owner fills them in; a partial set is an error.
The password is validated with AUTH_PASSWORD_VALIDATORS and is never
printed or logged.
"""
import os

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError

from apps.accounts.models import Role


class Command(BaseCommand):
    help = "Create/update the OWNER account from DJANGO_SUPERUSER_* env vars."

    def handle(self, *args, **options):
        email = (
            os.environ.get("DJANGO_SUPERUSER_EMAIL")
            or os.environ.get("DJANGO_SUPERUSER_USERNAME")
            or ""
        ).strip()
        password = os.environ.get("DJANGO_SUPERUSER_PASSWORD") or ""

        if not email and not password:
            self.stdout.write(
                self.style.WARNING(
                    "ensure_owner: DJANGO_SUPERUSER_EMAIL/PASSWORD not set; "
                    "skipping owner creation."
                )
            )
            return
        if not email or not password:
            raise CommandError(
                "Set BOTH DJANGO_SUPERUSER_EMAIL and "
                "DJANGO_SUPERUSER_PASSWORD (or neither)."
            )
        if "@" not in email:
            raise CommandError(
                "DJANGO_SUPERUSER_EMAIL must be an email address "
                "(email is the login identity)."
            )

        User = get_user_model()
        email = email.lower()
        user = User.objects.filter(email__iexact=email).first()
        try:
            validate_password(password, user=user)
        except ValidationError as exc:
            raise CommandError(
                "DJANGO_SUPERUSER_PASSWORD rejected: "
                + "; ".join(exc.messages)
            ) from exc

        if user is None:
            user = User.objects.create_superuser(email=email, password=password)
            action = "created"
        else:
            user.role = Role.OWNER
            user.is_staff = True
            user.is_superuser = True
            user.is_active = True
            fields = ["role", "is_staff", "is_superuser", "is_active"]
            # The password is NOT reset on every deploy (that undid
            # in-app password changes and kept a static env secret
            # valid forever). Opt in with DJANGO_SUPERUSER_RESET_PASSWORD=1.
            if os.environ.get("DJANGO_SUPERUSER_RESET_PASSWORD", "").lower() in (
                    "1", "true", "yes"):
                user.set_password(password)
                fields.append("password")
            user.save(update_fields=fields)
            action = "updated"
        self.stdout.write(
            self.style.SUCCESS(f"ensure_owner: OWNER account {action} for {email}.")
        )
