"""Account lifecycle API (Phase 02).

Session authentication is the primary strategy (CSRF-protected,
server-side sessions). Login rotates the session key; password
change invalidates every OTHER session of the account; deactivation
ends the current session. Sensitive actions are audit-logged.
Password reset and email verification responses never reveal whether
an account exists.
"""
import logging
import time

from django.conf import settings
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.contrib.sessions.models import Session
from django.core.mail import send_mail
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import status
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from apps.core.throttling import AuthScopedRateThrottle
from rest_framework.views import APIView

from apps.audit.models import AuditResult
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
    WhatsAppResetConfirmSerializer,
    WhatsAppResetRequestSerializer,
    WhatsAppResetVerifySerializer,
    WholesaleApplySerializer,
    WholesaleRegisterSerializer,
)
from .email_otp import (
    issue_email_code,
    mark_code_issued,
    otp_required,
    remaining_attempts,
    resend_cooldown_remaining,
    resend_cooldown_seconds,
    verify_email_code,
)
from . import password_reset, whatsapp
from .lockout import clear_failures, lockout_seconds, register_failure
from .models import User, WholesaleStatus
from .services import apply_for_wholesale
from .tokens import email_verification_token


logger = logging.getLogger(__name__)


def _error(code, message, status_code=status.HTTP_400_BAD_REQUEST,
           *, details=None, retry_after=None):
    response = Response(
        {"error": {"code": code, "message": message,
                   "details": details or {}}},
        status=status_code,
    )
    if retry_after is not None:
        response["Retry-After"] = str(int(retry_after))
    return response


# Shown when the password-guessing lockout is active. Deliberately the
# same text whether or not the account exists (see apps.accounts.lockout).
_LOCKED_MESSAGE = (
    "محاولات دخول كثيرة على الحساب ده. جرّب تاني بعد شوية، أو استخدم "
    "«نسيت كلمة المرور». Too many failed sign-in attempts on this "
    "account. Try again shortly, or reset your password."
)


