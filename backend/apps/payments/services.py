"""Payment services: attempts, COD collection, refunds, webhooks.

Provider independence: business code talks to PaymentAttempt /
PaymentTransaction only. The mock provider exists for tests and is
clearly separated; a real provider (Paymob, Fawry, …) plugs in by
adding a webhook adapter + signature verifier, with credentials
from the environment. No raw card data is ever stored or accepted.
"""
import hashlib
import hmac
import json

from django.conf import settings
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.audit.services import record_audit, sanitize_metadata
from apps.orders.models import DepositStatus, Order, OrderStatus

from .models import (
    AttemptStatus, DepositVerification, PaymentAttempt, PaymentMethod,
    PaymentTransaction, Refund, RefundStatus, TransactionStatus,
    TransactionType, VerificationStatus, WebhookEvent,
)

_STAFF = ("STAFF", "ADMINISTRATOR", "OWNER")
_PRIVILEGED = ("ADMINISTRATOR", "OWNER")


@transaction.atomic
def create_payment_attempt(*, order, method: str,
                           idempotency_key: str | None = None) -> PaymentAttempt:
    if idempotency_key:
        existing = PaymentAttempt.objects.filter(
            idempotency_key=idempotency_key
        ).first()
        if existing is not None:
            if existing.order_id != order.pk:
                raise ValidationError(
                    "Idempotency key already used for another order.")
            return existing
    return PaymentAttempt.objects.create(
        order=order, method=method, amount=order.total,
        idempotency_key=idempotency_key,
    )


def _advance_deposit_status_when_fully_paid(order) -> None:
    """Mark an order FULLY_PAID once confirmed payments cover its
    total. Deposit fields themselves are immutable snapshots — only
    the status moves, and only forward into FULLY_PAID."""
    if order.deposit_status == DepositStatus.FULLY_PAID:
        return
    if order.total > 0 and confirmed_paid_total(order) >= order.total:
        order.deposit_status = DepositStatus.FULLY_PAID
        order.collected_amount = order.total
        order.save(update_fields=["deposit_status", "collected_amount",
                                  "updated_at"])


@transaction.atomic
def mark_cod_collected(*, actor, attempt: PaymentAttempt) -> PaymentAttempt:
    """Record cash actually collected for a COD attempt.

    Staff-only, and only once the order has been delivered — cash is
    confirmed by a human recording a real collection, never assumed.
    """
    if actor.role not in _STAFF:
        raise PermissionDenied("Only staff may record cash collection.")
    attempt = PaymentAttempt.objects.select_for_update().get(pk=attempt.pk)
    if attempt.method != PaymentMethod.COD:
        raise ValidationError("This is not a COD attempt.")
    if attempt.status == AttemptStatus.CONFIRMED:
        _advance_deposit_status_when_fully_paid(attempt.order)
        return attempt
    if attempt.order.status != OrderStatus.DELIVERED:
        raise ValidationError("COD is collected on delivery.")
    if not attempt.order.shipping_fee_known:
        # Provisional total: collecting it would mark FULLY_PAID on an
        # amount that excludes the still-unconfirmed shipping fee.
        raise ValidationError(
            "Shipping fee is not known yet; the total is provisional.")
    if (attempt.order.deposit_status == DepositStatus.VERIFIED
            and attempt.amount > attempt.order.remaining_amount):
        # Deposit already paid separately: collecting the full-total
        # attempt would double-charge. Collect the remainder instead.
        raise ValidationError(
            "Deposit already verified; collect the remaining balance "
            "via collect-remaining, not the full COD attempt.")
    attempt.status = AttemptStatus.CONFIRMED
    attempt.save(update_fields=["status", "updated_at"])
    PaymentTransaction.objects.create(
        attempt=attempt, type=TransactionType.CHARGE,
        status=TransactionStatus.SUCCESS, amount=attempt.amount,
        provider=attempt.method,
        provider_transaction_id=f"cod-{attempt.pk}",
    )
    record_audit(actor=actor, action="COD_COLLECTED",
                 target_type="PaymentAttempt", target_id=attempt.pk)
    _advance_deposit_status_when_fully_paid(attempt.order)
    return attempt


