from django.contrib.auth.models import AbstractUser
from django.db import models
from django.utils.translation import gettext_lazy as _

from .managers import UserManager, normalize_email_address


class WholesaleStatus(models.TextChoices):
    """Wholesale application state (Ahmed, 2026-12-12 08:20 EET).

    Registration/application lands in PENDING; only an owner/admin
    approval moves it to APPROVED, and only APPROVED (together with
    is_wholesale_approved) unlocks wholesale prices — regardless of
    the account's role, so an OWNER/retail account that applies is
    treated as retail until approved.
    """

    NONE = "none", _("None")
    PENDING = "pending", _("Pending")
    APPROVED = "approved", _("Approved")
    REJECTED = "rejected", _("Rejected")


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
    # Indexed: the WhatsApp password-reset flow looks an account up by
    # phone on every request (apps.accounts.password_reset).
    phone = models.CharField(max_length=20, blank=True, default="",
                             db_index=True)
    business_name = models.CharField(max_length=200, blank=True, default="")
    wholesale_status = models.CharField(
        max_length=16, choices=WholesaleStatus.choices,
        default=WholesaleStatus.NONE, db_index=True,
        help_text="Wholesale application state; set only through "
                  "apps.accounts.services.",
    )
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
        # Role is the single source of truth; Django flags derive from
        # it on every save (least privilege): staff roles get admin-site
        # access, only OWNER is superuser. Demotion revokes both.
        self.is_staff = self.role in (Role.STAFF, Role.ADMINISTRATOR,
                                      Role.OWNER)
        self.is_superuser = self.role == Role.OWNER
        update_fields = kwargs.get("update_fields")
        if update_fields is not None:
            kwargs["update_fields"] = list(
                dict.fromkeys([*update_fields, "is_staff", "is_superuser"]))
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
        """Approved wholesale = approved status AND approved flag.

        Role-independent since 2026-12-12 08:20 EET: wholesale
        registration/application is PENDING until an owner/admin
        approves, and an existing retail/OWNER account may apply
        without changing role. Pending/rejected/none accounts are
        priced as retail everywhere; this property (plus
        catalog.pricing.is_wholesale_user) is the single gate.
        """
        return (
            self.wholesale_status == WholesaleStatus.APPROVED
            and self.is_wholesale_approved
        )

    @property
    def is_staff_role(self) -> bool:
        return self.role == Role.STAFF

    def has_role(self, *roles: str) -> bool:
        return self.role in roles


class EmailVerificationCode(models.Model):
    """One emailed 6-digit verification code (OTP).

    Only the Django password hash of the code is stored — the plain
    code exists solely in the outgoing email. Codes expire after
    10 minutes, allow at most ``max_attempts`` wrong tries, and are
    consumed on success or when a newer code is issued.
    """

    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="email_codes")
    code_hash = models.CharField(max_length=256)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    max_attempts = models.PositiveSmallIntegerField(default=5)
    created_at = models.DateTimeField(auto_now_add=True)
    consumed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["user", "consumed_at"],
                                name="accounts_em_user_id_otp_idx")]

    def __str__(self) -> str:
        return f"Email code for {self.user.email} ({self.created_at:%Y-%m-%d %H:%M})"


class WholesaleRequest(User):
    """Proxy for the Django-admin «Wholesale requests» queue.

    Same table as User; the admin registration filters to pending
    applications and exposes approve/reject actions that delegate
    to apps.accounts.services.
    """

    class Meta:
        proxy = True
        verbose_name = "Wholesale request"
        verbose_name_plural = "Wholesale requests"


class PasswordResetCode(models.Model):
    """One short-lived password-reset code, delivered over WhatsApp.

    Only a Django password hash of the 6-digit code is stored: the plain
    code exists only inside the WhatsApp template message. A row also
    carries the hash of the reset TOKEN handed out after the code is
    verified, so the token is bound to this account, expires on its own
    clock and can be spent exactly once.

    Lifecycle: created (code live for ``expires_at``) -> verified
    (``verified_at`` + ``reset_token_hash`` set, code dead) -> consumed
    (``consumed_at`` set, password changed). Issuing a new code consumes
    every earlier unconsumed row of the same account.
    """

    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="password_reset_codes")
    code_hash = models.CharField(max_length=256)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    max_attempts = models.PositiveSmallIntegerField(default=5)
    verified_at = models.DateTimeField(null=True, blank=True)
    reset_token_hash = models.CharField(max_length=64, blank=True, default="")
    token_expires_at = models.DateTimeField(null=True, blank=True)
    consumed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "consumed_at"],
                         name="accounts_pwreset_user_idx"),
            models.Index(fields=["reset_token_hash"],
                         name="accounts_pwreset_token_idx"),
        ]

    def __str__(self) -> str:
        return f"Password reset code for {self.user_id} ({self.created_at:%Y-%m-%d %H:%M})"


class LoginLockout(models.Model):
    """DB-backed password-guessing counter (security audit 2026-12-16).

    The previous cache-only lockout did not trigger in production:
    live probes made 8 wrong-password attempts through both the
    Vercel rewrite and the Render origin without a lock, because the
    per-process cache and/or the trusted-hop IP key are not stable
    across the proxy chain. Counters therefore live in PostgreSQL,
    keyed by (email digest, client IP); the row with client_ip=""
    is the account-wide counter that also catches IP rotation.
    Only a SHA-256 prefix of the email is stored, never the address.
    """

    email_digest = models.CharField(max_length=64, db_index=True)
    client_ip = models.CharField(max_length=64, blank=True, default="")
    failures = models.PositiveIntegerField(default=0)
    window_started_at = models.DateTimeField()
    locked_until = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["email_digest", "client_ip"],
                name="accounts_login_lockout_unique"),
        ]
        indexes = [
            models.Index(fields=["email_digest", "locked_until"],
                         name="accounts_lockout_lookup_idx"),
        ]

    def __str__(self) -> str:
        return f"Login lockout {self.email_digest[:8]} ip={self.client_ip or '*'}"
