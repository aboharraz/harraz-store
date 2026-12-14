from decimal import Decimal

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models

from apps.core.models import TimeStampedModel
from apps.orders.models import Order


class PaymentMethod(models.TextChoices):
    COD = "COD", "Cash on delivery"
    MOCK_CARD = "MOCK_CARD", "Mock card provider (testing only)"


class AttemptStatus(models.TextChoices):
    PENDING = "PENDING", "Pending"
    CONFIRMED = "CONFIRMED", "Confirmed"
    FAILED = "FAILED", "Failed"
    EXPIRED = "EXPIRED", "Expired"


class PaymentAttempt(TimeStampedModel):
    """One attempt to pay an order. An attempt is money-relevant state:
    it becomes CONFIRMED only by cash collection (COD, recorded by
    staff) or by a signature-verified provider webhook. Nothing in
    this codebase marks an attempt confirmed on a client's word.
    """

    order = models.ForeignKey(Order, on_delete=models.PROTECT,
                              related_name="payment_attempts")
    method = models.CharField(max_length=16, choices=PaymentMethod.choices)
    status = models.CharField(max_length=16, choices=AttemptStatus.choices,
                              default=AttemptStatus.PENDING)
    amount = models.DecimalField(max_digits=12, decimal_places=2,
                                 validators=[MinValueValidator(Decimal("0"))])
    provider_reference = models.CharField(max_length=100, blank=True)
    idempotency_key = models.CharField(max_length=80, unique=True, null=True,
                                       blank=True)

    class Meta:
        ordering = ["-created_at"]


class TransactionType(models.TextChoices):
    CHARGE = "CHARGE", "Charge"
    REFUND = "REFUND", "Refund"


class TransactionStatus(models.TextChoices):
    SUCCESS = "SUCCESS", "Success"
    FAILED = "FAILED", "Failed"


class PaymentTransaction(TimeStampedModel):
    attempt = models.ForeignKey(PaymentAttempt, on_delete=models.PROTECT,
                                related_name="transactions")
    type = models.CharField(max_length=16, choices=TransactionType.choices)
    status = models.CharField(max_length=16, choices=TransactionStatus.choices)
    amount = models.DecimalField(max_digits=12, decimal_places=2,
                                 validators=[MinValueValidator(Decimal("0"))])
    # Provider identity for the transaction reference, denormalized
    # from attempt.method at creation time. Together with
    # provider_transaction_id it is GLOBALLY unique (see Meta): one
    # provider transaction can never confirm two attempts/orders —
    # the Phase 2.1 per-attempt constraint allowed exactly that.
    provider = models.CharField(max_length=40, blank=True)
    provider_transaction_id = models.CharField(max_length=100, blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount__gte=0),
                name="paymenttxn_amount_nonnegative"),
            models.UniqueConstraint(
                fields=["provider", "provider_transaction_id"],
                condition=models.Q(provider_transaction_id__gt=""),
                name="uniq_provider_txn_global",
            )
        ]


class DepositChannel(models.TextChoices):
    VODAFONE_CASH = "VODAFONE_CASH", "Vodafone Cash"
    INSTAPAY = "INSTAPAY", "InstaPay"
    BANK_TRANSFER = "BANK_TRANSFER", "Bank transfer"
    OTHER = "OTHER", "Other"


class VerificationStatus(models.TextChoices):
    PENDING = "PENDING", "Pending review"
    EVIDENCE_SUBMITTED = "EVIDENCE_SUBMITTED", "Evidence submitted"
    VERIFIED = "VERIFIED", "Verified"
    REJECTED = "REJECTED", "Rejected"


class DepositVerification(TimeStampedModel):
    """One manual deposit-verification record for an order.

    Created when a customer submits deposit evidence (or staff open a
    review). Submitting evidence NEVER confirms a payment: only a
    staff verify action moves a record to VERIFIED. The internal
    rejection_reason is staff-only data and is never serialized to
    customers. The (channel, payment_reference) pair is unique for
    non-empty references, so one transfer can never verify two
    orders.
    """

    order = models.ForeignKey(Order, on_delete=models.PROTECT,
                              related_name="deposit_verifications")
    channel = models.CharField(max_length=24, choices=DepositChannel.choices)
    status = models.CharField(
        max_length=24, choices=VerificationStatus.choices,
        default=VerificationStatus.EVIDENCE_SUBMITTED)
    # Snapshot of the deposit expected for this order at submission.
    amount = models.DecimalField(max_digits=12, decimal_places=2,
                                 validators=[MinValueValidator(Decimal("0"))])
    payment_reference = models.CharField(max_length=120, blank=True)
    # Customer-supplied evidence reference (e.g. receipt/transfer
    # reference or note). A reference only — it proves nothing by
    # itself and never changes payment state on submission.
    evidence_reference = models.CharField(max_length=300, blank=True)
    note = models.CharField(max_length=500, blank=True)
    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name="deposit_evidence_submitted")
    verified_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name="deposit_verifications_done")
    verified_at = models.DateTimeField(null=True, blank=True)
    # INTERNAL — staff only, never exposed to customers.
    rejection_reason = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["channel", "payment_reference"],
                condition=models.Q(payment_reference__gt=""),
                name="uniq_deposit_reference_per_channel",
            )
        ]


class RefundStatus(models.TextChoices):
    REQUESTED = "REQUESTED", "Requested"
    APPROVED = "APPROVED", "Approved"
    REJECTED = "REJECTED", "Rejected"
    COMPLETED = "COMPLETED", "Completed"


class Refund(TimeStampedModel):
    order = models.ForeignKey(Order, on_delete=models.PROTECT,
                              related_name="refunds")
    amount = models.DecimalField(max_digits=12, decimal_places=2,
                                 validators=[MinValueValidator(Decimal("0.01"))])
    reason = models.CharField(max_length=300, blank=True)
    status = models.CharField(max_length=16, choices=RefundStatus.choices,
                              default=RefundStatus.REQUESTED)
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True,
                                     blank=True, on_delete=models.SET_NULL,
                                     related_name="refunds_requested")
    processed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True,
                                     blank=True, on_delete=models.SET_NULL,
                                     related_name="refunds_processed")

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount__gt=0),
                name="refund_amount_positive"),
        ]


class WebhookEvent(TimeStampedModel):
    """A received provider webhook. (provider, event_id) is unique:
    a replayed delivery is acknowledged but never processed twice.
    Payloads are stored sanitized (no card data is ever accepted —
    the mock provider contract carries ids and statuses only).
    """

    provider = models.CharField(max_length=40)
    event_id = models.CharField(max_length=100)
    event_type = models.CharField(max_length=80)
    payload = models.JSONField(default=dict)
    processed = models.BooleanField(default=False)
    signature_valid = models.BooleanField(default=False)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["provider", "event_id"],
                                    name="uniq_webhook_event")
        ]
