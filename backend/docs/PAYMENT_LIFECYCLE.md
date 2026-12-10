# Payment Lifecycle

Methods: COD (real business method) and MOCK_CARD (testing only —
a mock provider that exists to exercise the webhook pipeline; it is
not a payment channel and must never be presented to customers).

Attempts: an order gets a PaymentAttempt at checkout (COD, PENDING).
An attempt becomes CONFIRMED only by:
- COD: a staff member recording actual cash collection, allowed
  only when the order is DELIVERED (`collect-cod`), which writes a
  SUCCESS CHARGE transaction; or
- Mock provider: an HMAC-SHA256 signature-verified webhook
  (`X-Signature` header, secret from `MOCK_WEBHOOK_SECRET`).

Webhooks: `(provider, event_id)` is unique — replays are
acknowledged (200, `{"status": "duplicate"}`) and never processed
twice; transactions are additionally unique per
(attempt, type, provider_transaction_id). Invalid signatures get
401 before any state change. Payloads are sanitized before storage;
raw card data is never accepted or stored (the contract carries
ids and statuses only).

Refunds: request (customer for own order, or staff) → process
(OWNER/ADMINISTRATOR only). A refund can never exceed the order's
confirmed paid total minus completed refunds; completing writes a
SUCCESS REFUND transaction. For COD, completion represents the
manual cash refund the business performed. Reconciliation is
`confirmed_paid_total(order)` = charges − refunds over SUCCESS
transactions, used by analytics' collected revenue.

Real providers (Paymob/Fawry/etc.): NOT integrated. Integration
requires provider contracts, merchant onboarding/KYC, credentials
in the environment, and a new webhook adapter + signature verifier
following the mock adapter's pattern. Nothing about a real provider
is claimed anywhere in this codebase.
