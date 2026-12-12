# HARRAZ STORE — Audit Report (2026-12-12)

Commit audited: `821371ab854f71ba1f5a488e337da010c6c81c8f`, branch main,
422 tracked files (exact tree reconstructed and blob-SHA verified locally).
Full evidence: workspace `audit-2026-12-12/reports/backend-findings.md`
(BE-01…BE-20) and `frontend-findings.md` (FE-01…FE-28); findings below are
the ones verified against the current tree. Several earlier findings were
already fixed live (wholesale approval+MOQ30 gating, IndexedDB cache with
wholesale stripped, accounts/OTP, security fixes 968604d) and are marked so.

## Confirmed findings

### AUD-01 Guest checkout not persisted
- Severity: CRITICAL · Confidence: CONFIRMED
- File: `backend/apps/orders/models.py:81` (`user` non-nullable),
  `backend/apps/orders/views.py` (IsAuthenticated checkout),
  `src/pages/store/CheckoutPage.tsx` guest branch (`createOrderIdempotent`
  local-only).
- Evidence/repro: guest checkout created a localStorage order + WhatsApp
  message; no DB row, no server price authority, no audit.
- Impact: lost orders, no deposit/inventory record. WhatsApp was the record.
- Fix: IMPLEMENTED locally (see REPAIR_CHANGELOG) + 13 regression tests.

### AUD-02 Availability ≠ reservable stock
- Severity: CRITICAL · Confidence: CONFIRMED
- File: `backend/apps/inventory/services.py` reserve, catalog serializer
  exposed no stock; imported 604 products have no StockLevel rows.
- Impact: authenticated checkout would fail "insufficient stock" for the
  whole imported catalogue; UI honestly said availability confirmed on order.
- Fix: IMPLEMENTED `Product.track_stock` opt-in reservation + honest
  availability serialization.

### AUD-03 Reservations never expire
- Severity: HIGH · Confidence: CONFIRMED
- Fix: IMPLEMENTED expiry service+command; scheduling not deployed.

### AUD-04 Role/flag divergence
- Severity: HIGH · Confidence: CONFIRMED (`assign_role` never synced
  `is_staff`/`is_superuser`; demoted owner kept Django-admin superuser).
- Fix: IMPLEMENTED sync in accounts model save.

### AUD-05 Remaining 50% uncollectable
- Severity: HIGH · Confidence: CONFIRMED (`FULLY_PAID` unreachable).
- Fix: IMPLEMENTED remaining COD collection via verified payment attempt.

### AUD-06 Frontend journey defects (current tree)
- Severity: HIGH/MEDIUM · Confidence: CONFIRMED
- SKU not searchable; variants dropped; getMe network failure treated as
  anonymous (silent wholesale downgrade); raw English status codes in ar UI;
  no checkout price-revalidation signal.
- Fix: IMPLEMENTED (frontend commit), 79/79 tests.

### AUD-07 Already fixed live, verified in current tree
- Wholesale price never sent to anonymous/retail/pending; approval + MOQ30
  server-side (`backend/apps/catalog/pricing.py:50`).
- IndexedDB catalog cache strips wholesale on write+read, 24h TTL, empty
  catalog never cached (`src/services/api/catalogCache.ts:36,66`).
- Login throttle NUM_PROXIES=2, schema/docs hidden, dummy mail until Brevo,
  upload validation, CORS/HSTS — security review 2026-12-12.
- Offers = highest discount per category; empty categories hidden;
  guest WhatsApp checkout UX (persistence was AUD-01).

### AUD-08 Remaining / unverified
- Severity: MEDIUM · Confidence: LIKELY/UNVERIFIED
- Django admin can bypass service invariants (restrict in follow-up).
- Refund completes without payout proof; shipment/order divergence.
- No customer payment-proof upload UI (WhatsApp screenshot + manual review).
- Full-catalog render unpaginated (553) — perf on low-end Android.
- Dependency audit not run (offline); PG concurrency tests not run (no PG).
- Brevo SMTP not configured: OTP/reset mail does not send yet.
- Governorate shipping rates not entered (owner data; never invented).
- Admin password rotation owed (owner action, secure flow only).
