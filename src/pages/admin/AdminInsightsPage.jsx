import { useEffect, useState } from "react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { errorMessageKey } from "../../services/api/client.ts";
import { getInsights, numOrNull, pick } from "../../services/api/adminApi.ts";
import { formatNumber } from "../../i18n/formatters.js";
import { AdminTitle, AdminState, BarChart, DateTime, Money, Section, TableWrap } from "./adminShared.jsx";
import { dash, insightRows } from "./adminHelpers.ts";

// فهم الزبون — GET /admin/insights/. Clean CSS bar charts (no chart
// dependency), a visit→order funnel, and honest empty states:
// «لسه مفيش بيانات — التتبع بدأ من النهاردة» until real events land.
// Nothing is estimated or invented; absent sections say so.
const FUNNEL_DEFS = [
  ["page_views", "admin.funnelPageViews"],
  ["product_views", "admin.funnelProductViews"],
  ["add_to_cart", "admin.funnelAddToCart"],
  ["checkout_start", "admin.funnelCheckoutStart"],
  ["orders", "admin.funnelOrders"],
];

function wholesaleRetailRows(value, t) {
  if (!value || typeof value !== "object") return [];
  const rows = [];
  const push = (label, v) => { const n = numOrNull(v); if (n !== null) rows.push({ label, value: n }); };
  if (Array.isArray(value)) return insightRows(value, "ar");
  // {wholesale: {orders, revenue}, retail: {...}} or flat counters.
  for (const [key, labelKey] of [["wholesale", "admin.wholesale"], ["retail", "admin.retail"]]) {
    const side = value[key];
    if (side && typeof side === "object") push(t(labelKey), pick(side, ["orders", "orders_count", "count", "total"]));
    else push(t(labelKey), side ?? value[`${key}_orders`] ?? value[`${key}_count`]);
  }
  return rows;
}

export function AdminInsightsPage() {
  const { t, locale } = useLocale();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let cancelled = false;
    getInsights()
      .then((d) => { if (!cancelled) setData(d && typeof d === "object" ? d : {}); })
      .catch((e) => { if (!cancelled) setError(t(errorMessageKey(e))); });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line

  const funnel = data?.funnel && typeof data.funnel === "object" ? data.funnel : {};
  const funnelRows = FUNNEL_DEFS
    .map(([key, labelKey]) => ({ label: t(labelKey), value: numOrNull(funnel[key]) }))
    .filter((r) => r.value !== null);
  const funnelBase = funnelRows[0]?.value || 0;
  const repeat = data?.repeat_customers;
  const repeatCount = numOrNull(data?.repeat_customers_count) ?? numOrNull(repeat)
    ?? numOrNull(pick(repeat ?? {}, ["count", "customers", "total"]));
  const repeatRows = Array.isArray(repeat)
    ? repeat.map((r) => ({ label: pick(r, ["name", "email", "phone"]), value: numOrNull(r?.orders_count) })).filter((r) => r.label && r.value !== null)
    : [];
  const sections = data ? [
    ["admin.insTopOrdered", insightRows(data.top_ordered_products, locale)],
    ["admin.insTopCategories", insightRows(data.top_ordered_categories ?? data.top_categories, locale)],
    ["admin.insGovernorates", insightRows(data.governorate_distribution ?? data.governorates, locale)],
    ["admin.insPriceBands", insightRows(data.price_band_demand ?? data.price_bands, locale)],
    ["admin.insTopViewed", insightRows(data.top_viewed_products ?? data.top_viewed, locale)],
    ["admin.insTopCartAdds", insightRows(data.top_cart_add_products, locale)],
    ["admin.insTopSearches", insightRows(data.top_searches, locale)],
    ["admin.insZeroSearches", insightRows(data.zero_result_searches, locale)],
  ] : [];
  const wrRows = data ? wholesaleRetailRows(data.wholesale_vs_retail, t) : [];
  const hasAny = funnelRows.some((r) => r.value > 0) || sections.some(([, r]) => r.length) || wrRows.length > 0 || repeatCount !== null;

  return (
    <div>
      <AdminTitle titleKey="pages.adminInsights" />
      {data?.tracking_since && (
        <p className="admin-note">{t("admin.insTrackingSince")}: <DateTime value={data.tracking_since} /></p>
      )}
      <AdminState error={error} loading={!data && !error} empty={!!data && !hasAny} emptyText={t("admin.noDataYet")} />
      {data && hasAny && (
        <>
          <Section title={t("admin.insFunnel")}>
            {funnelRows.length === 0
              ? <p className="admin-empty">{t("admin.noDataYet")}</p>
              : (
                <div className="admin-funnel">
                  <BarChart rows={funnelRows.map((r) => ({
                    ...r,
                    display: funnelBase > 0
                      ? <>{formatNumber(r.value, locale)} <span className="admin-funnel-pct">({formatNumber(Math.round((r.value / funnelBase) * 100), locale)}%)</span></>
                      : undefined,
                  }))} />
                </div>
              )}
          </Section>
          <div className="admin-grid">
            <Section title={t("admin.insWholesaleVsRetail")}>
              <BarChart rows={wrRows} />
            </Section>
            <Section title={t("admin.insRepeat")}>
              {repeatCount !== null
                ? <div className="admin-kpi"><span className="admin-kpi-value">{formatNumber(repeatCount, locale)}</span>
                    <span className="admin-kpi-label">{t("admin.repeatCustomersCount")}</span></div>
                : repeatRows.length
                  ? <BarChart rows={repeatRows} />
                  : <p className="admin-empty">{t("admin.noDataYet")}</p>}
            </Section>
            {sections.map(([titleKey, rows]) => (
              <Section key={titleKey} title={t(titleKey)}>
                <BarChart rows={rows} />
              </Section>
            ))}
          </div>
          {Array.isArray(data.top_ordered_products) && data.top_ordered_products.length > 0 && (
            <Section title={t("admin.insTopOrdered")}>
              <TableWrap>
                <thead><tr>
                  <th>{t("admin.colName")}</th><th>{t("admin.colSku")}</th>
                  <th>{t("admin.colCount")}</th><th>{t("admin.colTotal")}</th>
                </tr></thead>
                <tbody>{data.top_ordered_products.map((p, i) => (
                  <tr key={p.id ?? p.sku ?? i}>
                    <td>{dash(locale === "ar" ? pick(p, ["name_ar", "name", "product_name"]) : pick(p, ["name", "product_name", "name_ar"]))}</td>
                    <td className="ltr-isolate">{dash(p.sku)}</td>
                    <td>{dash(pick(p, ["count", "orders", "quantity", "qty", "total_quantity"]))}</td>
                    <td><Money value={pick(p, ["revenue", "total_revenue", "total"])} /></td>
                  </tr>
                ))}</tbody>
              </TableWrap>
            </Section>
          )}
        </>
      )}
    </div>
  );
}
