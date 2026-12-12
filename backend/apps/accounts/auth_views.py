"""Account lifecycle API (Phase 02).

Session authentication is the primary strategy (CSRF-protected,
server-side sessions). Login rotates the session key; password
change invalidates every OTHER session of the account; deactivation
ends the current session. Sensitive actions are audit-logged.
Password reset and email verification responses never reveal whether
an account exists.
"""
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.tokens import default_token_generator
from django.contrib.sessions.models import Session
from django.core.mail import send_mail
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from apps.core.throttling import AuthScopedRateThrottle
from rest_framework.views import APIView

from apps.audit.services import record_audit

from .auth_serializers import (
    ChangePasswordSerializer,
    DeactivateAccountSerializer,
    EmailTokenConfirmSerializer,
    LoginSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    ProfileSerializer,
    RegisterSerializer,
    WholesaleRegisterSerializer,
)
from .models import User
from .tokens import email_verification_token


def _uid(user) -> str:
    return urlsafe_base64_encode(force_bytes(user.pk))


def _user_from_uid(uid: str):
    try:
        pk = force_str(urlsafe_base64_decode(uid))
        return User.objects.get(pk=pk)
    except (User.DoesNotExist, ValueError, TypeError, OverflowError):
        return None


def _invalidate_other_sessions(user, current_session_key):
    for session in Session.objects.all():
        data = session.get_decoded()
        if str(data.get("_auth_user_id")) == str(user.pk):
            if session.session_key != current_session_key:
                session.delete()


class RegisterView(APIView):
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]
    throttle_classes = [AuthScopedRateThrottle]
    throttle_scope = "register"

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        record_audit(actor=user, action="ACCOUNT_REGISTERED",
                     target_type="User", target_id=user.pk)
        return Response(
            RegisterSerializer(user).data, status=status.HTTP_201_CREATED
        )


