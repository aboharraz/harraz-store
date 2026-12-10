# Order Lifecycle

States: PLACED → CONFIRMED → PREPARING → SHIPPED → DELIVERED.
Side exits: PLACED/CONFIRMED/PREPARING → CANCELLED;
SHIPPED/DELIVERED → RETURNED. All other transitions are rejected
(400) by `apps.orders.services.transition_order`, the single
transition authority.

Stock coupling:
- Checkout: stock is RESERVED per item (available drops, on-hand
  unchanged). Reservation failure rolls back the entire checkout.
- CONFIRMED: reservations are COMMITTED (on-hand drops).
- CANCELLED from PLACED: reservations are RELEASED.
- CANCELLED after commit: items are RESTOCKED via an audited
  adjustment movement referencing the order number.

Actors: staff roles (STAFF/ADMINISTRATOR/OWNER) drive the forward
flow. A customer may only cancel their own order while PLACED.
Every transition and cancellation writes an audit record.

Money: subtotal, shipping fee and total are computed at checkout
from catalog pricing + the configured shipping rate, snapshotted
onto the order and its items (SKU, name, unit price). Later price
changes never alter existing orders.
