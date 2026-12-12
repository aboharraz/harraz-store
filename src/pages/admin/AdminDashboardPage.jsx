import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { errorMessageKey } from "../../services/api/client.ts";
import { getDashboard, listAdminOrders, numOrNull, pick } from "../../services/api/adminApi.ts";
import { orderStatusLabelKey } from "../../domain/orders/statusLabels.ts";
import { AdminTitle, AdminState, BarChart, Money, Num, DateTime, OrderStatus, Section, TableWrap } from "./adminShared.jsx";
import { dash, insightRows } from "./adminHelpers.ts";

// لوحة القيادة — KPI cards + status breakdown + recent orders from
// GET /admin/dashboard/. Defensive: known KPI keys get proper Arabic
// labels, any other numeric KPI the backend sends still shows (with a
// humanized label), missing data shows an honest empty state.
const KPI_DEFS = [
  [["orders_today", "today_orders"], "admin.kpiOrdersToday", false],
  [["revenue_gross"], "admin.kpiRevenueGross", true],
  [["revenue_collected"], "admin.kpiRevenueCollected", true],
  [["deposit_pending_amount"], "admin.kpiDepositPendingAmount", true],
  [["deposit_collected"], "admin.kpiDepositCollected", true],
  [["low_stock_count"], "admin.kpiLowStock", false],
  [["customers_new_7d"], "admin.kpiNewCustomers7d", false],
  [["products_archived_count"], "admin.kpiProductsArchived", false],
  [["revenue_today", "sales_today", "today_revenue"], "admin.kpiRevenueToday", true],
  [["pending_orders", "new_orders", "orders_pending"], "admin.kpiPendingOrders", false],
  [["deposits_pending", "pending_deposits", "pending_verifications"], "admin.kpiDepositsPending", false],
  [["pending_wholesale_requests", "wholesale_requests_pending", "pending_requests"], "admin.kpiPendingWholesale", false],
  [["orders_total", "total_orders", "orders_count", "orders"], "admin.kpiOrdersTotal", false],
  [["revenue_total", "total_revenue", "sales_total", "total_sales", "revenue"], "admin.kpiRevenueTotal", true],
  [["average_order_value", "avg_order_value", "average_order"], "admin.kpiAvgOrder", true],
  [["products_active", "active_products"], "admin.kpiProductsActive", false],
  [["products_draft", "draft_products"], "admin.kpiProductsDraft", false],
  [["products_total", "total_products", "products_count", "products"], "admin.kpiProducts", false],
  [["customers_total", "total_customers", "customers_count", "customers"], "admin.kpiCustomers", false],
  [["wholesale_customers", "wholesale_accounts"], "admin.kpiWholesaleCustomers", false],
  [["page_views", "views"], "admin.kpiPageViews", false],
  [["visitors", "sessions", "unique_visitors"], "admin.kpiVisitors", false],
];
const NON_KPI = new Set(["orders_by_status", "products_by_status", "status_breakdown", "recent_orders", "latest_orders", "tracking_since", "kpis", "counts", "orders", "revenue", "products", "customers", "generated_at"]);

function statusRows(value, labelFn) {
  if (Array.isArray(value)) {
    return insightRows(value.map((r) => (
      r && typeof r === "object" ? { ...r, name: labelFn(pick(r, ["status", "name", "label"])) } : r
    )), "ar");
  }
  if (value && typeof value === "object") {
    return Object.entries(value)
      .map(([k, v]) => ({ label: labelFn(k), value: numOrNull(v) }))
      .filter((r) => r.value !== null);
  }
  return [];
}

