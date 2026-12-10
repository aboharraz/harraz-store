# Known Limitations (honest list)

1. **PostgreSQL was not executed in the build environment.**
   All automated tests ran on the isolated SQLite test settings.
   PostgreSQL-specific behaviour (row locking strength, constraint
   error shapes) must be re-verified on the target with the
   commands in DATABASE_SETUP.md. SQLite success is NOT claimed
   as PostgreSQL proof.
2. **No real payment provider is integrated.** COD is real
   (manual collection workflow). The card path is a MOCK provider
   for testing the webhook pipeline. Paymob/Fawry/Vodafone Cash
   require contracts, KYC, credentials, and a provider adapter.
3. **No real carrier integration.** Shipment carrier/tracking
   fields are staff-recorded. No tracking data is generated.
4. **Email delivery** uses the console backend by default; reset
   and verification flows are implemented and tested with the
   in-memory test backend, but a real SMTP service must be
   configured and verified for production.
5. **Profit analytics** use CURRENT catalog cost prices (not
   order-time snapshots) and cover only items with cost data;
   see ANALYTICS_DEFINITIONS.md.
6. **Brute-force protection** is throttle-based (per-scope DRF
   rates) plus audit logging. There is no CAPTCHA and no
   account-lockout counter; consider django-axes or an edge
   rate limiter for production if threat models require it.
7. **Promotions/coupons** from the frontend specification are not
   implemented in the backend (no discount engine); compare_at_price
   is display-only. Orders carry no discount field.
8. **OpenAPI schema** is generated and complete in paths and
   operations; a few plain-APIView endpoints have generic request
   schemas in the generated file (documented in
   API_DOCUMENTATION.md with exact payloads in the integration
   guide and tests).
9. **Not deployed anywhere.** No production-readiness claim.
10. Used-iPhone units are managed as inventory-by-listing (status
    AVAILABLE/RESERVED/SOLD) and are not part of cart/checkout;
    selling one is a staff workflow (mark SOLD). Online checkout
    for used iPhones is a future phase decision.