def confirmed_paid_total(order) -> object:
    from decimal import Decimal

    total = Decimal("0")
    for txn in PaymentTransaction.objects.filter(
        attempt__order=order, type=TransactionType.CHARGE,
        status=TransactionStatus.SUCCESS,
    ):
        total += txn.amount
    refunded = Decimal("0")
    for txn in PaymentTransaction.objects.filter(
        attempt__order=order, type=TransactionType.REFUND,
        status=TransactionStatus.SUCCESS,
    ):
        refunded += txn.amount
    return total - refunded


def _outstanding_refund_total(order, exclude_pk=None):
    from decimal import Decimal

    from django.db.models import Sum

    qs = Refund.objects.filter(
        order=order, status__in=(RefundStatus.REQUESTED, RefundStatus.APPROVED))
    if exclude_pk is not None:
        qs = qs.exclude(pk=exclude_pk)
    return qs.aggregate(total=Sum("amount"))["total"] or Decimal("0")


@transaction.atomic
def request_refund(*, actor, order, amount, reason: str = "") -> Refund:
    if actor.pk != order.user_id and actor.role not in _STAFF:
        raise PermissionDenied("You cannot request a refund for this order.")
    if amount <= 0:
        raise ValidationError("Refund amount must be greater than zero.")
    # Serialize concurrent refunds on the same order, and count refunds
    # that are still open (promised money not yet a REFUND transaction).
    order = Order.objects.select_for_update().get(pk=order.pk)
    if amount + _outstanding_refund_total(order) > confirmed_paid_total(order):
        raise ValidationError(
            "Refund exceeds the confirmed paid amount for this order."
        )
    return Refund.objects.create(
        order=order, amount=amount, reason=reason, requested_by=actor,
    )


@transaction.atomic
def process_refund(*, actor, refund: Refund, approve: bool) -> Refund:
    """Complete or reject a refund. OWNER/ADMINISTRATOR only.

    Completing records a REFUND transaction against the order's
    confirmed attempt. For COD this represents the manual cash
    refund actually performed by the business; for a real provider
    this is where the provider refund call would be made.
    """
    if actor.role not in _PRIVILEGED:
        raise PermissionDenied("Only an owner or administrator may process refunds.")
    refund = Refund.objects.select_for_update().get(pk=refund.pk)
    if refund.status not in (RefundStatus.REQUESTED, RefundStatus.APPROVED):
        raise ValidationError("Refund is not awaiting processing.")
    if not approve:
        refund.status = RefundStatus.REJECTED
        refund.processed_by = actor
        refund.save(update_fields=["status", "processed_by", "updated_at"])
        return refund
    if refund.amount <= 0:
        raise ValidationError("Refund amount must be greater than zero.")
    # Lock the order row so two refunds on one order cannot both pass
    # the balance check (the second waits, then sees the first).
    order = Order.objects.select_for_update().get(pk=refund.order_id)
    if refund.amount > confirmed_paid_total(order):
        raise ValidationError("Refund exceeds the remaining paid amount.")
    attempt = (
        PaymentAttempt.objects.filter(
            order=refund.order, status=AttemptStatus.CONFIRMED
        ).first()
    )
    if attempt is None:
        raise ValidationError("No confirmed payment attempt to refund against.")
    PaymentTransaction.objects.create(
        attempt=attempt, type=TransactionType.REFUND,
        status=TransactionStatus.SUCCESS, amount=refund.amount,
        provider=attempt.method,
        provider_transaction_id=f"refund-{refund.pk}",
    )
    refund.status = RefundStatus.COMPLETED
    refund.processed_by = actor
    refund.save(update_fields=["status", "processed_by", "updated_at"])
    record_audit(actor=actor, action="REFUND_PROCESSED",
                 target_type="Refund", target_id=refund.pk)
    return refund


# ---------------------------------------------------------------------------
# Manual deposit verification
# ---------------------------------------------------------------------------

