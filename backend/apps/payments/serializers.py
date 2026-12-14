from decimal import Decimal

from rest_framework import serializers

from .models import (
    DepositChannel, DepositVerification, PaymentAttempt,
    PaymentTransaction, Refund,
)


class PaymentTransactionSerializer(serializers.ModelSerializer):
    class Meta:
        model = PaymentTransaction
        fields = ["id", "type", "status", "amount", "provider_transaction_id",
                  "created_at"]


class PaymentAttemptSerializer(serializers.ModelSerializer):
    transactions = PaymentTransactionSerializer(many=True, read_only=True)

    class Meta:
        model = PaymentAttempt
        fields = [
            "id", "order", "method", "status", "amount",
            "provider_reference", "transactions", "created_at",
        ]


class RefundSerializer(serializers.ModelSerializer):
    class Meta:
        model = Refund
        fields = [
            "id", "order", "amount", "reason", "status",
            "requested_by", "processed_by", "created_at",
        ]
        read_only_fields = ["id", "status", "requested_by", "processed_by",
                            "created_at"]


class DepositVerificationSerializer(serializers.ModelSerializer):
    """Staff view — includes the INTERNAL rejection reason."""

    class Meta:
        model = DepositVerification
        fields = [
            "id", "order", "channel", "status", "amount",
            "payment_reference", "evidence_reference", "note",
            "submitted_by", "verified_by", "verified_at",
            "rejection_reason", "created_at", "updated_at",
        ]
        read_only_fields = fields


class CustomerDepositVerificationSerializer(serializers.ModelSerializer):
    """Customer view — the internal rejection_reason is NEVER exposed."""

    class Meta:
        model = DepositVerification
        fields = [
            "id", "order", "channel", "status", "amount",
            "payment_reference", "evidence_reference", "note",
            "verified_at", "created_at", "updated_at",
        ]
        read_only_fields = fields


class DepositEvidenceSerializer(serializers.Serializer):
    order = serializers.IntegerField()
    channel = serializers.ChoiceField(choices=DepositChannel.values)
    payment_reference = serializers.CharField(
        required=False, allow_blank=True, max_length=120)
    evidence_reference = serializers.CharField(
        required=False, allow_blank=True, max_length=300)
    note = serializers.CharField(
        required=False, allow_blank=True, max_length=500)


class DepositVerifySerializer(serializers.Serializer):
    approve = serializers.BooleanField()
    rejection_reason = serializers.CharField(
        required=False, allow_blank=True, max_length=2000)


class RefundRequestSerializer(serializers.Serializer):
    order = serializers.IntegerField()
    amount = serializers.DecimalField(max_digits=12, decimal_places=2,
                                      min_value=Decimal("0.01"))
    reason = serializers.CharField(required=False, allow_blank=True,
                                   max_length=300)


class RefundProcessSerializer(serializers.Serializer):
    approve = serializers.BooleanField()
