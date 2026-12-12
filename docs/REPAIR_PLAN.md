# HARRAZ STORE — Repair Plan (2026-12-12)

Audited commit: `821371ab854f71ba1f5a488e337da010c6c81c8f` (main). Exact tree
reconstructed locally (422 files, blob-SHA verified) because the workspace copy
predated live. No deploy, no push (push to main auto-deploys), no production
data touched.

## Baseline (before changes)
- Frontend: `npm test` 69/69, typecheck exit 0, lint 0 errors/14 warnings.
- Backend: pytest 2 failures — (1) stale category test vs Ahmed's
  empty-categories-hidden rule, (2) secret-key boot test polluted by a local
  untracked `.env` (removed from work copy; not in repo tree).
  `manage.py check` clean, `makemigrations --check` clean.

## Ordered repairs
### P0
1. **Guest order persistence** — nullable `Order.user`, secure guest-checkout
   endpoint (server pricing, retail only, throttle, idempotency by
   phone+key, hashed lookup token), frontend uses it in API mode, no local
   fake-saved fallback. Acceptance: guest order row in DB, retry returns same
   order, WhatsApp message built from server totals.
2. **Stock availability mismatch** — catalog exposed no stock and imported
   products have no StockLevel, so authenticated checkout reservation always
   failed. `Product.track_stock` (default False = availability confirmed on
   order, honest UI), tracked products reserve atomically with row locks.
   Acceptance: untracked checkout succeeds, tracked oversell impossible.

### P1
3. Reservation expiry service + `expire_reservations` command (scheduling on
   Render still needs owner approval — not deployed).
4. Role ↔ `is_staff`/`is_superuser` sync (least privilege).
5. Remaining 50% COD collection completing `FULLY_PAID` via verified attempt.
6. Frontend: SKU search, variant display/selection, auth-unknown state
   (network failure ≠ anonymous), localized status labels, checkout
   price-revalidation note.

### P2/P3 (documented, not all implemented)
Django-admin service bypass, refund payout proof, shipment divergence,
payment-proof upload UI, pagination of full-catalog rendering, dependency
audit (offline), PG concurrency suite (no PG in VM), Brevo live mail,
governorate shipping rates (owner data — never invented), admin password
rotation (owner), SMTP/OTP enablement.

## Risks
- Migrations `catalog/0002`, `orders/0003` are additive only; deploy requires
  Ahmed approval + DB snapshot first.
- Guest endpoint abuse: throttled 10/hour/IP scope + phone validation;
  monitor after launch.
- Shipping fee unknown until owner enters rates: orders persist with
  `shipping_fee_known=False`, deposit provisional on known total.
