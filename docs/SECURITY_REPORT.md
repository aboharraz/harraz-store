# HARRAZ STORE — Security Report (2026-12-12)

## Threat model
Anonymous internet shoppers, registered retail, pending/approved wholesale,
staff/admin/owner. Assets: wholesale/cost pricing, customer PII, orders,
deposit evidence, admin control. Surfaces: Vercel frontend, Render Django
API, Neon Postgres, WhatsApp hand-off, DB-backed media.

## Verified controls (current tree 821371a + local repairs)
- Wholesale price absent from JSON for anonymous/retail/pending; approval +
  MOQ30 enforced server-side; cost price never serialized publicly.
- Session auth + CSRF, SameSite=None+Secure cross-origin, HSTS, nosniff,
  frame DENY, CORS allowlist, schema/docs 403 public.
- Throttles: login 5/min, register 10/h, wholesale register 5/h, OTP
  verify/resend scoped, checkout 30/h, NEW guest checkout 10/h; NUM_PROXIES=2
  (XFF spoofing fix). Two-network live throttle test still owed.
- Passwords: PBKDF2, min 12 in production, common/numeric/similar validators;
  OTP 6-digit hashed, 10-min expiry, 5 attempts, resend throttle.
- Server-authoritative pricing/deposit/MOQ; client totals never trusted;
  idempotency keys (user+key, NEW phone+key for guests); guest lookup token
  stored hashed only.
- Media: extension allowlist content-type, size/dimension caps, receipts
  404 publicly, traversal blocked.
- Cache: wholesale price stripped from IndexedDB cache write+read; SW never
  caches API/account/checkout.
- Payments: no client-claimed success; manual proof review; Fawry
  unavailable, never simulated; deposit 50% server-computed.

## Residual risks
- Django admin direct edits bypass services/audit (MEDIUM).
- No CSP from Django (LOW); SameSite=None defensive note (MEDIUM).
- Email enumeration at registration (LOW); no distributed lockout (LOW).
- Dependency audit (pip-audit/npm audit) not run — offline.
- Brevo not configured: reset/OTP mail dummy until owner sets env.
- Admin password rotation owed by owner (secure flow, never chat).
- No claim of zero unknown vulnerabilities is made.