class LoginView(APIView):
    serializer_class = LoginSerializer
    permission_classes = [AllowAny]
    throttle_classes = [AuthScopedRateThrottle]
    throttle_scope = "login"

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].strip().lower()
        user = authenticate(
            request, username=email,
            password=serializer.validated_data["password"],
        )
        if user is None or not user.is_active:
            record_audit(action="LOGIN_FAILED", target_type="User",
                         metadata={"email_domain": email.partition("@")[2]})
            return Response(
                {"error": {"code": "invalid_credentials",
                           "message": "Invalid email or password.", "details": {}}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        login(request, user)  # rotates the session key
        record_audit(actor=user, action="LOGIN", target_type="User", target_id=user.pk)
        if user.is_wholesale:
            record_audit(actor=user, action="WHOLESALE_LOGIN",
                         target_type="User", target_id=user.pk)
        return Response(ProfileSerializer(user).data)


class WholesaleRegisterView(APIView):
    """Open wholesale registration (2026-12-12, no admin approval).

    Creates the wholesale account, starts a session (key rotated by
    login()), and audit-logs both events. Throttled by scope.
    """

    serializer_class = WholesaleRegisterSerializer
    permission_classes = [AllowAny]
    throttle_classes = [AuthScopedRateThrottle]
    throttle_scope = "wholesale_register"

    def post(self, request):
        serializer = WholesaleRegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        record_audit(actor=user, action="WHOLESALE_ACCOUNT_REGISTERED",
                     target_type="User", target_id=user.pk)
        login(request, user)  # rotates the session key
        record_audit(actor=user, action="WHOLESALE_LOGIN",
                     target_type="User", target_id=user.pk)
        return Response(
            ProfileSerializer(user).data, status=status.HTTP_201_CREATED
        )


class WholesaleLoginView(APIView):
    """Dedicated wholesale login. Valid retail credentials get the
    same generic error as bad credentials — the response never
    reveals an account's type."""

    serializer_class = LoginSerializer
    permission_classes = [AllowAny]
    throttle_classes = [AuthScopedRateThrottle]
    throttle_scope = "wholesale_login"

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].strip().lower()
        user = authenticate(
            request, username=email,
            password=serializer.validated_data["password"],
        )
        if user is None or not user.is_active or not user.is_wholesale:
            record_audit(action="WHOLESALE_LOGIN_FAILED",
                         target_type="User",
                         metadata={"email_domain": email.partition("@")[2]})
            return Response(
                {"error": {"code": "invalid_credentials",
                           "message": "Invalid email or password.", "details": {}}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        login(request, user)  # rotates the session key
        record_audit(actor=user, action="WHOLESALE_LOGIN",
                     target_type="User", target_id=user.pk)
        return Response(ProfileSerializer(user).data)


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        record_audit(actor=request.user, action="LOGOUT",
                     target_type="User", target_id=request.user.pk)
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    serializer_class = ProfileSerializer
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(ProfileSerializer(request.user).data)

    def patch(self, request):
        serializer = ProfileSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class ChangePasswordView(APIView):
    serializer_class = ChangePasswordSerializer
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ChangePasswordSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        user = request.user
        if not user.check_password(serializer.validated_data["current_password"]):
            return Response(
                {"error": {"code": "invalid_password",
                           "message": "Current password is incorrect.", "details": {}}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.set_password(serializer.validated_data["new_password"])
        user.save(update_fields=["password", "updated_at"])
        # Keep THIS session valid; kill every other session.
        update_session_auth_hash(request, user)
        _invalidate_other_sessions(user, request.session.session_key)
        record_audit(actor=user, action="PASSWORD_CHANGED",
                     target_type="User", target_id=user.pk)
        return Response(status=status.HTTP_204_NO_CONTENT)


class PasswordResetRequestView(APIView):
    serializer_class = PasswordResetRequestSerializer
    permission_classes = [AllowAny]
    throttle_classes = [AuthScopedRateThrottle]
    throttle_scope = "password_reset"

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].strip().lower()
        user = User.objects.filter(email=email, is_active=True).first()
        if user is not None:
            token = default_token_generator.make_token(user)
            send_mail(
                subject="HARRAZ STORE password reset",
                message=(
                    "Use this token to reset your password: "
                    f"uid={_uid(user)} token={token}"
                ),
                from_email=None, recipient_list=[user.email],
                fail_silently=True,
            )
        # Generic response either way: no account enumeration.
        return Response(status=status.HTTP_204_NO_CONTENT)


class PasswordResetConfirmView(APIView):
    serializer_class = PasswordResetConfirmSerializer
    permission_classes = [AllowAny]
    throttle_classes = [AuthScopedRateThrottle]
    throttle_scope = "password_reset"

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = _user_from_uid(serializer.validated_data["uid"])
        token = serializer.validated_data["token"]
        if user is None or not default_token_generator.check_token(user, token):
            return Response(
                {"error": {"code": "invalid_token",
                           "message": "Reset link is invalid or expired.", "details": {}}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.set_password(serializer.validated_data["new_password"])
        user.save(update_fields=["password", "updated_at"])
        _invalidate_other_sessions(user, current_session_key=None)
        record_audit(actor=user, action="PASSWORD_RESET",
                     target_type="User", target_id=user.pk)
        return Response(status=status.HTTP_204_NO_CONTENT)


class EmailVerificationRequestView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        token = email_verification_token.make_token(user)
        send_mail(
            subject="Verify your HARRAZ STORE email",
            message=f"Confirm your email: uid={_uid(user)} token={token}",
            from_email=None, recipient_list=[user.email], fail_silently=True,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class EmailVerificationConfirmView(APIView):
    serializer_class = EmailTokenConfirmSerializer
    permission_classes = [AllowAny]
    throttle_classes = [AuthScopedRateThrottle]
    throttle_scope = "email_verify"

    def post(self, request):
        serializer = EmailTokenConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = _user_from_uid(serializer.validated_data["uid"])
        token = serializer.validated_data["token"]
        if user is None or not email_verification_token.check_token(user, token):
            return Response(
                {"error": {"code": "invalid_token",
                           "message": "Verification link is invalid or expired.",
                           "details": {}}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.email_verified = True
        user.save(update_fields=["email_verified", "updated_at"])
        record_audit(actor=user, action="EMAIL_VERIFIED",
                     target_type="User", target_id=user.pk)
        return Response(status=status.HTTP_204_NO_CONTENT)


class DeactivateAccountView(APIView):
    serializer_class = DeactivateAccountSerializer
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = DeactivateAccountSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = request.user
        if not user.check_password(serializer.validated_data["password"]):
            return Response(
                {"error": {"code": "invalid_password",
                           "message": "Password is incorrect.", "details": {}}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if user.is_owner:
            return Response(
                {"error": {"code": "owner_protected",
                           "message": "The owner account cannot be deactivated here.",
                           "details": {}}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.is_active = False
        user.save(update_fields=["is_active", "updated_at"])
        record_audit(actor=user, action="ACCOUNT_DEACTIVATED",
                     target_type="User", target_id=user.pk)
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)