@transaction.atomic
def submit_deposit_evidence(*, actor, order, channel: str,
                            payment_reference: str = "",
                            evidence_reference: str = "",
                            note: str = "") -> DepositVerification:
    """Record customer-submitted deposit evidence for staff review.

    Submitting evidence NEVER confirms a payment: it creates a review
    record and moves the order's deposit status to EVIDENCE_SUBMITTED
    (unless a deposit was already verified / the order fully paid).
    Only the order's owner or staff may submit.
    """
    if actor.pk != order.user_id and actor.role not in _STAFF:
        raise PermissionDenied(
            "You cannot submit deposit evidence for this order.")
    # Lock the order row so a concurrent cancel/transition cannot
    # race evidence onto a dead order (audit 2026-12-16).
    order = Order.objects.select_for_update().get(pk=order.pk)
    if order.status in (OrderStatus.CANCELLED, OrderStatus.RETURNED):
        raise ValidationError(
            "This order is cancelled/returned; no deposit is due.")
    if order.deposit_status == DepositStatus.FULLY_PAID:
        raise ValidationError("This order is already fully paid.")
    if order.deposit_status == DepositStatus.VERIFIED:
        raise ValidationError("The deposit is already verified.")
    # Availability before deposit (Ahmed 2026-12-16): no deposit is
    # accepted while the order is still PLACED awaiting the store's
    # availability confirmation.
    if order.status == "PLACED":
        raise ValidationError(
            "Availability is not confirmed yet — do not pay the "
            "deposit until the store confirms the items are available.")
    reference = payment_reference.strip()
    if reference and DepositVerification.objects.filter(
            channel=channel, payment_reference=reference).exists():
        raise ValidationError(
            "This payment reference was already submitted for "
            "another order.")
    try:
        record = DepositVerification.objects.create(
            order=order, channel=channel,
            status=VerificationStatus.EVIDENCE_SUBMITTED,
            amount=order.deposit_amount,
            payment_reference=payment_reference.strip(),
            evidence_reference=evidence_reference.strip(),
            note=note.strip(), submitted_by=actor,
        )
    except Exception as exc:  # (channel, payment_reference) uniqueness
        if isinstance(exc, IntegrityError):
            raise ValidationError(
                "This payment reference was already submitted for "
                "another order.") from exc
        raise
    if order.deposit_status in (DepositStatus.PENDING,
                                DepositStatus.REJECTED):
        order.deposit_status = DepositStatus.EVIDENCE_SUBMITTED
        order.save(update_fields=["deposit_status", "updated_at"])
    record_audit(actor=actor, action="DEPOSIT_EVIDENCE_SUBMITTED",
                 target_type="DepositVerification", target_id=record.pk,
                 metadata={"order": order.number, "channel": channel})
    return record


@transaction.atomic
def verify_deposit(*, actor, verification: DepositVerification,
                   approve: bool,
                   rejection_reason: str = "") -> DepositVerification:
    """Staff decision on a deposit-verification record.

    Verify: records verifier + timestamp and moves the order to
    VERIFIED (or FULLY_PAID when nothing remains). Reject: requires
    an internal reason (staff-only data, never sent to customers).
    Re-verifying an already-decided record is idempotent: the first
    decision stands and is returned unchanged, so duplicate requests
    can never create a second confirmation.
    """
    if actor.role not in _STAFF:
        raise PermissionDenied("Only staff may verify deposits.")
    record = DepositVerification.objects.select_for_update().get(
        pk=verification.pk)
    if record.status in (VerificationStatus.VERIFIED,
                         VerificationStatus.REJECTED):
        return record
    order = record.order
    if approve and order.status in (
            OrderStatus.CANCELLED, OrderStatus.RETURNED):
        raise ValidationError(
            "Cannot verify a deposit for a cancelled/returned order; "
            "reject it and refund through the refund flow instead.")
    if approve:
        record.status = VerificationStatus.VERIFIED
        record.verified_by = actor
        record.verified_at = timezone.now()
        record.rejection_reason = ""
        record.save(update_fields=["status", "verified_by", "verified_at",
                                   "rejection_reason", "updated_at"])
        if order.deposit_status != DepositStatus.FULLY_PAID:
            order.deposit_status = (
                DepositStatus.FULLY_PAID if order.remaining_amount == 0
                else DepositStatus.VERIFIED)
            order.collected_amount = max(
                order.collected_amount,
                order.total if order.remaining_amount == 0
                else order.deposit_amount)
            order.save(update_fields=["deposit_status", "collected_amount",
                                      "updated_at"])
        record_audit(actor=actor, action="DEPOSIT_VERIFIED",
                     target_type="DepositVerification", target_id=record.pk,
                     metadata={"order": order.number,
                               "channel": record.channel})
    else:
        reason = rejection_reason.strip()
        if not reason:
            raise ValidationError(
                "An internal rejection reason is required.")
        record.status = VerificationStatus.REJECTED
        record.verified_by = actor
        record.verified_at = timezone.now()
        record.rejection_reason = reason
        record.save(update_fields=["status", "verified_by", "verified_at",
                                   "rejection_reason", "updated_at"])
        if order.deposit_status in (DepositStatus.PENDING,
                                    DepositStatus.EVIDENCE_SUBMITTED):
            order.deposit_status = DepositStatus.REJECTED
            order.save(update_fields=["deposit_status", "updated_at"])
        record_audit(actor=actor, action="DEPOSIT_REJECTED",
                     target_type="DepositVerification", target_id=record.pk,
                     metadata={"order": order.number,
                               "channel": record.channel})
    return record


