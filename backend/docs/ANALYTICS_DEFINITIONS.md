# Analytics Definitions (Owner only)

All analytics endpoints require the OWNER role. Period filters
`from`/`to` (dates, Africa/Cairo) apply to order creation time.

- **Gross order revenue** = SUM(Order.total) over non-CANCELLED
  orders in the period. It is revenue from orders, NOT profit and
  NOT cash collected.
- **Collected revenue** = SUCCESS CHARGE transactions − SUCCESS
  REFUND transactions (all time; money the system has confirmed:
  COD collections recorded by staff + verified provider webhooks).
- **Average order value** = gross order revenue / order count.
- **Gross profit (costed items only)** = SUM((unit_price − cost) ×
  qty) over items of non-CANCELLED orders whose variant/product has
  a cost_price. Always reported WITH `cost_coverage_percent`
  (share of item revenue that had cost data) and an explanatory
  note. It excludes items without cost data, shipping costs,
  refunds allocation, and all overheads — it must never be
  presented as total business profit.
- **Gross margin (costed)** = costed profit / costed revenue.
- **Inventory valuation** = SUM(quantity × cost) over stock levels
  with cost data; levels without cost data are counted and
  reported separately, never estimated.
- **Repeat customers** = users with ≥ 2 non-CANCELLED orders.
- Cost prices are read at analysis time (current catalog values),
  not snapshotted at order time — a documented limitation; if cost
  prices are edited later, historical profit figures shift.
