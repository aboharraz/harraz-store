# API Documentation

Base URL: `/api/v1/` — versioning is a fixed URL prefix (`v1`).
Machine-readable contract: `docs/openapi.yaml` (OpenAPI 3.0.3,
generated with drf-spectacular; regenerate with
`python manage.py spectacular --file docs/openapi.yaml`).
Interactive docs when running: `/api/docs/` (Swagger UI), schema at
`/api/schema/`.

## Authentication
Session authentication (cookie). Login via `POST /auth/login/`
rotates the session; unsafe methods require the `X-CSRFToken`
header from the `csrftoken` cookie. All endpoints default to
authenticated except: health, registration, login, password reset,
email verification confirm, catalog reads, governorates/cities,
shipping-rate reads, and the signature-verified mock webhook.

## Errors
All DRF errors use the envelope:
```json
{"error": {"code": "validation_error", "message": "…", "details": {…}}}
```

## Pagination
List endpoints use page-number pagination, page size 20
(`?page=2`), response `{count, next, previous, results}` —
except governorates/cities, which return full lists.

## Endpoint catalog (grouped)
- Health: `GET /health/`
- Auth: `POST /auth/register/`, `POST /auth/login/`,
  `POST /auth/logout/`, `GET|PATCH /auth/me/`,
  `POST /auth/change-password/`, `POST /auth/password-reset/`,
  `POST /auth/password-reset/confirm/`, `POST /auth/verify-email/`,
  `POST /auth/verify-email/confirm/`, `POST /auth/deactivate/`
- Administration (OWNER/ADMINISTRATOR): `GET /admin/users/`,
  `GET /admin/users/{id}/`, `POST /admin/users/{id}/assign-role/`,
  `POST /admin/users/{id}/approve-wholesale/`,
  `POST /admin/users/{id}/set-active/`
- Catalog: `GET|POST /catalog/categories/`, `/catalog/brands/`,
  `/catalog/products/` (filters: `category`, `brand`, `featured`,
  `search`; ordering: `price`, `-price`, `name`, `-name`),
  `/catalog/used-iphones/` — reads public, writes staff roles.
- Inventory (staff roles): `/inventory/warehouses/`,
  `/inventory/stock/` (`?low_stock=1`), `POST /inventory/stock/adjust/`,
  `/inventory/movements/`
- Customers: `GET|PATCH /customers/me/`, `/customers/addresses/`,
  `/customers/wholesale-applications/`,
  `POST /customers/wholesale-applications/{id}/review/`
- Cart & orders: `GET /cart/`, `POST /cart/items/`,
  `PATCH|DELETE /cart/items/{item_id}/`, `POST /checkout/`,
  `GET /orders/`, `GET /orders/{id}/`,
  `POST /orders/{id}/transition/`, `POST /orders/{id}/cancel/`
- Payments: `GET /payments/attempts/`,
  `POST /payments/attempts/{id}/collect-cod/` (staff),
  `/payments/refunds/` (POST create, GET list),
  `POST /payments/refunds/{id}/process/` (OWNER/ADMINISTRATOR),
  `POST /payments/webhooks/mock/` (HMAC-signed, testing only)
- Shipping: `GET /shipping/governorates/`, `GET /shipping/cities/`,
  `/shipping/rates/` (write: OWNER/ADMINISTRATOR),
  `/shipping/shipments/` (staff)
- Analytics (OWNER only): `/analytics/overview/`, `/analytics/profit/`,
  `/analytics/sales-over-time/`, `/analytics/top-products/`,
  `/analytics/inventory/`, `/analytics/customers/`,
  `/analytics/operations/` — all accept `?from=YYYY-MM-DD&to=YYYY-MM-DD`
  where period-based.