# ---------------------------------------------------------------------------
# Mock provider webhook
# ---------------------------------------------------------------------------

def verify_mock_signature(raw_body: bytes, signature: str) -> bool:
    secret = getattr(settings, "MOCK_WEBHOOK_SECRET", "")
    if not secret or not signature:
        return False
    expected = hmac.new(
        secret.encode(), raw_body, hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(expected, signature)


@transaction.atomic
def process_mock_webhook(*, raw_body: bytes, signature: str) -> tuple[int, dict]:
    """Process one mock-provider webhook delivery.

    Returns (http_status, body). Signature failures are rejected
    before anything is stored as processed. Replays of an already
    seen event_id are acknowledged without re-processing.
    """
    if not verify_mock_signature(raw_body, signature):
        return 401, {"error": "invalid signature"}
    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return 400, {"error": "invalid json"}
    if not isinstance(payload, dict):
        return 400, {"error": "invalid payload"}
    event_id = str(payload.get("event_id", ""))
    event_type = str(payload.get("type", ""))
    if not event_id:
        return 400, {"error": "missing event_id"}
    attempt_id = payload.get("attempt_id")
    if isinstance(attempt_id, bool) or not isinstance(attempt_id, int):
        return 400, {"error": "invalid attempt_id"}

    existing = WebhookEvent.objects.filter(
        provider="mock", event_id=event_id
    ).first()
    if existing is not None:
        return 200, {"status": "duplicate", "processed": existing.processed}

    event = WebhookEvent.objects.create(
        provider="mock", event_id=event_id, event_type=event_type,
        payload=sanitize_metadata(payload), signature_valid=True,
    )
    attempt = PaymentAttempt.objects.filter(pk=attempt_id).first()
    if attempt is None:
        return 404, {"error": "unknown attempt"}
    if event_type == "payment.confirmed":
        if attempt.status != AttemptStatus.CONFIRMED:
            txn_id = str(payload.get("provider_txn_id", ""))
            # Global provider-transaction uniqueness: a transaction id
            # that already confirmed ANY other attempt can never
            # confirm this one (Phase 2.1 gap, now closed). The DB
            # constraint uniq_provider_txn_global is the backstop;
            # this pre-check turns the rejection into a clean 409.
            if txn_id and PaymentTransaction.objects.filter(
                    provider=attempt.method,
                    provider_transaction_id=txn_id).exists():
                record_audit(
                    action="PAYMENT_TXN_REUSE_REJECTED",
                    target_type="PaymentAttempt", target_id=attempt.pk,
                    result="FAILURE",
                    metadata={"provider": attempt.method,
                              "provider_txn_id": txn_id})
                return 409, {
                    "error": "provider transaction already used"}
            try:
                with transaction.atomic():
                    PaymentTransaction.objects.create(
                        attempt=attempt, type=TransactionType.CHARGE,
                        status=TransactionStatus.SUCCESS,
                        amount=attempt.amount, provider=attempt.method,
                        provider_transaction_id=txn_id,
                    )
            except IntegrityError:
                record_audit(
                    action="PAYMENT_TXN_REUSE_REJECTED",
                    target_type="PaymentAttempt", target_id=attempt.pk,
                    result="FAILURE",
                    metadata={"provider": attempt.method,
                              "provider_txn_id": txn_id})
                return 409, {
                    "error": "provider transaction already used"}
            attempt.status = AttemptStatus.CONFIRMED
            attempt.provider_reference = txn_id
            attempt.save(update_fields=["status", "provider_reference",
                                        "updated_at"])
            _advance_deposit_status_when_fully_paid(attempt.order)
    elif event_type == "payment.failed":
        if attempt.status == AttemptStatus.PENDING:
            attempt.status = AttemptStatus.FAILED
            attempt.save(update_fields=["status", "updated_at"])
    else:
        return 400, {"error": "unsupported event type"}
    event.processed = True
    event.save(update_fields=["processed", "updated_at"])
    return 200, {"status": "processed"}


@transaction.atomic
def collect_remaining_balance(*, actor, order):
    """Record the remaining COD cash collected on delivery.

    Minimal safe completion path: staff-only, order DELIVERED,
    shipping fee known (total not provisional), and the deposit must
    already be VERIFIED — FULLY_PAID is reached only from that
    verified deposit plus this verified collection attempt/transaction
    for exactly remaining_amount. Idempotent: a repeat returns the
    same confirmed attempt and records no second transaction.
    Returns the PaymentAttempt, or None when nothing remained.
    """
    if actor.role not in _STAFF:
        raise PermissionDenied("Only staff may record cash collection.")
    from apps.orders.models import Order
    order = Order.objects.select_for_update().get(pk=order.pk)
    existing = PaymentAttempt.objects.filter(
        idempotency_key=f"remaining-balance-{order.pk}").first()
    if order.deposit_status == DepositStatus.FULLY_PAID:
        return existing
    if order.status != OrderStatus.DELIVERED:
        raise ValidationError("Remaining balance is collected on delivery.")
    if not order.shipping_fee_known:
        raise ValidationError(
            "Shipping fee is not known yet; the total is provisional.")
    if order.deposit_status != DepositStatus.VERIFIED:
        raise ValidationError(
            "Deposit must be verified before collecting the remainder.")
    if order.remaining_amount <= 0:
        order.deposit_status = DepositStatus.FULLY_PAID
        order.collected_amount = order.total
        order.save(update_fields=["deposit_status", "collected_amount",
                                  "updated_at"])
        return existing
    attempt, _ = PaymentAttempt.objects.get_or_create(
        idempotency_key=f"remaining-balance-{order.pk}",
        defaults={"order": order, "method": PaymentMethod.COD,
                  "amount": order.remaining_amount})
    if attempt.order_id != order.pk or attempt.amount != order.remaining_amount:
        raise ValidationError("Remaining-balance attempt mismatch.")
    if attempt.status != AttemptStatus.CONFIRMED:
        attempt.status = AttemptStatus.CONFIRMED
        attempt.save(update_fields=["status", "updated_at"])
        PaymentTransaction.objects.get_or_create(
            provider=PaymentMethod.COD,
            provider_transaction_id=f"cod-remaining-{attempt.pk}",
            defaults={"attempt": attempt, "type": TransactionType.CHARGE,
                      "status": TransactionStatus.SUCCESS,
                      "amount": attempt.amount})
        record_audit(actor=actor, action="REMAINING_BALANCE_COLLECTED",
                     target_type="PaymentAttempt", target_id=attempt.pk,
                     metadata={"order": order.number})
    order.deposit_status = DepositStatus.FULLY_PAID
    order.collected_amount = order.total
    order.save(update_fields=["deposit_status", "collected_amount",
                              "updated_at"])
    return attempt
