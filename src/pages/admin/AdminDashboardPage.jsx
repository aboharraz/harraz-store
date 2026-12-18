import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Users, Eye, Percent, Wallet, TrendingUp, CircleDot, Package, MapPin, Route, MonitorSmartphone } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { errorMessageKey } from "../../services/api/client.ts";
import { getDashboard, getInsights, listAdminOrders, numOrNull, pick } from "../../services/api/adminApi.ts";
import { orderStatusLabelKey } from "../../domain/orders/statusLabels.ts";
import { formatNumber } from "../../i18n/formatters.js";
import { AdminState, BarChart, Money, Num, DateTime, OrderStatus, Section, TableWrap } from "./adminShared.jsx";
import { dash, insightRows } from "./adminHelpers.ts";
import "./AdminDashboard.css";

// لوحة التحليلات — analytics dashboard (owner request 2026-12-15, layout
// inspired by a SaaS analytics reference, identity 100% HARRAZ: obsidian/
// graphite, silver #C7CDD6, dark-brown #4A2C1A, Alexandria, centered).
// Every number is real: GET /admin/dashboard/, GET /admin/insights/ and
// the latest 100 orders. Traffic sources/devices are coarse buckets
// recorded from 2026-12-18; older visits stay "unknown" honestly.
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
// Keys already shown big in the hero row — not repeated in the grid below.
const HERO_KEYS = new Set(["customers_total", "total_customers", "customers_count", "customers", "revenue_collected"]);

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

/** Last-14-days order buckets from real orders (newest 100 max). */
function dailyOrders(orders, locale) {
  const days = [];
  const today = new Date(); today.setHours(0, 0, 0, 0);
  for (let i = 13; i >= 0; i--) {
    const d = new Date(today); d.setDate(d.getDate() - i);
    days.push({ date: d, count: 0, revenue: 0 });
  }
  let inWindow = 0;
  for (const o of orders ?? []) {
    const t = new Date(o?.created_at);
    if (Number.isNaN(t.getTime())) continue;
    t.setHours(0, 0, 0, 0);
    const idx = Math.round((t - days[0].date) / 86400000);
    if (idx >= 0 && idx < 14) {
      days[idx].count += 1;
      days[idx].revenue += numOrNull(o.total) ?? 0;
      inWindow += 1;
    }
  }
  const fmt = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-EG", { day: "numeric", month: "short" });
  return { days: days.map((d) => ({ ...d, label: fmt.format(d.date) })), inWindow };
}

function GrowthChart({ orders, locale, L }) {
  const { days, inWindow } = dailyOrders(orders, locale);
  const max = Math.max(...days.map((d) => d.count), 1);
  const W = 640, H = 220, P = 28;
  const x = (i) => P + (i * (W - P * 2)) / (days.length - 1);
  const y = (v) => H - P - (v / max) * (H - P * 2);
  const pts = days.map((d, i) => [x(i), y(d.count)]);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const area = `${line} L${x(days.length - 1).toFixed(1)},${H - P} L${x(0).toFixed(1)},${H - P} Z`;
  const revenue = days.reduce((s, d) => s + d.revenue, 0);
  if (!orders?.length) return <p className="admin-empty">{L("لسه مفيش طلبات — أول ما ييجي طلب هيظهر هنا", "No orders yet — the first order will show up here")}</p>;
  return (
    <div className="ad-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={L("الطلبات آخر ١٤ يوم", "Orders, last 14 days")} preserveAspectRatio="none">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={P} x2={W - P} y1={y(max * f)} y2={y(max * f)} className="ad-grid-line" />
        ))}
        <path d={area} className="ad-area" />
        <path d={line} className="ad-line" fill="none" />
        {pts.map((p, i) => (
          <circle key={i} cx={p[0]} cy={p[1]} r={days[i].count ? 4 : 2.5} className="ad-dot">
            <title>{`${days[i].label}: ${days[i].count}`}</title>
          </circle>
        ))}
      </svg>
      <div className="ad-chart-axis" aria-hidden="true">
        <span>{days[0].label}</span><span>{days[6].label}</span><span>{days[13].label}</span>
      </div>
      <p className="ad-sub">
        {L(`طلبات آخر ١٤ يوم: ${formatNumber(inWindow, locale)} طلب بقيمة `, `Last 14 days: ${formatNumber(inWindow, locale)} orders worth `)}
        <Money value={revenue} />
        {orders.length >= 100 ? L(" — محسوب من أحدث ١٠٠ طلب", " — from the latest 100 orders") : ""}
      </p>
    </div>
  );
}

