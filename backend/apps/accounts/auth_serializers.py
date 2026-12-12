"""Serializers for the account lifecycle API.

Mass-assignment protection: no serializer in this module exposes
role, is_staff, is_superuser, is_wholesale_approved, or
email_verified as writable. Registration goes through the hardened
manager, which forces CUSTOMER.
"""
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from apps.customers.models import normalize_egyptian_phone, validate_egyptian_phone

from .models import User
from .services import register_wholesale_customer


class RegisterSerializer(serializers.ModelSerializer):
    """Retail registration input.

    Explicit email/phone fields (instead of the model-mapped ones)
    so case-insensitive email uniqueness and Egyptian phone
    validation/normalisation are enforced here with clear errors,
    exactly like WholesaleRegisterSerializer. No role/approval
    fields are accepted — create_user() forces CUSTOMER.
    """

    # Declared explicitly: drops the model field's case-sensitive
    # UniqueValidator so validate_email() owns uniqueness.
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    phone = serializers.CharField(
        max_length=20, required=False, allow_blank=True, default="")

    class Meta:
        model = User
        fields = ["id", "email", "first_name", "last_name", "phone",
                  "password"]
        read_only_fields = ["id"]

    def validate_email(self, value):
        email = value.strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError(
                "An account with this email already exists.")
        return email

    def validate_phone(self, value):
        if not value:
            return ""
        try:
            validate_egyptian_phone(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages) from None
        return normalize_egyptian_phone(value)

    def validate(self, attrs):
        # Password validators run against a candidate user so the
        # similarity validator can compare with email/name.
        candidate = User(
            email=attrs["email"],
            first_name=attrs.get("first_name", ""),
            last_name=attrs.get("last_name", ""),
        )
        try:
            validate_password(attrs["password"], user=candidate)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(
                {"password": exc.messages}) from None
        return attrs

    def create(self, validated_data):
        return User.objects.create_user(**validated_data)


class WholesaleRegisterSerializer(serializers.Serializer):
    """Wholesale registration input (2026-12-12 08:20 EET).

    Shop/store name (business_name, اسم المتجر), owner name
    (first_name), email and phone are all REQUIRED. No role/approval
    fields are accepted from the client — the account is created
    PENDING server-side by services.register_wholesale_customer()
    and sees no wholesale prices until approved. Existing password
    validators and case-insensitive email uniqueness are enforced.
    """

    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(
        max_length=150, required=False, allow_blank=True, default="")
    phone = serializers.CharField(max_length=20)
    # Shop/store name — required, non-blank (اسم المتجر).
    business_name = serializers.CharField(max_length=200)

    def validate_business_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError(
                "Shop/store name (اسم المتجر) is required.")
        return value

    def validate_first_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Owner name is required.")
        return value

    def validate_email(self, value):
        email = value.strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError(
                "An account with this email already exists.")
        return email

    def validate_phone(self, value):
        try:
            validate_egyptian_phone(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages) from None
        return normalize_egyptian_phone(value)

    def validate(self, attrs):
        candidate = User(email=attrs["email"],
                         first_name=attrs.get("first_name", ""))
        validate_password(attrs["password"], user=candidate)
        return attrs

    def create(self, validated_data):
        return register_wholesale_customer(**validated_data)


class WholesaleApplySerializer(serializers.Serializer):
    """Apply/reapply for wholesale from an existing account."""

    business_name = serializers.CharField(max_length=200)
    phone = serializers.CharField(max_length=20)

    def validate_business_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError(
                "Shop/store name (اسم المتجر) is required.")
        return value

    def validate_phone(self, value):
        try:
            validate_egyptian_phone(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages) from None
        return normalize_egyptian_phone(value)


class VerifyEmailCodeSerializer(serializers.Serializer):
    email = serializers.EmailField()
    code = serializers.CharField(max_length=12, trim_whitespace=True)


class ResendEmailCodeSerializer(serializers.Serializer):
    email = serializers.EmailField()


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True, trim_whitespace=False)
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_new_password(self, value):
        validate_password(value, user=self.context["request"].user)
        return value


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_new_password(self, value):
        validate_password(value)
        return value


class EmailTokenConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()


class DeactivateAccountSerializer(serializers.Serializer):
    password = serializers.CharField(write_only=True, trim_whitespace=False)


class ProfileSerializer(serializers.ModelSerializer):
    """Own-profile read/update: identity and role fields are read-only."""

    class Meta:
        model = User
        fields = [
            "id", "email", "first_name", "last_name", "role",
            "is_wholesale", "is_wholesale_approved", "wholesale_status",
            "phone", "business_name", "email_verified", "date_joined",
        ]
        read_only_fields = [
            "id", "email", "role", "is_wholesale",
            "is_wholesale_approved", "wholesale_status",
            "email_verified", "date_joined",
        ]
