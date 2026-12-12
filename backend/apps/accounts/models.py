from django.contrib.auth.models import AbstractUser
from django.db import models
from django.utils.translation import gettext_lazy as _

from .managers import UserManager, normalize_email_address


class Role(models.TextChoices):
    OWNER = "OWNER", _("Owner")
    ADMINISTRATOR = "ADMINISTRATOR", _("Administrator")
    STAFF = "STAFF", _("Staff")
    WHOLESALE_CUSTOMER = "WHOLESALE_CUSTOMER", _("Wholesale customer")
    CUSTOMER = "CUSTOMER", _("Customer")


class User(AbstractUser):
    """HARRAZ STORE user.

    Email is the unique authentication identifier (USERNAME_FIELD).
    ``username`` is removed: there is exactly one identity field, so
    accounts cannot diverge between a username and an email identity.
    Roles are server-assigned only; see apps.accounts.services.
    """

    username = None
    email = models.EmailField(_("email address"), unique=True)
    role = models.CharField(
        max_length=32, choices=Role.choices, default=Role.CUSTOMER
    )
    email_verified = models.BooleanField(
        default=False,
        help_text="Set only through the email verification flow.",
    )
    is_wholesale_approved = models.BooleanField(
        default=False,
        help_text="Set only through an authorized wholesale approval action.",
    )
    # Wholesale registration contact details (2026-12-12). Blank for
    # retail accounts; phone is required by the wholesale register API.
    phone = models.CharField(max_length=20, blank=True, default="")
    business_name = models.CharField(max_length=200, blank=True, default="")
    updated_at = models.DateTimeField(auto_now=True)

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS: list[str] = []

    objects = UserManager()

    class Meta:
        ordering = ["email"]
        constraints = [
            models.UniqueConstraint(
                models.functions.Lower("email"), name="uniq_user_email_ci"
            )
        ]

    def clean(self) -> None:
        super().clean()
        self.email = normalize_email_address(self.email)

    def save(self, *args, **kwargs):
        self.email = normalize_email_address(self.email)
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return self.email

    # -- Role helpers (checks only; they grant nothing) --------------------
    @property
    def is_owner(self) -> bool:
        return self.role == Role.OWNER

    @property
    def is_administrator(self) -> bool:
        return self.role == Role.ADMINISTRATOR

    @property
    def is_wholesale(self) -> bool:
        """Wholesale account = wholesale role AND approved flag.

        Since 2026-12-12 open wholesale registration sets both at
        signup (no admin approval); the pair remains the single
        account-type signal every price gate checks.
        """
        return (
            self.role == Role.WHOLESALE_CUSTOMER
            and self.is_wholesale_approved
        )

    @property
    def is_staff_role(self) -> bool:
        return self.role == Role.STAFF

    def has_role(self, *roles: str) -> bool:
        return self.role in roles
