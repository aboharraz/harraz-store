# HARRAZ STORE — Repair Changelog (2026-12-12, local only, NOT deployed)

Base: `821371ab854f71ba1f5a488e337da010c6c81c8f`.
Local commits: `cd72eef` frontend repair, `524500a` backend repair.
47 files changed, +1531/−141 lines. Push = deploy, so nothing was pushed;
Ahmed approval required before publishing.

## Backend (19 files)
- `backend/apps/orders/models.py` + migration `0003`: nullable user,
  guest lookup token hash, shipping_fee_known, guest idempotency constraint.
- `backend/apps/orders/services.py`: persistent guest checkout service,
  idempotency race handling, reservation expiry, tracked-stock-only reserve.
- `backend/apps/orders/views.py`/`urls.py`/`serializers.py`: guest-checkout
  endpoint (throttled, validated, retail-only pricing), token tracking.
- `backend/apps/catalog/models.py` + migration `0002`: `track_stock`.
- `backend/apps/catalog/serializers.py`/`views.py`: honest availability.
- `backend/apps/inventory/services.py`: reserve/commit/release only tracked.
- `backend/apps/accounts/models.py`: role ↔ is_staff/is_superuser sync.
- `backend/apps/payments/services.py`: remaining-balance COD collection.
- `backend/apps/orders/management/commands/expire_reservations.py`: new.
- `backend/config/settings/base.py`: guest_checkout throttle rate.
- Tests: `backend/tests/orders/test_guest_checkout_repair.py` (13 new),
  stale category test corrected to Ahmed's empty-category rule.

## Frontend (28 files)
- `src/pages/store/CheckoutPage.tsx` + `src/services/api/ordersApi.ts`:
  guest checkout via API, server totals in WhatsApp message, honest errors,
  no local fake-saved fallback in API mode, price-revalidation note.
- `src/domain/search/search.ts`: SKU search.
- `src/pages/store/ProductDetailsPage.tsx`: variant display/selection.
- `src/context/AuthContext.tsx`: auth-unknown on network failure.
- `src/domain/orders/statusLabels.ts` + tracking/notifications/account:
  localized status/deposit labels ar/en.
- `tests/guest-checkout.test.mjs`: 10 new tests (79/79 total).
- Supporting: cart validation, attempt identity, pricing, catalog cache,
  header/admin-login/protected-route auth-unknown handling, locales.
