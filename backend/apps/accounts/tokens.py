"""Email verification tokens.

Reuses Django's signed, time-limited token machinery with a separate
salt and a hash value that includes the current verification state,
so a token dies as soon as the address is verified or the account's
credentials change.
"""
from django.contrib.auth.tokens import PasswordResetTokenGenerator


class EmailVerificationTokenGenerator(PasswordResetTokenGenerator):
    key_salt = "harraz.accounts.email-verification"

    def _make_hash_value(self, user, timestamp):
        return f"{user.pk}{timestamp}{user.email}{user.email_verified}{user.password}"


email_verification_token = EmailVerificationTokenGenerator()
