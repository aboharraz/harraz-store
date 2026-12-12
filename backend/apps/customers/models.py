import re

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

from apps.core.models import TimeStampedModel
from apps.shipping.models import City, Governorate

# Egyptian mobile numbers: 010 / 011 / 012 / 015 + 8 digits,
# optionally prefixed with +2 or 002.
EGYPTIAN_PHONE_RE = re.compile(r"^01[0125][0-9]{8}$")
_AR_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")


def normalize_egyptian_phone(value: str) -> str | None:
    """Canonical 01xxxxxxxxx from 01…, +201…, 201…, 00201…, with
    spaces/dashes/Arabic-Indic digits tolerated. None if invalid."""
    s = re.sub(r"[^0-9+]", "", str(value or "").translate(_AR_DIGITS))
    s = re.sub(r"(?!^)\+", "", s)
    if s.startswith("+0020"):
        s = "0" + s[5:]
    elif s.startswith("+20"):
        s = "0" + s[3:]
    elif s.startswith("0020"):
        s = "0" + s[4:]
    elif re.fullmatch(r"201[0125][0-9]{8}", s):
        s = "0" + s[2:]
    # Trunk zero kept after country code / 00 prefix: 0010… -> 010…
    if re.fullmatch(r"001[0125][0-9]{8}", s):
        s = "0" + s[2:]
    return s if EGYPTIAN_PHONE_RE.match(s) else None


def validate_egyptian_phone(value: str) -> None:
    if normalize_egyptian_phone(value) is None:
        raise ValidationError(
            "Enter a valid Egyptian mobile number (e.g. 01012345678)."
        )


class CustomerProfile(TimeStampedModel):
    user = models.OneToOneField(settings.AUTH_USER_MODEL,
                                on_delete=models.CASCADE, related_name="profile")
    phone = models.CharField(max_length=20, blank=True,
                             validators=[validate_egyptian_phone])
    birth_date = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True, help_text="Internal staff notes.")

    @property
    def segment(self) -> str:
        """Coarse segmentation derived from the authoritative role."""
        if self.user.is_wholesale:  # approved status+flag, any role
            return "wholesale"
        return "retail"

    def __str__(self):
        return f"Profile of {self.user.email}"


class Address(TimeStampedModel):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
                             related_name="addresses")
    label = models.CharField(max_length=60, default="Home")
    recipient_name = models.CharField(max_length=120)
    phone = models.CharField(max_length=20, validators=[validate_egyptian_phone])
    governorate = models.ForeignKey(Governorate, on_delete=models.PROTECT,
                                    related_name="addresses")
    # Optional since checkout city removal: governorate + street are
    # enough to deliver; city stays for legacy addresses that have one.
    city = models.ForeignKey(City, null=True, blank=True,
                             on_delete=models.PROTECT,
                             related_name="addresses")
    street = models.CharField(max_length=200)
    building = models.CharField(max_length=60, blank=True)
    apartment = models.CharField(max_length=60, blank=True)
    landmark = models.CharField(max_length=200, blank=True)
    is_default = models.BooleanField(default=False)

    class Meta:
        ordering = ["-is_default", "-created_at"]

    def clean(self):
        super().clean()
        # Null-safe: city is optional; only cross-check when present.
        if self.city_id and self.governorate_id:
            if self.city.governorate_id != self.governorate_id:
                raise ValidationError("City does not belong to the governorate.")

    def __str__(self):
        location = ", ".join(
            str(part) for part in (
                self.city if self.city_id else None,
                self.governorate if self.governorate_id else None,
            ) if part is not None
        )
        return f"{self.label} — {location}" if location else self.label


class WholesaleApplicationStatus(models.TextChoices):
    PENDING = "PENDING", "Pending"
    APPROVED = "APPROVED", "Approved"
    REJECTED = "REJECTED", "Rejected"


class WholesaleApplication(TimeStampedModel):
    """A customer's request for wholesale status.

    Approval is a two-step authorized action: an OWNER/ADMINISTRATOR
    reviews the application here, and the actual role change happens
    ONLY through apps.accounts.services.approve_wholesale.
    """

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
                             related_name="wholesale_applications")
    business_name = models.CharField(max_length=200)
    commercial_register = models.CharField(max_length=80, blank=True)
    tax_id = models.CharField(max_length=80, blank=True)
    estimated_monthly_volume = models.PositiveIntegerField(null=True, blank=True)
    notes = models.TextField(blank=True)
    status = models.CharField(max_length=16,
                              choices=WholesaleApplicationStatus.choices,
                              default=WholesaleApplicationStatus.PENDING)
    reviewed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True,
                                    blank=True, on_delete=models.SET_NULL,
                                    related_name="reviewed_applications")
    reviewed_at = models.DateTimeField(null=True, blank=True)
    review_notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
