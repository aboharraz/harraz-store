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
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    class Meta:
        model = User
        fields = ["id", "email", "first_name", "last_name", "password"]
        read_only_fields = ["id"]

    def validate_password(self, value):
        validate_password(value)
        return value

    def create(self, validated_data):
        return User.objects.create_user(**validated_data)


class WholesaleRegisterSerializer(serializers.Serializer):
    """Open wholesale registration input (2026-12-12).

    No role/approval fields are accepted from the client — wholesale
    status is established server-side by
    services.register_wholesale_customer(). Existing password
    validators and case-insensitive email uniqueness are enforced.
    """

    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(
        max_length=150, required=False, allow_blank=True, default="")
    phone = serializers.CharField(max_length=20)
    business_name = serializers.CharField(
        max_length=200, required=False, allow_blank=True, default="")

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
            "is_wholesale", "is_wholesale_approved", "phone",
            "business_name", "email_verified", "date_joined",
        ]
        read_only_fields = [
            "id", "email", "role", "is_wholesale",
            "is_wholesale_approved", "email_verified", "date_joined",
        ]