const DONUT_COLORS = ["#C7CDD6", "#A97A56", "#8A929E", "#5E3A22", "#E8ECF1", "#6B4429", "#4A505A", "#D8DEE6"];

function StatusDonut({ rows, locale, L }) {
  const clean = (rows ?? []).filter((r) => Number(r.value) > 0);
  const total = clean.reduce((s, r) => s + Number(r.value), 0);
  if (!clean.length || total <= 0) {
    return <p className="admin-empty">{L("لسه مفيش طلبات — التوزيع هيظهر مع أول طلبات", "No orders yet — the breakdown appears with the first orders")}</p>;
  }
  const R = 70, C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <div className="ad-donut-wrap">
      <svg viewBox="0 0 180 180" className="ad-donut" role="img" aria-label={L("الطلبات حسب الحالة", "Orders by status")}>
        <circle cx="90" cy="90" r={R} className="ad-donut-track" />
        {clean.map((r, i) => {
          const frac = Number(r.value) / total;
          const seg = (
            <circle key={i} cx="90" cy="90" r={R} fill="none"
              stroke={DONUT_COLORS[i % DONUT_COLORS.length]} strokeWidth="26"
              strokeDasharray={`${Math.max(frac * C - 2, 0)} ${C}`}
              strokeDashoffset={-acc * C}
              transform="rotate(-90 90 90)">
              <title>{`${r.label}: ${r.value}`}</title>
            </circle>
          );
          acc += frac;
          return seg;
        })}
        <text x="90" y="86" className="ad-donut-total">{formatNumber(total, locale)}</text>
        <text x="90" y="106" className="ad-donut-caption">{L("طلب", "orders")}</text>
      </svg>
      <ul className="ad-legend">
        {clean.map((r, i) => (
          <li key={i}>
            <span className="ad-swatch" style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} aria-hidden="true" />
            <span>{dash(r.label)}</span>
            <strong>{formatNumber(Number(r.value), locale)} ({formatNumber(Math.round((Number(r.value) / total) * 100), locale)}%)</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

function HeroCard({ icon: Icon, label, children, sub }) {
  return (
    <div className="ad-hero-card">
      <span className="ad-hero-icon" aria-hidden="true"><Icon size={22} strokeWidth={2} /></span>
      <span className="ad-hero-label">{label}</span>
      <span className="ad-hero-value">{children}</span>
      {sub ? <span className="ad-sub">{sub}</span> : null}
    </div>
  );
}

export function AdminDashboardPage() {
  const { t, locale } = useLocale();
  const L = (ar, en) => (locale === "ar" ? ar : en);
  const [data, setData] = useState(null);
  const [insights, setInsights] = useState(null);
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState(null);
  useEffect(() => {
    let cancelled = false;
    getDashboard()
      .then((d) => { if (!cancelled) setData(d && typeof d === "object" ? d : {}); })
      .catch((e) => { if (!cancelled) setError(t(errorMessageKey(e))); });
    getInsights()
      .then((d) => { if (!cancelled) setInsights(d && typeof d === "object" ? d : {}); })
      .catch(() => { if (!cancelled) setInsights({}); });
    listAdminOrders({ page: 1, page_size: 100 })
      .then((d) => { if (!cancelled) setOrders(d.results); })
      .catch(() => { /* KPIs still render without this */ });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line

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
    if (key) { usedKeys.add(key); if (!HERO_KEYS.has(key)) kpis.push({ label: t(labelKey), value: kpiSource[key], money }); }
  }
  for (const [k, v] of Object.entries(kpiSource)) {
    if (usedKeys.has(k) || NON_KPI.has(k) || numOrNull(v) === null) continue;
    kpis.push({ label: k.replace(/_/g, " "), value: v, money: /revenue|sales|amount|value/.test(k) });
  }

  const funnel = insights?.funnel && typeof insights.funnel === "object" ? insights.funnel : {};
  const pageViews = numOrNull(funnel.page_views) ?? numOrNull(kpiSource.page_views);
  const productViews = numOrNull(funnel.product_views);
  const funnelOrders = numOrNull(funnel.orders);
  const ordersTotal = numOrNull(kpiSource.orders_total);
  const convOrders = funnelOrders ?? ordersTotal;
  const conversion = pageViews !== null && pageViews > 0 && convOrders !== null
    ? (convOrders / pageViews) * 100 : null;
  const customersTotal = numOrNull(kpiSource.customers_total);
  const new7d = numOrNull(kpiSource.customers_new_7d);
  const collected = numOrNull(kpiSource.revenue_collected);
  const ordersToday = numOrNull(kpiSource.orders_today);
  const unavailable = L("غير متاح — لسه مفيش بيانات", "Unavailable — no data yet");

  const orderStatus = data ? statusRows(data.orders?.by_status ?? pick(data, ["orders_by_status", "status_breakdown"]), (c) => (c ? t(orderStatusLabelKey(c)) : "—")) : [];
  const productStatus = data ? statusRows(data.products_by_status ?? (data.products ? {
    ACTIVE: data.products.active, DRAFT: data.products.draft, ARCHIVED: data.products.archived,
  } : null), (c) => t({ ACTIVE: "admin.statusActive", DRAFT: "admin.statusDraft", ARCHIVED: "admin.statusArchived" }[String(c ?? "").toUpperCase()] ?? "admin.status")) : [];
  const recentRaw = data ? pick(data, ["recent_orders", "latest_orders"]) : null;
  const recent = (Array.isArray(recentRaw) && recentRaw.length ? recentRaw : orders).slice(0, 5);
  const topOrdered = Array.isArray(insights?.top_ordered_products) ? insights.top_ordered_products.slice(0, 8) : [];
  const governorates = insightRows(insights?.governorate_distribution ?? insights?.governorates, locale);
  const categories = insightRows(insights?.top_ordered_categories ?? insights?.top_categories, locale);
  const funnelRows = [
    ["page_views", "admin.funnelPageViews"], ["product_views", "admin.funnelProductViews"],
    ["add_to_cart", "admin.funnelAddToCart"], ["checkout_start", "admin.funnelCheckoutStart"],
    ["orders", "admin.funnelOrders"],
  ].map(([k, lk]) => ({ label: t(lk), value: numOrNull(funnel[k]) })).filter((r) => r.value !== null);
  const trackingSince = data?.tracking_since ?? insights?.tracking_since;
  const SOURCE_LABELS = {
    direct: ["مباشر", "Direct"], google: ["جوجل", "Google"],
    facebook: ["فيسبوك", "Facebook"], instagram: ["إنستجرام", "Instagram"],
    tiktok: ["تيك توك", "TikTok"], whatsapp: ["واتساب", "WhatsApp"],
    youtube: ["يوتيوب", "YouTube"], x: ["إكس", "X"],
    search: ["بحث آخر", "Other search"], social: ["سوشيال آخر", "Other social"],
    referral: ["روابط خارجية", "Referral"], campaign: ["حملة إعلانية", "Campaign"],
    unknown: ["قبل تفعيل التتبع", "Before tracking"],
  };
  const DEVICE_LABELS = {
    mobile: ["موبايل", "Mobile"], tablet: ["تابلت", "Tablet"],
    desktop: ["كمبيوتر", "Desktop"], unknown: ["قبل تفعيل التتبع", "Before tracking"],
  };
  const bucketRows = (rows, key, labels) => (Array.isArray(rows) ? rows : [])
    .map((r) => {
      // Exact referring site (hostname) wins over the coarse bucket.
      const domain = typeof r?.referrer_domain === "string" && r.referrer_domain ? r.referrer_domain : null;
      const pair = domain ? [domain, domain]
        : labels[r?.[key]] ?? [String(r?.[key] ?? "—"), String(r?.[key] ?? "—")];
      const views = numOrNull(r?.views);
      const share = numOrNull(r?.share_pct);
      return {
        label: share !== null ? `${L(pair[0], pair[1])} (${formatNumber(share, locale)}%)` : L(pair[0], pair[1]),
        value: views,
      };
    })
    .filter((r) => r.value !== null && r.value > 0);
  const trafficRows = bucketRows(insights?.traffic_sources, "traffic_source", SOURCE_LABELS);
  const deviceRows = bucketRows(insights?.devices, "device_type", DEVICE_LABELS);
  const todayLabel = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-EG",
    { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());

  return (
    <div className="ad-root">
      <header className="ad-header">
        <h1 className="admin-title ad-title">{L("لوحة التحليلات", "Analytics Dashboard")}</h1>
        <p className="ad-sub">{todayLabel}
          {trackingSince ? <> · {t("admin.insTrackingSince")}: <DateTime value={trackingSince} /></> : null}
        </p>
      </header>
      <AdminState error={error} loading={!data && !error} empty={!!data && kpis.length === 0 && recent.length === 0 && customersTotal === null} />
      {data && (
        <>
          <div className="ad-hero">
            <HeroCard icon={Users} label={L("إجمالي العملاء", "Total Customers")}
              sub={new7d !== null ? `${t("admin.kpiNewCustomers7d")}: ${formatNumber(new7d, locale)}` : null}>
              {customersTotal !== null ? <Num value={customersTotal} /> : <span className="ad-unavailable">{unavailable}</span>}
            </HeroCard>
            <HeroCard icon={Eye} label={t("admin.kpiPageViews")}
              sub={productViews !== null ? `${t("admin.funnelProductViews")}: ${formatNumber(productViews, locale)}` : null}>
              {pageViews !== null ? <Num value={pageViews} /> : <span className="ad-unavailable">{unavailable}</span>}
            </HeroCard>
            <HeroCard icon={Percent} label={L("معدل التحويل (طلبات ÷ زيارات)", "Conversion Rate (orders ÷ views)")}
              sub={conversion !== null ? `${formatNumber(convOrders, locale)} ${L("طلب من", "orders from")} ${formatNumber(pageViews, locale)} ${L("زيارة", "views")}` : null}>
              {conversion !== null
                ? <span className="ltr-isolate">{formatNumber(Math.round(conversion * 10) / 10, locale)}%</span>
                : <span className="ad-unavailable">{unavailable}</span>}
            </HeroCard>
            <HeroCard icon={Wallet} label={t("admin.kpiRevenueCollected")}
              sub={[
                ordersTotal !== null ? `${t("admin.kpiOrdersTotal")}: ${formatNumber(ordersTotal, locale)}` : null,
                ordersToday !== null ? `${t("admin.kpiOrdersToday")}: ${formatNumber(ordersToday, locale)}` : null,
              ].filter(Boolean).join(" · ") || null}>
              {collected !== null ? <Money value={collected} /> : <span className="ad-unavailable">{unavailable}</span>}
            </HeroCard>
          </div>

          <div className="ad-main-grid">
            <Section title={<><TrendingUp size={18} aria-hidden="true" /> {L("نمو الطلبات — آخر ١٤ يوم", "Order Growth — Last 14 Days")}</>}>
              <GrowthChart orders={orders} locale={locale} L={L} />
            </Section>
            <Section title={<><CircleDot size={18} aria-hidden="true" /> {t("admin.ordersByStatus")}</>}>
              <StatusDonut rows={orderStatus} locale={locale} L={L} />
            </Section>
          </div>

          <div className="ad-main-grid ad-main-grid-even">
            <Section title={<><Package size={18} aria-hidden="true" /> {t("admin.insTopOrdered")}</>}>
              {topOrdered.length === 0
                ? <p className="admin-empty">{t("admin.noDataYet")}</p>
                : (
                  <TableWrap>
                    <thead><tr>
                      <th>{t("admin.colName")}</th><th>{t("admin.colCount")}</th><th>{t("admin.colTotal")}</th>
                    </tr></thead>
                    <tbody>{topOrdered.map((p, i) => (
                      <tr key={p.id ?? p.sku ?? i}>
                        <td>{dash(locale === "ar" ? pick(p, ["name_ar", "name", "product_name"]) : pick(p, ["name", "product_name", "name_ar"]))}</td>
                        <td>{dash(pick(p, ["count", "orders", "quantity", "qty", "total_quantity"]))}</td>
                        <td><Money value={pick(p, ["revenue", "total_revenue", "total"])} /></td>
                      </tr>
                    ))}</tbody>
                  </TableWrap>
                )}
            </Section>
            <Section title={<><MapPin size={18} aria-hidden="true" /> {t("admin.insGovernorates")}</>}>
              <BarChart rows={governorates} />
              {categories.length > 0 && (
                <>
                  <h3 className="ad-subtitle">{t("admin.insTopCategories")}</h3>
                  <BarChart rows={categories} />
                </>
              )}
            </Section>
          </div>

          <div className="ad-main-grid ad-main-grid-even">
            <Section title={<><Route size={18} aria-hidden="true" /> {t("admin.insFunnel")}</>}>
              <BarChart rows={funnelRows} />
            </Section>
            <Section title={<><MonitorSmartphone size={18} aria-hidden="true" /> {L("مصادر الزيارات والأجهزة", "Traffic Sources & Devices")}</>}>
              {trafficRows.length === 0 && deviceRows.length === 0
                ? <p className="admin-empty">{L("التتبع اتفعّل — الأرقام الحقيقية هتظهر مع أول زيارات جديدة.", "Tracking is on — real numbers appear with the first new visits.")}</p>
                : (
                  <>
                    <h3 className="ad-subtitle">{L("مصادر الزيارات", "Traffic Sources")}</h3>
                    <BarChart rows={trafficRows} />
                    <h3 className="ad-subtitle">{L("الأجهزة", "Devices")}</h3>
                    <BarChart rows={deviceRows} />
                    <p className="ad-sub">{L("المصدر هو الموقع اللي الزائر جاي منه بالضبط (اسم الدومين بس، من غير الرابط الكامل ولا عناوين IP). الزيارات القديمة قبل التفعيل بتظهر «قبل تفعيل التتبع».", "Source is the exact site the visitor came from (domain name only; no full links or IPs stored). Visits before activation show as “Before tracking”.")}</p>
                  </>
                )}
            </Section>
          </div>

          {kpis.length > 0 && (
            <>
              <h2 className="ad-section-heading">{L("كل المؤشرات", "All Metrics")}</h2>
              <div className="admin-kpis">
                {kpis.map((k, i) => (
                  <div className="admin-kpi" key={`${k.label}-${i}`}>
                    <span className="admin-kpi-label">{k.label}</span>
                    <span className="admin-kpi-value">{k.money ? <Money value={k.value} /> : <Num value={k.value} />}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {productStatus.length > 0 && (
            <div className="admin-grid">
              <Section title={t("admin.productsByStatus")}><BarChart rows={productStatus} /></Section>
            </div>
          )}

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
        </>
      )}
    </div>
  );
}
