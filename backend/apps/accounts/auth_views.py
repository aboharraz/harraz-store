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
    ResendEmailCodeSerializer,
    VerifyEmailCodeSerializer,
    WholesaleApplySerializer,
    WholesaleRegisterSerializer,
)
from .email_otp import issue_email_code, otp_required, verify_email_code
from .models import User, WholesaleStatus
from .services import apply_for_wholesale
from .tokens import email_verification_token


def _error(code, message, status_code=status.HTTP_400_BAD_REQUEST):
    return Response(
        {"error": {"code": code, "message": message, "details": {}}},
        status=status_code,
    )


def _unverified_user(email, password):
    """Inactive, email-unverified user whose password MATCHES.

    Login reveals email_not_verified only in this case (correct
    password), so the response cannot enumerate accounts; a wrong
    password stays generic invalid_credentials.
    """
    user = User.objects.filter(email__iexact=email).first()
    if (user is not None and not user.is_active
            and not user.email_verified
            and user.check_password(password)):
        return user
    return None


def _verification_required_response(user):
    return Response(
        {"verification_required": True, "email": user.email,
         "wholesale_status": user.wholesale_status},
        status=status.HTTP_201_CREATED,
    )


def _start_otp_or_session(request, user, *, registered_action):
    """OTP on: deactivate + email a code, NO session. OTP off:
    exactly the previous behaviour (active + session)."""
    if otp_required():
        user.is_active = False
        user.save(update_fields=["is_active", "updated_at"])
        issue_email_code(user)
        record_audit(actor=user, action="EMAIL_VERIFICATION_CODE_SENT",
                     target_type="User", target_id=user.pk)
        return _verification_required_response(user)
    login(request, user)  # rotates the session key
    record_audit(actor=user, action="LOGIN",
                 target_type="User", target_id=user.pk)
    if user.is_wholesale:
        record_audit(actor=user, action="WHOLESALE_LOGIN",
                     target_type="User", target_id=user.pk)
    return Response(
        ProfileSerializer(user).data, status=status.HTTP_201_CREATED)


def _uid(user) -> str:
    return urlsafe_base64_encode(force_bytes(user.pk))


def _user_from_uid(uid: str):
    try:
        pk = force_str(urlsafe_base64_decode(uid))
        return User.objects.get(pk=pk)
    except (User.DoesNotExist, ValueError, TypeError, OverflowError):
        return None


