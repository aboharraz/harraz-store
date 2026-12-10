# HARRAZ STORE — Project Architecture (Phase 01)

## Shape
Modular monolith. One Django 5.2 LTS project, PostgreSQL, DRF.
No microservices, Redis, Celery, or Kubernetes at this stage.

## Layout
```
config/
  settings/
    base.py          Shared settings; secrets only from the environment
    development.py   Local only; DEBUG on; insecure fallback key for local boot
    production.py    Fail-closed: requires SECRET_KEY + explicit ALLOWED_HOSTS
    test.py          Isolated in-memory SQLite for the test suite
  urls.py            admin/ + api/v1/
  asgi.py / wsgi.py
apps/
  core/      TimeStampedModel, health endpoint, DRF error envelope, log redaction
  accounts/  Custom User (email identity), roles, permissions, role services
  audit/     Append-only AuditLog + sanitizing record_audit() service
tests/
  accounts/  User model + role-escalation tests
  security/  Permission classes + settings safety tests
  core/      Health endpoint + audit tests
docs/
```

## Prepared, NOT implemented (roadmap only)
catalog (Phase 04), inventory (05), customers & wholesale approval
workflows (06), orders & checkout (07), payments (08), shipping (09),
owner dashboard & analytics (10), deployment hardening (11).
No endpoints, models, or fake data exist for these modules.

## Decisions
- AUTH_USER_MODEL = "accounts.User" set before the first migration
  (greenfield: migrations 0001 are the initial migrations).
- Email is the single identity field; `username` is removed.
- Role changes exist only in apps/accounts/services.py, server-side.
- DRF defaults: authenticated, session auth, throttled, paginated.
- CORS is not enabled (same-origin API). Never enable a wildcard later;
  add an explicit origin allow-list if a separate frontend origin appears.

## Backend completion (Phases 02–11)
Apps added on the same modular monolith: catalog (products,
variants, images, specifications, separate UsedIPhone), inventory
(stock levels + movement ledger + atomic services), customers
(profiles, Egyptian addresses, wholesale applications), orders
(cart, idempotent checkout, lifecycle), payments (COD + mock
provider webhooks, refunds), shipping (governorates/cities seeded,
owner-configured rates, shipments), analytics (owner-only
selectors). Business logic lives in each app's services/selectors;
views stay thin. Cross-app calls go through services
(orders→inventory/payments, customers→accounts), never through
another app's views.
