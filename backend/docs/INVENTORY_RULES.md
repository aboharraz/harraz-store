# Inventory Rules

- One StockLevel per (product, variant, warehouse); the default
  warehouse is MAIN, created on first use.
- Available = quantity − reserved. Database check constraints:
  quantity ≥ 0, reserved ≥ 0, reserved ≤ quantity.
- Every mutation goes through `apps.inventory.services` inside a
  transaction with the level row locked (select_for_update):
  adjust_stock (staff, cannot drive available negative),
  reserve_stock, release_stock, commit_stock.
- Every mutation writes a StockMovement ledger row (type, deltas,
  reason, order reference, actor) — inventory history is fully
  traceable; the ledger is read-only in the admin.
- Quantities in API payloads are validated, but availability is
  always decided from the locked database row at operation time —
  never from a client-supplied quantity or a stale read.
- Low stock: `is_low_stock` when available ≤ low_stock_threshold
  (default 5, per level); exposed via `?low_stock=1` and the owner
  analytics inventory endpoint.
- Concurrency: two simultaneous checkouts competing for the last
  units serialize on the stock row lock; the loser receives a
  validation error and its checkout rolls back — overselling is
  not possible through the service layer.
