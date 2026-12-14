# Security fixes 2026-12-14 (16 findings)

| # | Finding | Change |
|---|---|---|
| 1 | Django admin edits money/orders | Payments and orders models are view-only in /admin (`ReadOnlyAdmin`). |
| 2 | Concurrent double refund | `process_refund` and `request_refund` lock the order row (`select_for_update`). |
| 3 | Negative/zero refund | Serializer `min_value=0.01`, service checks, DB CheckConstraints (migration `0003_money_constraints`). |
| 4 | Guest stock hoarding | See defaults below. |
| 5 | STAFF could mark FULLY_PAID | `AdminOrderCollectedView` is OWNER/ADMINISTRATOR only. |
| 6 | OWNER password reset each deploy | Only reset when `DJANGO_SUPERUSER_RESET_PASSWORD=1`. Rotate the owner password once. |
| 7 | Pending refunds ignored | `request_refund` counts REQUESTED/APPROVED refunds. |
| 8 | STAFF edits shipping/areas | Writes are OWNER/ADMINISTRATOR only. STAFF can still read the area list. |
| 9 | Disabled account re-enabled by email code | Code no longer activates an inactive account that has logged in before. |
| 10 | SameSite=None | Lax by default. Set `DJANGO_COOKIE_SAMESITE=None` only if the browser calls the Render URL directly. |
| 11 | Schema/docs open to STAFF | OWNER only. |
| 12 | 500 on odd input | Bad `from`/`to` date -> 400. Webhook payload/attempt_id validated -> 400. |
| 13 | Full session scan | Only unexpired sessions are scanned. |
| 14 | PII in wa.me link | Link carries ref, first name, items, totals, deposit info, governorate/area. No phone, street address or notes (they stay in the saved order). |
| 15 | low_stock pagination | Filter is now a DB queryset. |
| 16 | No audit/CI | `.github/workflows/ci.yml` (tests, lint, typecheck, pip-audit, npm audit) and Dependabot. |

## Defaults chosen for the three decisions (change in env/settings)
- Finding 4: `GUEST_RESERVATION_EXPIRY_HOURS=12` (account orders stay 48),
  `GUEST_MAX_OPEN_ORDERS_PER_PHONE=2`, `GUEST_MAX_UNITS_PER_LINE=10`,
  `GUEST_MAX_UNITS_PER_ORDER=20`. Per-IP limit is the existing
  `guest_checkout` throttle (10/hour). Release path: `python manage.py
  expire_reservations` (idempotent). It runs on every deploy in
  `startCommand`; a commented cron block in `render.yaml` runs it every
  30 minutes (Render cron is paid).
- Finding 10: SameSite=Lax.
- Finding 14: minimal wa.me message as above.

## Before deploying
Migration 0003 adds CHECK constraints. If old data has a refund with
amount <= 0 it will fail. Check first:
`Refund.objects.filter(amount__lte=0).count()`.

## Follow-up from the merge review (2026-12-14)

- Guest caps (finding 4) now answer with a machine-readable 400:
  `{"error": {"code": "guest_limit", "message": ..., "details": {"limit":
  "units_per_line" | "units_per_order" | "open_orders"}}}`. The storefront
  maps that code to Arabic/English copy that says what to do (sign in,
  contact the store, finish open orders). Before this, the global error
  handler flattened the refusal to "Request could not be processed." and
  the checkout page showed "check the fields", so a guest over the cap
  could only retry an order that could never succeed.
- The admin console hides the controls whose writes are now OWNER /
  ADMINISTRATOR only (collected amount, shipping fee, delivery areas), so
  a STAFF account sees the numbers read-only instead of a Save that 403s.
- `.github/workflows/ci.yml` is now in the branch (it could not be pushed
  through the GitHub App, which has no workflows permission).
