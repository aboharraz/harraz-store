# HARRAZ STORE — Admin API contract (backend, 2026-12-12)

Base: `/api/v1/`. All money values are **exact decimal strings** (`"250.00"`, EGP).
Counts are integers, timestamps ISO-8601. List endpoints are paginated
(`?page=&page_size=`, default 50, **max 200**) and return
`{count, next, previous, results}`.

## Permissions

Every `/admin/*` endpoint below requires a staff role
(`STAFF` / `ADMINISTRATOR` / `OWNER`, server-side `IsStaffRole`).
Anonymous → 401/403, retail/wholesale customers → 403.
Cost and wholesale prices appear **only** in these staff endpoints —
never in public/retail product JSON (unchanged).
Pre-existing endpoints are untouched: owner-only `/analytics/*`,
`/admin/users/`, `/admin/wholesale-requests/` (staff list,
owner/admin approve/reject), `/shipping/rates/`, order
`/orders/<id>/transition/`.

---

## 1. First-party event tracking — `POST /api/v1/events/`

Public ingest (anonymous allowed). Throttled: scoped `store_events`
**120/min** per (trusted-hop IP + hashed session). If the visitor is
logged in, send the session cookie + `X-CSRFToken` as usual and the
event is attributed to that user; otherwise `user = null`.

Request body — **unknown fields are rejected with 400** (no
cost/wholesale/IP/user_id/metadata can ever be stored):

| Field | Type | Rules |
|---|---|---|
| `event_type` | string, required | `page_view` \| `product_view` \| `search` \| `add_to_cart` \| `checkout_start` |
| `session_key` | string, required | 8–128 chars, client-generated anonymous id. Stored **only as SHA-256 hash**; raw value never persisted. No IP is stored. |
| `product_id` | int \| null | Required for `product_view`/`add_to_cart`; must be an ACTIVE product. |
| `category_slug` | string | Optional; must be an existing category slug. Product events without it inherit the product's category server-side. |
| `search_term` | string ≤120 | Required for `search`, forbidden otherwise. Stored normalized (trim, collapse spaces, case-folded). |
| `results_count` | int ≥0 | Required for `search`, forbidden otherwise. Send after results render so zero-result search data is honest. |
| `path` | string ≤512 | Site-relative, must start with `/`. Query string/fragment are stripped server-side before storage. |

Response `201 {"id": 123, "event_type": "page_view"}`; `400` on any
validation failure; `429` when throttled. Fire-and-forget from the
storefront: never block UX on this call.

Migration: `analytics 0001_store_event` — additive only (new table,
no changes to existing tables).

---

## 2. Admin data APIs

### `GET /admin/dashboard/`
```json
{
  "generated_at": "…",
  "orders": {"total": 0, "today": 0, "pending": 0,
             "by_status": {"PLACED":0,"CONFIRMED":0,"PREPARING":0,
                           "SHIPPED":0,"DELIVERED":0,"CANCELLED":0,"RETURNED":0}},
  "revenue": {"gross": "0.00", "collected": "0.00",
              "deposit_pending": "0.00", "deposit_collected": "0.00"},
  "products": {"total": 0, "active": 0, "draft": 0, "archived": 0},
  "wholesale_requests_pending": 0,
  "customers": {"total": 0, "new_7d": 0},
  "low_stock_count": 0
}
```
Definitions: `pending` = PLACED orders. `gross` = Σ order total
excluding CANCELLED. `collected` = confirmed charges − refunds.
`deposit_pending` = Σ deposit of non-cancelled orders whose deposit
is PENDING / EVIDENCE_SUBMITTED / REJECTED; `deposit_collected` =
VERIFIED / FULLY_PAID. `customers` counts CUSTOMER +
WHOLESALE_CUSTOMER accounts. `low_stock_count` = distinct
stock-tracked products whose available (quantity − reserved) is at
or below their threshold.

### `GET /admin/products/`
Query: `q` (sku/name/name_ar), `status` (`ACTIVE|DRAFT|ARCHIVED`),
`category` (slug or id), `brand` (slug or id),
`ordering` ∈ `name,-name,sku,-sku,base_price,-base_price,
retail_price,-retail_price,cost_price,-cost_price,
wholesale_price,-wholesale_price,status,-status,created_at,
-created_at,updated_at,-updated_at` (default `name`; invalid → 400).

Row: `id, sku, name, name_ar, slug, category{id,name,name_ar,slug},
brand{id,name,slug}|null, cost_price|null, wholesale_price|null,
retail_price, base_price (same value), compare_at_price|null,
discount_pct (0 when no real discount), moq, min_wholesale_qty,
status, track_stock, stock_quantity (null when untracked, else
summed on-hand), images_count, variants_count, is_featured,
created_at, updated_at`.

### `GET /admin/products/export/`
Same filters/search/ordering as the list, unpaginated CSV download
(`admin-products.csv`, UTF-8 with BOM for Excel/Arabic).
Columns: id, sku, name, name_ar, slug, category, category_slug,
brand, cost_price, wholesale_price, retail_price, compare_at_price,
discount_pct, moq, status, track_stock, stock_quantity,
images_count, variants_count, created_at, updated_at.

### `PATCH /admin/products/<id>/status/`
Body `{"status": "ACTIVE"|"DRAFT"}` only (unknown fields → 400,
ARCHIVED → 400). Returns the full product row. Audit-logged as
`ADMIN_PRODUCT_STATUS_CHANGED` (sku, from, to) when it changes.

### `GET /admin/orders/`
Query: `status` (order status), `wholesale`/`is_wholesale`
(true/false), `q` (number, recipient name, phone, account email/name),
`ordering` ∈ `created_at,-created_at,total,-total,number,-number`
(default `-created_at`).