export function AdminDashboardPage() {
  const { t } = useLocale();
  const [data, setData] = useState(null);
  const [recentOrders, setRecentOrders] = useState([]);
  const [error, setError] = useState(null);
  useEffect(() => {
    let cancelled = false;
    getDashboard()
      .then((d) => { if (!cancelled) setData(d && typeof d === "object" ? d : {}); })
      .catch((e) => { if (!cancelled) setError(t(errorMessageKey(e))); });
    // Recent orders come from the orders list (newest first).
    listAdminOrders({ page: 1, page_size: 5 })
      .then((d) => { if (!cancelled) setRecentOrders(d.results); })
      .catch(() => { /* dashboard KPIs still render without this */ });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line

  // Flatten the nested dashboard shape ({orders:{…}, revenue:{…}, …})
  // alongside any flat KPIs, so both contract shapes render.
  const nested = data ? {
    orders_total: data.orders?.total, orders_today: data.orders?.today,
    pending_orders: data.orders?.pending,
    revenue_gross: data.revenue?.gross, revenue_collected: data.revenue?.collected,
    deposit_pending_amount: data.revenue?.deposit_pending,
    deposit_collected: data.revenue?.deposit_collected,
    products_total: data.products?.total, products_active: data.products?.active,
    products_draft: data.products?.draft, products_archived_count: data.products?.archived,
    customers_total: data.customers?.total, customers_new_7d: data.customers?.new_7d,
  } : {};
  const kpiSource = data ? { ...data, ...nested, ...(data.kpis ?? {}), ...(data.counts ?? {}) } : {};
  const usedKeys = new Set();
  const kpis = [];
  for (const [keys, labelKey, money] of KPI_DEFS) {
    const key = keys.find((k) => numOrNull(kpiSource[k]) !== null);
    if (key) { usedKeys.add(key); kpis.push({ label: t(labelKey), value: kpiSource[key], money }); }
  }
  for (const [k, v] of Object.entries(kpiSource)) {
    if (usedKeys.has(k) || NON_KPI.has(k) || numOrNull(v) === null) continue;
    kpis.push({ label: k.replace(/_/g, " "), value: v, money: /revenue|sales|amount|value/.test(k) });
  }
  const orderStatus = data ? statusRows(data.orders?.by_status ?? pick(data, ["orders_by_status", "status_breakdown"]), (c) => (c ? t(orderStatusLabelKey(c)) : "—")) : [];
  const productStatus = data ? statusRows(data.products_by_status ?? (data.products ? {
    ACTIVE: data.products.active, DRAFT: data.products.draft, ARCHIVED: data.products.archived,
  } : null), (c) => t({ ACTIVE: "admin.statusActive", DRAFT: "admin.statusDraft", ARCHIVED: "admin.statusArchived" }[String(c ?? "").toUpperCase()] ?? "admin.status")) : [];
  const recentRaw = data ? pick(data, ["recent_orders", "latest_orders"]) : null;
  const recent = Array.isArray(recentRaw) && recentRaw.length ? recentRaw : recentOrders;

  return (
    <div>
      <AdminTitle titleKey="admin.dashboard" />
      <AdminState error={error} loading={!data && !error} empty={!!data && kpis.length === 0 && recent.length === 0} />
      {data && kpis.length > 0 && (
        <div className="admin-kpis">
          {kpis.map((k, i) => (
            <div className="admin-kpi" key={`${k.label}-${i}`}>
              <span className="admin-kpi-label">{k.label}</span>
              <span className="admin-kpi-value">{k.money ? <Money value={k.value} /> : <Num value={k.value} />}</span>
            </div>
          ))}
        </div>
      )}
      {data && (orderStatus.length > 0 || productStatus.length > 0) && (
        <div className="admin-grid">
          {orderStatus.length > 0 && <Section title={t("admin.ordersByStatus")}><BarChart rows={orderStatus} /></Section>}
          {productStatus.length > 0 && <Section title={t("admin.productsByStatus")}><BarChart rows={productStatus} /></Section>}
        </div>
      )}
      {data && (
        <Section title={t("admin.recentOrders")}>
          {recent.length === 0
            ? <p className="admin-empty">{t("admin.empty")}</p>
            : (
              <TableWrap>
                <thead><tr>
                  <th>{t("admin.colOrder")}</th><th>{t("admin.colCustomer")}</th><th>{t("admin.colDateTime")}</th>
                  <th>{t("admin.colStatus")}</th><th>{t("admin.colTotal")}</th>
                </tr></thead>
                <tbody>{recent.map((o, i) => (
                  <tr key={o.number ?? o.id ?? i}>
                    <td>{o.id != null
                      ? <Link to={`/store-ops/orders/${encodeURIComponent(String(o.id))}`}>{dash(o.number ?? o.id)}</Link>
                      : dash(o.number)}</td>
                    <td>{dash(pick(o, ["customer_name", "customer", "name"]))}</td>
                    <td><DateTime value={o.created_at} /></td>
                    <td><OrderStatus code={o.status} /></td>
                    <td><Money value={o.total} /></td>
                  </tr>
                ))}</tbody>
              </TableWrap>
            )}
          <p><Link className="btn btn-secondary btn-sm" to="/store-ops/orders">{t("admin.viewAll")}</Link></p>
        </Section>
      )}
      {data?.tracking_since && <p className="admin-note">{t("admin.insTrackingSince")}: <DateTime value={data.tracking_since} /></p>}
    </div>
  );
}