def _invalidate_other_sessions(user, current_session_key):
    from django.utils import timezone

    for session in Session.objects.filter(expire_date__gt=timezone.now()):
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
        # OTP off: session immediately (unchanged). OTP on: inactive
        # until the emailed code is verified, no session.
        return _start_otp_or_session(
            request, user, registered_action="ACCOUNT_REGISTERED")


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
            if _unverified_user(
                    email, serializer.validated_data["password"]):
                return _error(
                    "email_not_verified",
                    "يجب تأكيد البريد الإلكتروني أولاً. "
                    "Please verify your email first.")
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
    """Wholesale registration (2026-12-12 08:20, approval required).

    Requires shop name + owner name + email + phone. The account is
    created PENDING (no wholesale prices until approved). OTP off:
    session starts immediately with wholesale_status=pending in the
    profile. OTP on: inactive until the emailed code verifies.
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
                     target_type="User", target_id=user.pk,
                     metadata={"wholesale_status": user.wholesale_status})
        return _start_otp_or_session(
            request, user,
            registered_action="WHOLESALE_ACCOUNT_REGISTERED")


class WholesaleLoginView(APIView):
    """Dedicated wholesale login. Wholesale applicants (pending /
    rejected / approved) may log in and see wholesale_status in
    their profile; pricing stays retail until approved. Valid
    retail-only credentials (never applied) get the same generic
    error as bad credentials — no account-type leak."""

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
        is_applicant = bool(
            user is not None and (
                user.wholesale_status != WholesaleStatus.NONE
                or user.is_wholesale))
        if user is None or not user.is_active or not is_applicant:
            unverified = _unverified_user(
                email, serializer.validated_data["password"])
            if unverified is not None and (
                    unverified.wholesale_status != WholesaleStatus.NONE):
                return _error(
                    "email_not_verified",
                    "يجب تأكيد البريد الإلكتروني أولاً. "
                    "Please verify your email first.")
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


class VerifyEmailCodeView(APIView):
    """POST /auth/verify-email-code/ {email, code}.

    On success: activates the account, marks the email verified,
    consumes the code, starts a session and returns the Profile
    (wholesale applicants land in wholesale_status=pending).
    """

    serializer_class = VerifyEmailCodeSerializer
    permission_classes = [AllowAny]
    throttle_classes = [AuthScopedRateThrottle]
    throttle_scope = "email_otp_verify"

    _MESSAGES = {
        "invalid_code": "رمز التحقق غير صحيح. Invalid verification code.",
        "expired_code": "انتهت صلاحية رمز التحقق، اطلب رمزاً جديداً. "
                        "Verification code expired; request a new one.",
        "too_many_attempts": "محاولات كثيرة، اطلب رمزاً جديداً. "
                             "Too many attempts; request a new code.",
    }

    def post(self, request):
        serializer = VerifyEmailCodeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].strip().lower()
        code = serializer.validated_data["code"].strip()
        user = User.objects.filter(email__iexact=email).first()
        if user is None or user.email_verified:
            return _error("invalid_code", self._MESSAGES["invalid_code"])
        ok, error_code = verify_email_code(user, code)
        if not ok:
            record_audit(actor=user, action="EMAIL_VERIFICATION_FAILED",
                         target_type="User", target_id=user.pk,
                         metadata={"reason": error_code})
            return _error(error_code, self._MESSAGES[error_code])
        record_audit(actor=user, action="EMAIL_VERIFIED",
                     target_type="User", target_id=user.pk)
        login(request, user)  # rotates the session key
        record_audit(actor=user, action="LOGIN",
                     target_type="User", target_id=user.pk)
        if user.is_wholesale:
            record_audit(actor=user, action="WHOLESALE_LOGIN",
                         target_type="User", target_id=user.pk)
        return Response(ProfileSerializer(user).data)


class ResendEmailCodeView(APIView):
    """POST /auth/resend-email-code/ {email}.

    Always a generic 200 (no account enumeration). A fresh code is
    sent — invalidating previous ones — only when an inactive,
    unverified account exists and OTP is required.
    """

    serializer_class = ResendEmailCodeSerializer
    permission_classes = [AllowAny]
    throttle_classes = [AuthScopedRateThrottle]
    throttle_scope = "email_otp_resend"

    def post(self, request):
        email = str(request.data.get("email", "") or "").strip().lower()
        if email and otp_required():
            user = User.objects.filter(
                email__iexact=email, is_active=False,
                email_verified=False).first()
            if user is not None:
                issue_email_code(user)
                record_audit(
                    actor=user, action="EMAIL_VERIFICATION_CODE_SENT",
                    target_type="User", target_id=user.pk,
                    metadata={"resend": True})
        return Response({
            "detail": "إذا كان الحساب موجوداً وغير مؤكد، سيصلك رمز جديد. "
                      "If the account exists and is unverified, "
                      "a new code has been sent."})


class WholesaleApplyView(APIView):
    """POST /auth/wholesale/apply/ (alias .../reapply/).

    Authenticated existing account (retail or OWNER) applies for
    wholesale with shop name + phone. Role is kept; status becomes
    pending and pricing stays retail until owner/admin approval.
    """

    serializer_class = WholesaleApplySerializer
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = WholesaleApplySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            user = apply_for_wholesale(
                user=request.user,
                business_name=serializer.validated_data["business_name"],
                phone=serializer.validated_data["phone"],
            )
        except ValueError as exc:
            code = str(exc)
            messages = {
                "wholesale_pending": "طلب الجملة قيد المراجعة بالفعل. "
                                     "Wholesale request already pending.",
                "wholesale_already_approved":
                    "حساب الجملة معتمد بالفعل. "
                    "Wholesale account already approved.",
            }
            return _error(code, messages.get(code, code))
        record_audit(actor=user, action="WHOLESALE_APPLICATION_SUBMITTED",
                     target_type="User", target_id=user.pk,
                     metadata={"business_name": user.business_name})
        return Response(ProfileSerializer(user).data)