def _locked_response(seconds):
    return _error(
        "account_locked", _LOCKED_MESSAGE,
        status.HTTP_429_TOO_MANY_REQUESTS,
        details={"retry_after": int(seconds)}, retry_after=seconds,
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
    """Delete every live session of this user except the current one.

    Returns the number of sessions revoked. Expired rows are skipped
    (they are dead already) and the queryset is streamed, so the scan
    stays proportional to live sessions rather than the whole table.
    """
    revoked = 0
    live = Session.objects.filter(expire_date__gt=timezone.now())
    for session in live.iterator():
        try:
            data = session.get_decoded()
        except Exception:  # corrupt/undecodable row: drop it
            session.delete()
            continue
        if str(data.get("_auth_user_id")) != str(user.pk):
            continue
        if session.session_key == current_session_key:
            continue
        session.delete()
        revoked += 1
    return revoked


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
        password = serializer.validated_data["password"]
        locked = lockout_seconds(email, request)
        if locked:
            return _locked_response(locked)
        user = authenticate(request, username=email, password=password)
        if user is None or not user.is_active:
            if _unverified_user(email, password) is not None:
                # The password was RIGHT: this is not a guessing attempt,
                # so it neither counts towards the lockout nor clears it
                # silently for an attacker.
                clear_failures(email, request)
                return _error(
                    "email_not_verified",
                    "يجب تأكيد البريد الإلكتروني أولاً. "
                    "Please verify your email first.")
            record_audit(action="LOGIN_FAILED", target_type="User",
                         metadata={"email_domain": email.partition("@")[2]})
            wait = register_failure(email, request)
            if wait:
                record_audit(action="LOGIN_LOCKED", target_type="User",
                             metadata={"retry_after": wait})
                return _locked_response(wait)
            return Response(
                {"error": {"code": "invalid_credentials",
                           "message": "Invalid email or password.", "details": {}}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        clear_failures(email, request)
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
        password = serializer.validated_data["password"]
        locked = lockout_seconds(email, request)
        if locked:
            return _locked_response(locked)
        user = authenticate(request, username=email, password=password)
        is_applicant = bool(
            user is not None and (
                user.wholesale_status != WholesaleStatus.NONE
                or user.is_wholesale))
        if user is None or not user.is_active or not is_applicant:
            unverified = _unverified_user(email, password)
            if unverified is not None and (
                    unverified.wholesale_status != WholesaleStatus.NONE):
                clear_failures(email, request)
                return _error(
                    "email_not_verified",
                    "يجب تأكيد البريد الإلكتروني أولاً. "
                    "Please verify your email first.")
            if user is not None:
                # Valid credentials, wrong door (retail-only account):
                # the password was correct, so this is not a guess.
                clear_failures(email, request)
            record_audit(action="WHOLESALE_LOGIN_FAILED",
                         target_type="User",
                         metadata={"email_domain": email.partition("@")[2]})
            wait = 0 if user is not None else register_failure(email, request)
            if wait:
                record_audit(action="WHOLESALE_LOGIN_LOCKED", target_type="User",
                             metadata={"retry_after": wait})
                return _locked_response(wait)
            return Response(
                {"error": {"code": "invalid_credentials",
                           "message": "Invalid email or password.", "details": {}}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        clear_failures(email, request)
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


class LogoutEverywhereView(APIView):
    """POST /auth/logout-everywhere/ — sign out of every OTHER session.

    The browser that asks stays signed in (the user is holding it), every
    other session of the account is revoked, and the action is audit
    logged. Password change and password reset already revoke the other
    sessions; this is the explicit control the account page exposes.
    """

    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        revoked = _invalidate_other_sessions(
            user, request.session.session_key)
        record_audit(actor=user, action="SESSIONS_REVOKED",
                     target_type="User", target_id=user.pk,
                     metadata={"revoked": revoked})
        return Response({"detail": "Other sessions signed out.",
                         "revoked": revoked})


@method_decorator(ensure_csrf_cookie, name="dispatch")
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
        # Honesty (parked channel): when no real mail backend is
        # configured, say so for EVERY caller instead of a fake
        # "sent" 204. This reveals channel status only, never
        # whether the account exists.
        backend = str(getattr(settings, "EMAIL_BACKEND", ""))
        if backend.endswith(("dummy.EmailBackend",
                             "console.EmailBackend")) and not settings.DEBUG:
            return _error(
                "email_unavailable",
                "إعادة التعيين بالبريد مش متاحة دلوقتي. تواصل مع "
                "المتجر على واتساب. Email reset is not available "
                "right now; contact the store on WhatsApp.",
                status.HTTP_503_SERVICE_UNAVAILABLE)
        email = serializer.validated_data["email"].strip().lower()
        user = User.objects.filter(email=email, is_active=True).first()
        if user is not None:
            token = default_token_generator.make_token(user)
            uid = _uid(user)
            base = str(getattr(settings, "FRONTEND_BASE_URL", "") or "").rstrip("/")
            link = (f"{base}/reset-password?uid={uid}&token={token}"
                    if base else "")
            days = max(1, int(getattr(settings, "PASSWORD_RESET_TIMEOUT", 259200)) // 86400)
            lines = [
                "مرحباً،",
                "وصلنا طلب لإعادة تعيين كلمة المرور على HARRAZ STORE.",
                "",
                f"رمز إعادة التعيين: uid={uid} token={token}",
            ]
            if link:
                lines += ["", "أو افتح الرابط ده على الموقع:", link]
            lines += [
                "",
                f"الرمز صالح لمدة {days} أيام وممكن يستخدم مرة واحدة بس.",
                "لو انت مش اللي طلبت إعادة التعيين، تجاهل الرسالة دي — "
                "كلمة مرورك مش هتتغير.",
                "",
                "---",
                "Hello,",
                "We received a request to reset the password of your "
                "HARRAZ STORE account.",
            ]
            if link:
                lines += ["", "Open this link to choose a new password:", link]
            lines += [
                "",
                f"The link is valid for {days} days and can be used once.",
                "If you did not ask for this, ignore this email — your "
                "password stays unchanged.",
            ]
            send_mail(
                subject="HARRAZ STORE — إعادة تعيين كلمة المرور / Password reset",
                message="\n".join(lines),
                from_email=None, recipient_list=[user.email],
                fail_silently=True,
            )
            record_audit(action="PASSWORD_RESET_REQUESTED", target_type="User",
                         target_id=user.pk)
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
            return _error(
                error_code, self._MESSAGES[error_code],
                details={"attempts_remaining": remaining_attempts(user)})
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

    2026-12-14: the 60-second resend cooldown is enforced HERE, not only
    in the browser. The cooldown is started for every submitted address,
    whether or not an account exists, so the returned ``retry_after`` is
    identical either way and cannot be used to discover accounts.
    """

    serializer_class = ResendEmailCodeSerializer
    permission_classes = [AllowAny]
    throttle_classes = [AuthScopedRateThrottle]
    throttle_scope = "email_otp_resend"

    def post(self, request):
        serializer = ResendEmailCodeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].strip().lower()
        retry_after = resend_cooldown_remaining(email)
        if retry_after == 0:
            if otp_required():
                user = User.objects.filter(
                    email__iexact=email, is_active=False,
                    email_verified=False).first()
                if user is not None:
                    issue_email_code(user)
                    record_audit(
                        actor=user, action="EMAIL_VERIFICATION_CODE_SENT",
                        target_type="User", target_id=user.pk,
                        metadata={"resend": True})
            # Start the cooldown even when nothing was sent (uniform answer).
            mark_code_issued(email)
            retry_after = resend_cooldown_seconds()
        return Response({
            "detail": "إذا كان الحساب موجوداً وغير مؤكد، سيصلك رمز جديد. "
                      "If the account exists and is unverified, "
                      "a new code has been sent.",
            "retry_after": retry_after,
        })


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


# ---------------------------------------------------------------------------
# Password reset over WhatsApp (2026-12-14)
#
# WhatsApp is the PRIMARY recovery path because the store already runs on
# WhatsApp; the emailed link in PasswordResetRequestView stays as the
# fallback for an account whose phone number is lost.
#
# Every answer in this flow is built so it cannot reveal whether an
# account exists: the request step answers the same body and (thanks to
# _pad_response) takes the same time for a known and an unknown number,
# the code step answers invalid_code for both, and a channel problem
# answers 503 for everyone.
# ---------------------------------------------------------------------------

_WA_RESET_SENT_MESSAGE = (
    "لو الرقم ده مسجل عندنا هتوصلك رسالة واتساب فيها كود إعادة التعيين. "
    "If the number is registered, a WhatsApp code is on its way."
)
_WA_UNAVAILABLE_MESSAGE = (
    "إعادة التعيين بالواتساب مش متاحة دلوقتي. استخدم رابط البريد "
    "الإلكتروني. WhatsApp reset is not available right now; use the "
    "email reset link instead."
)
_WA_DELIVERY_MESSAGE = (
    "تعذّر إرسال كود الواتساب دلوقتي. جرّب تاني بعد شوية، أو استخدم "
    "رابط البريد الإلكتروني. The WhatsApp code could not be sent right "
    "now. Try again shortly, or use the email reset link."
)
_WA_CODE_MESSAGES = {
    "invalid_code": "كود إعادة التعيين غير صحيح. Invalid reset code.",
    "expired_code": "انتهت صلاحية الكود، اطلب كود جديد. "
                    "The code expired; request a new one.",
    "too_many_attempts": "محاولات كثيرة على الكود ده، اطلب كود جديد. "
                         "Too many attempts on this code; request a new one.",
}
_WA_TOKEN_MESSAGES = {
    "invalid_token": "الطلب غير صالح. اطلب كود إعادة تعيين جديد. "
                     "This request is not valid. Start the reset again.",
    "expired_token": "انتهت صلاحية الطلب. اطلب كود إعادة تعيين جديد. "
                     "This request expired. Start the reset again.",
    "used_token": "الطلب ده استُخدم قبل كده. اطلب كود إعادة تعيين جديد. "
                  "This request was already used. Start the reset again.",
}


def _pad_response(started_at: float) -> None:
    """Keep the request step's timing uniform (anti-enumeration).

    A registered number waits for the WhatsApp call; an unknown number
    does not. Padding to a fixed floor makes both answer at the same
    speed, so the clock cannot be used to test which numbers exist.
    """
    floor_ms = 0
    try:
        floor_ms = max(0, int(getattr(
            settings, "WHATSAPP_RESET_RESPONSE_FLOOR_MS", 300)))
    except (TypeError, ValueError):
        floor_ms = 300
    if floor_ms <= 0:
        return
    remaining = (floor_ms / 1000.0) - (time.monotonic() - started_at)
    if remaining > 0:
        time.sleep(remaining)


class WhatsAppResetRequestView(APIView):
    """POST /auth/password-reset/whatsapp/ {phone}.

    Sends a 6-digit code over WhatsApp when exactly one active account
    owns that number. The response is identical either way, and a channel
    that is off (or a Meta sender-side failure) answers 503 for every
    caller BEFORE the lookup, so the clear error is not an oracle.
    """

    serializer_class = WhatsAppResetRequestSerializer
    permission_classes = [AllowAny]
    throttle_classes = [AuthScopedRateThrottle]
    throttle_scope = "password_reset_whatsapp"

    def post(self, request):
        started = time.monotonic()
        serializer = WhatsAppResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        phone = serializer.validated_data["phone"]

        # 1) Channel health, identical for every caller.
        if password_reset.channel_down() or not whatsapp.configured():
            record_audit(action="PASSWORD_RESET_CODE_REQUESTED",
                         target_type="User", result=AuditResult.FAILURE,
                         metadata={"channel": "whatsapp",
                                   "reason": "channel_unavailable"})
            return _error("whatsapp_unavailable", _WA_UNAVAILABLE_MESSAGE,
                          status.HTTP_503_SERVICE_UNAVAILABLE)

        # 2) Cooldown / daily cap for this number (uniform: it is marked
        #    for unknown numbers too, see password_reset.mark_send).
        retry_after = password_reset.send_cooldown_remaining(phone)
        if retry_after == 0 and password_reset.daily_cap_reached(phone):
            retry_after = 60 * 60
        if retry_after == 0:
            user, ambiguous = password_reset.find_user_by_phone(phone)
            if ambiguous:
                logger.warning(
                    "Password reset skipped: more than one active account "
                    "shares this phone number")
            if user is not None:
                code = password_reset.issue_code(user)
                try:
                    whatsapp.send_reset_code(phone, code)
                except whatsapp.WhatsAppDeliveryError as exc:
                    record_audit(
                        actor=user, action="PASSWORD_RESET_CODE_REQUESTED",
                        target_type="User", target_id=user.pk,
                        result=AuditResult.FAILURE,
                        metadata={"channel": "whatsapp",
                                  "reason": "delivery_failed",
                                  "meta_code": exc.meta_code})
                    password_reset.mark_send(phone)
                    if exc.configuration:
                        # Sender-side problem: every send will fail, so
                        # fail closed for everyone with a clear error.
                        password_reset.trip_channel_down()
                        return _error(
                            "whatsapp_unavailable", _WA_UNAVAILABLE_MESSAGE,
                            status.HTTP_503_SERVICE_UNAVAILABLE)
                    # Recipient-side problem: stay generic (no oracle).
                    return Response({"detail": _WA_RESET_SENT_MESSAGE,
                                     "retry_after": password_reset
                                     .resend_cooldown_seconds() or 60})
                record_audit(actor=user, action="PASSWORD_RESET_CODE_SENT",
                             target_type="User", target_id=user.pk,
                             metadata={"channel": "whatsapp"})
            # Uniform: start the cooldown even when nothing was sent.
            password_reset.mark_send(phone)
            retry_after = password_reset.resend_cooldown_seconds() or 60
        _pad_response(started)
        return Response({"detail": _WA_RESET_SENT_MESSAGE,
                         "retry_after": retry_after})


class WhatsAppResetVerifyView(APIView):
    """POST /auth/password-reset/whatsapp/verify/ {phone, code}.

    Success burns the code and returns the single-use reset token bound
    to that account. An unknown number and a wrong code answer the same
    way, so this endpoint cannot enumerate accounts either.
    """

    serializer_class = WhatsAppResetVerifySerializer
    permission_classes = [AllowAny]
    throttle_classes = [AuthScopedRateThrottle]
    throttle_scope = "password_reset_whatsapp_verify"

    def post(self, request):
        serializer = WhatsAppResetVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        phone = serializer.validated_data["phone"]
        code = serializer.validated_data["code"].strip()
        user, _ambiguous = password_reset.find_user_by_phone(phone)
        if user is None:
            # Mirror a real wrong-code answer exactly (same code, same
            # attempts countdown), otherwise the difference reveals which
            # numbers have accounts.
            left = password_reset.note_unmatched_attempt(phone)
            reason = "too_many_attempts" if left == 0 else "invalid_code"
            record_audit(action="PASSWORD_RESET_CODE_FAILED",
                         target_type="User", result=AuditResult.FAILURE,
                         metadata={"channel": "whatsapp", "reason": reason,
                                   "known_number": False})
            return _error(reason, _WA_CODE_MESSAGES[reason],
                          details={"attempts_remaining": left})
        ok, error_code, token = password_reset.verify_code(user, code)
        if not ok:
            record_audit(actor=user, action="PASSWORD_RESET_CODE_FAILED",
                         target_type="User", target_id=user.pk,
                         result=AuditResult.FAILURE,
                         metadata={"channel": "whatsapp",
                                   "reason": error_code})
            return _error(
                error_code, _WA_CODE_MESSAGES[error_code],
                details={"attempts_remaining":
                         password_reset.remaining_attempts(user)})
        record_audit(actor=user, action="PASSWORD_RESET_CODE_VERIFIED",
                     target_type="User", target_id=user.pk,
                     metadata={"channel": "whatsapp"})
        return Response({
            "reset_token": token,
            "expires_in": int(password_reset.token_ttl().total_seconds()),
        })


class WhatsAppResetConfirmView(APIView):
    """POST /auth/password-reset/whatsapp/confirm/ {reset_token, new_password}.

    Sets the new password, spends the token in the same transaction, and
    revokes every other session of the account. The token is bound to the
    account row, so it can only ever change that one account's password.
    """

    serializer_class = WhatsAppResetConfirmSerializer
    permission_classes = [AllowAny]
    throttle_classes = [AuthScopedRateThrottle]
    throttle_scope = "password_reset"

    def post(self, request):
        serializer = WhatsAppResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        token = serializer.validated_data["reset_token"].strip()
        new_password = serializer.validated_data["new_password"]
        with transaction.atomic():
            record, error_code = password_reset.consume_token(token)
            if record is None:
                record_audit(action="PASSWORD_RESET_TOKEN_FAILED",
                             target_type="User", result=AuditResult.FAILURE,
                             metadata={"channel": "whatsapp",
                                       "reason": error_code})
                return _error(error_code, _WA_TOKEN_MESSAGES[error_code])
            user = record.user
            try:
                # Same policy as every other password field, with the real
                # user so the similarity validator compares against it.
                validate_password(new_password, user=user)
            except DjangoValidationError as exc:
                # Token stays live: the customer retries with a stronger
                # password inside the token's TTL.
                raise DRFValidationError(
                    {"new_password": exc.messages}) from None
            user.set_password(new_password)
            user.save(update_fields=["password", "updated_at"])
            record.consumed_at = timezone.now()
            record.save(update_fields=["consumed_at"])
            revoked = _invalidate_other_sessions(user,
                                                 current_session_key=None)
        # A successful reset also clears any password-guessing lockout.
        clear_failures(user.email, request)
        record_audit(actor=user, action="PASSWORD_RESET",
                     target_type="User", target_id=user.pk,
                     metadata={"channel": "whatsapp"})
        record_audit(actor=user, action="SESSIONS_REVOKED",
                     target_type="User", target_id=user.pk,
                     metadata={"revoked": revoked})
        return Response(status=status.HTTP_204_NO_CONTENT)
