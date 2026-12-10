# API Integration Guide (for the frontend team)

1. **Session first.** Call `POST /api/v1/auth/login/` with
   `{email, password}`. Keep cookies; send `X-CSRFToken` on every
   POST/PATCH/DELETE. `GET /api/v1/auth/me/` returns the current
   user incl. `role` and `is_wholesale_approved` — use it for UI
   visibility only; the backend re-checks everything.
2. **Catalog.** Products list is public and paginated. Prices shown
   to a logged-in approved wholesale user are still indicative in
   lists; the authoritative price is computed at cart/checkout.
   `cost_price` is never exposed.
3. **Cart.** `POST /cart/items/` {product, variant?, quantity}.
   Cart responses include server-computed `unit_price`/`line_total`.
4. **Checkout.** Collect an address id (from `/customers/addresses/`)
   or `delivery_method: "PICKUP"`. Generate a UUID per checkout
   attempt and send it as `idempotency_key` — retries with the same
   key return the original order (HTTP 200) instead of duplicating.
   Never send prices or totals; the request schema has no such
   fields and the response carries the server-computed
   `subtotal`, `shipping_fee`, `total`.
   A 400 on delivery checkout usually means no shipping rate is
   configured for that governorate — surface that message.
5. **Orders.** Poll `GET /orders/{id}/`. Status flow:
   PLACED → CONFIRMED → PREPARING → SHIPPED → DELIVERED
   (CANCELLED / RETURNED as documented in ORDER_LIFECYCLE.md).
   Customers may call `POST /orders/{id}/cancel/` while PLACED.
6. **Payments.** COD is default: an attempt is created at checkout;
   its status becomes CONFIRMED only when staff record collection
   after delivery. Do not display "paid" from the order status —
   read the payment attempt.
7. **Wholesale.** Users apply via
   `POST /customers/wholesale-applications/`. Until an admin
   approves, pricing stays retail. After approval, re-fetch the
   cart: wholesale prices apply at MOQ and above.
8. **Images.** Product images are uploaded by staff through the
   Django admin / API with multipart form data; responses expose
   the image URL under `images[].image`, served from `/media/`.
9. **Errors.** Always handle the standard error envelope
   (see API_DOCUMENTATION.md) and HTTP 400/401/403/404/429.
   429 = throttled (login 5/min, register 10/hour,
   password reset 5/hour, checkout 30/hour, anon 100/hour,
   authenticated 1000/day).
10. **Analytics** endpoints are owner-only; a customer/staff token
    receives 403 — hide dashboard UI for non-owners, but treat the
    403 as the real boundary.
