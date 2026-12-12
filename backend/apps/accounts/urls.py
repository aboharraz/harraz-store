from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .admin_views import AdminUserViewSet
from .auth_views import (
    ChangePasswordView,
    DeactivateAccountView,
    EmailVerificationConfirmView,
    EmailVerificationRequestView,
    LoginView,
    LogoutView,
    MeView,
    PasswordResetConfirmView,
    PasswordResetRequestView,
    RegisterView,
    WholesaleLoginView,
    WholesaleRegisterView,
)

router = DefaultRouter()
router.register("admin/users", AdminUserViewSet, basename="admin-users")

urlpatterns = [
    path("auth/register/", RegisterView.as_view(), name="auth-register"),
    path("auth/login/", LoginView.as_view(), name="auth-login"),
    path("auth/wholesale/register/", WholesaleRegisterView.as_view(), name="auth-wholesale-register"),
    path("auth/wholesale/login/", WholesaleLoginView.as_view(), name="auth-wholesale-login"),
    path("auth/logout/", LogoutView.as_view(), name="auth-logout"),
    path("auth/me/", MeView.as_view(), name="auth-me"),
    path("auth/change-password/", ChangePasswordView.as_view(), name="auth-change-password"),
    path("auth/password-reset/", PasswordResetRequestView.as_view(), name="auth-password-reset"),
    path("auth/password-reset/confirm/", PasswordResetConfirmView.as_view(), name="auth-password-reset-confirm"),
    path("auth/verify-email/", EmailVerificationRequestView.as_view(), name="auth-verify-email-request"),
    path("auth/verify-email/confirm/", EmailVerificationConfirmView.as_view(), name="auth-verify-email-confirm"),
    path("auth/deactivate/", DeactivateAccountView.as_view(), name="auth-deactivate"),
    path("", include(router.urls)),
]