Row: `id, number, created_at, updated_at, is_guest,
customer{id|null,name,phone,email|null,is_guest}, customer_name,
customer_phone, customer_email, whatsapp_phone (international
20… form for wa.me links, null when the phone is not a valid
Egyptian mobile), governorate, city, delivery_method,
items_summary[{sku,name,quantity,unit_price,line_total}],
items_count, items_quantity, subtotal, shipping_fee,
shipping_fee_known, total, deposit_amount, remaining_amount,
deposit_status, status, is_wholesale`.

### `GET /admin/orders/<id>/`
List row plus `stock_state, street, building, apartment, landmark,
customer_notes, items[{id,product_id,variant_id,sku,name,quantity,
unit_price,line_total}]`.

### `POST /admin/orders/<id>/transition/`
Body `{"status": "CONFIRMED"|…}`. Delegates to the existing
transition service (allowed-transition matrix + stock effects);
invalid transition → 400. Audit-logged `ORDER_TRANSITION`.
Returns the order detail row.

### `GET /admin/customers/`
All accounts. Query: `q` (email/name/phone/business), `role`,
`wholesale_status` (or `wholesale`), `ordering` ∈ `date_joined,
-date_joined,joined,-joined,email,-email,orders_count,
-orders_count,total_spent,-total_spent,last_order_at,
-last_order_at` (default `-date_joined`).

Row: `id, email, name, first_name, last_name, phone, role,
wholesale_status, is_wholesale_approved, business_name,
email_verified, is_active, orders_count (all orders),
total_spent (Σ total excluding CANCELLED), last_order_at|null,
joined, date_joined`. Guest orders are not attributed to accounts.

### `GET /admin/catalog-meta/`
`{categories: [{id,name,name_ar,slug,parent_id,is_active,
products_total,products_active,products_draft,products_archived}],
brands: [{id,name,slug,products_total,products_active,
products_draft,products_archived}]}` — unpaginated.

### `GET /admin/shipping-fees/`
`{results: [{governorate_id, name, name_ar, is_active, has_rate,
rate_id|null, fee|null, estimated_days_min|null,
estimated_days_max|null, rate_is_active|null}]}` — **every**
governorate; `fee: null` means the owner has not configured one yet
(a fee is never invented).

### `PATCH /admin/shipping-fees/<governorate_id>/`
Editor upsert. Body subset of `{fee, estimated_days_min,
estimated_days_max, is_active}` (unknown fields → 400). `fee` is
required when no rate exists yet (→ 201 created), optional on update
(→ 200). `fee` ≥ 0, max 2 decimals; days 0–365 or null,
min ≤ max. Returns the shipping-fee row. Audit-logged
`ADMIN_SHIPPING_FEE_UPDATED` (governorate, old_fee, new_fee).
Note: the pre-existing `/shipping/rates/` write endpoints remain
owner/administrator-only; this admin editor is staff-role like the
rest of `/admin/*`.

### `GET /admin/audit-log/`
Paginated, newest first. Optional `?action=` exact filter.
Row: `id, actor{id,email,role}|null, action, target_type,
target_id, result, metadata, created_at`.

### `GET /admin/insights/` (`?days=1..365` optional; default all-time)
Real data only — empty arrays/zeros when there is no data.
Order sections exclude CANCELLED orders.
```json
{
  "generated_at": "…", "period_days": null,
  "tracking_since": null, "has_tracking_data": false,
  "top_ordered_products":   [{"product_id","sku","name","quantity","revenue","orders_count"}],   // top 10 by quantity
  "top_ordered_categories": [{"category_id","slug","name","name_ar","quantity","revenue","orders_count"}],
  "governorate_distribution":[{"governorate","orders","revenue","share_pct"}],
  "orders_without_governorate": 0,
  "repeat_customers": [{"name","phone","email","orders_count","total_spent","last_order_at"}],   // top 20
  "repeat_customers_count": 0,
  "wholesale_vs_retail": {"wholesale":{"orders","revenue","share_pct"},
                          "retail":   {"orders","revenue","share_pct"}},
  "price_band_demand": [{"label":"0–99.99","min":"0.00","max":"100.00",
                         "items_quantity","orders_count","revenue"}, … 5 bands:
                         0–99.99, 100–249.99, 250–499.99, 500–999.99, 1000+ (max null)],
  "funnel": {"page_views","product_views","add_to_cart","checkout_start","orders",
             "product_view_rate_pct","add_to_cart_rate_pct",
             "checkout_start_rate_pct","order_rate_pct"},   // rates null when denominator is 0
  "top_viewed_products":  [{"product_id","sku","name","views"}],
  "top_searches":         [{"search_term","searches","avg_results_count","zero_result_searches"}],
  "zero_result_searches": [{"search_term","searches"}],
  "top_cart_add_products":[{"product_id","sku","name","adds"}]
}
```
Notes: `tracking_since` is the earliest stored event (null until
the storefront sends events) — funnel event counts cover only the
tracked period while `funnel.orders` counts orders in the selected
period, so compare rates with that in mind. Repeat customers are
resolved by merging orders that share a phone or a registered email
(a shared family phone merges people — heuristic, labelled as such).
`share_pct` is null when there are no orders.

---

## Tests

`tests/analytics/test_store_events.py` (ingest validation/privacy/
throttle) and `tests/analytics/test_admin_api.py` (permission matrix
anon/customer blocked + staff/admin/owner allowed on every admin
endpoint, dashboard/products/export/status/orders/transition/
customers/meta/shipping/audit correctness, insights empty + seeded,
public product JSON contains no cost/wholesale).
