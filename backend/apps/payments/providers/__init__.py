"""External payment provider adapters.

Business code talks to PaymentAttempt / PaymentTransaction only (see
apps/payments/services.py). Each real provider plugs in here as an
adapter + signature verifier, with credentials from the environment —
exactly the extension point documented in services.py. Adapters must
never fabricate provider references: when a provider is not
configured, every entry point raises its NotConfigured error.
"""
