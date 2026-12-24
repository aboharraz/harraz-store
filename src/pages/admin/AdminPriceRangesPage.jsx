import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { errorMessageKey } from "../../services/api/client.ts";
import { getCatalogMeta } from "../../services/api/adminApi.ts";
import {
  getClassificationAnalytics, getPriceRanges, patchPriceRange, resetPriceRanges,
} from "../../services/api/classificationApi.ts";
import { DEFAULT_PRICE_RANGES, QUALITY_CLASSES, qualityLabel } from "../../domain/quality/quality.ts";
import { AdminState, AdminTitle, DateTime, Money, Num, Section, TableWrap } from "./adminShared.jsx";
import { dash } from "./adminHelpers.ts";
import "./AdminPriceRangesPage.css";

// نطاقات الأسعار والتصنيف — owner settings for the price-segment
// system (2026-12-24). Per-category Mid bounds are editable; High is
// derived (> mid_max, screen protectors >= 30) and Below Range is
// < mid_min. Classification itself is computed server-side from the
// supplier purchase cost — this page only edits the ranges and shows
// the analytics. Rows the server did not return fall back to the
// brief's defaults, clearly marked, never presented as saved.
export function AdminPriceRangesPage() {
  const { t, locale } = useLocale();
  const ar = locale !== "en";
  const [rows, setRows] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [error, setError] = useState(null);
  const [analyticsError, setAnalyticsError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [rowErrors, setRowErrors] = useState({});
  const [busySlug, setBusySlug] = useState(null);
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    const [rangesRes, analyticsRes, metaRes] = await Promise.allSettled([
      getPriceRanges(), getClassificationAnalytics(), getCatalogMeta(),
    ]);
    const metaNames = {};
    if (metaRes.status === "fulfilled" && Array.isArray(metaRes.value?.categories)) {
      for (const c of metaRes.value.categories) {
        if (c?.slug) metaNames[c.slug] = { nameAr: c.name_ar ?? null, nameEn: c.name ?? null };
      }
    }
    const serverRows = rangesRes.status === "fulfilled" ? rangesRes.value : [];
    if (rangesRes.status === "rejected") setError(t(errorMessageKey(rangesRes.reason)));
    else setError(null);
    const bySlug = new Map(serverRows.map((r) => [r.slug, r]));
    const slugs = [...new Set([...Object.keys(DEFAULT_PRICE_RANGES), ...bySlug.keys()])];
    setRows(slugs.map((slug) => {
      const srv = bySlug.get(slug);
      const base = srv ?? { ...DEFAULT_PRICE_RANGES[slug], nameAr: null, nameEn: null, updatedAt: null };
      return {
        slug,
        nameAr: base.nameAr ?? metaNames[slug]?.nameAr ?? null,
        nameEn: base.nameEn ?? metaNames[slug]?.nameEn ?? null,
        midMin: base.midMin, midMax: base.midMax, highInclusive: !!base.highInclusive,
        updatedAt: base.updatedAt ?? null,
        fromServer: !!srv,
        draftMin: String(base.midMin), draftMax: String(base.midMax),
      };
    }));
    if (analyticsRes.status === "fulfilled") { setAnalytics(analyticsRes.value); setAnalyticsError(null); }
    else { setAnalytics(null); setAnalyticsError(t(errorMessageKey(analyticsRes.reason))); }
  }, []); // eslint-disable-line
  useEffect(() => { void load(); }, [load]);

  const setDraft = (slug, key, value) =>
    setRows((rs) => rs?.map((r) => (r.slug === slug ? { ...r, [key]: value } : r)));

  const save = async (row) => {
    const min = Number(row.draftMin), max = Number(row.draftMax);
    const invalid = row.draftMin === "" || row.draftMax === ""
      || !Number.isFinite(min) || !Number.isFinite(max) || min < 0 || !(max > min);
    if (invalid) {
      setRowErrors((e) => ({ ...e, [row.slug]: ar
        ? "لازم الحد الأدنى ≥ 0 والحد الأقصى أكبر من الأدنى"
        : "Min must be ≥ 0 and max must be greater than min" }));
      return;
    }
    if (busyRef.current) return;
    busyRef.current = true; setBusySlug(row.slug); setNotice(null);
    setRowErrors((e) => ({ ...e, [row.slug]: undefined }));
    try {
      await patchPriceRange(row.slug, min, max);
      setNotice(t("admin.saved"));
      await load(); // fresh bounds + updated_at + reclassified analytics
    } catch (e) {
      setRowErrors((errs) => ({ ...errs, [row.slug]: t(errorMessageKey(e)) }));
    } finally { busyRef.current = false; setBusySlug(null); }
  };

  const reset = async () => {
    if (busyRef.current) return;
    const ok = window.confirm(ar
      ? "استعادة حدود النطاقات الافتراضية لكل الفئات؟"
      : "Restore the default price ranges for all categories?");
    if (!ok) return;
    busyRef.current = true; setBusySlug("__reset__"); setNotice(null); setError(null);
    try {
      await resetPriceRanges();
      setNotice(t("admin.saved"));
      await load();
    } catch (e) { setError(t(errorMessageKey(e))); }
    finally { busyRef.current = false; setBusySlug(null); }
  };

  const nameOf = (r) => (ar ? r.nameAr ?? r.nameEn : r.nameEn ?? r.nameAr) ?? r.slug;

  return (
    <div className="price-ranges-page">
      <AdminTitle titleKey="pages.adminPriceRanges" />
      <p className="admin-note">
        {ar
          ? "التصنيف بيتحسب تلقائيًا من تكلفة شراء المنتج من المورد مقارنة بنطاق فئته: داخل النطاق = فئة سعرية متوسطة، فوقه = فئة سعرية عالية، تحته = أقل من النطاق، ومن غير تكلفة = غير مصنف. ده تصنيف سعر شراء، مش ضمان جودة."
          : "Classification is computed automatically from each product's supplier purchase cost against its category range: inside = Mid Price Segment, above = High Price Segment, below = Below Range, no cost = Unclassified. It is a purchase-price segment, not a quality guarantee."}
      </p>
      {notice && <p role="status" className="admin-notice">{notice}</p>}
      {error && <p role="alert" className="admin-alert">{error}</p>}
      <div className="admin-toolbar price-ranges-toolbar">
        <button type="button" className="btn btn-secondary btn-md" disabled={busySlug !== null} onClick={reset}>
          {ar ? "استعادة الافتراضي" : "Restore defaults"}
        </button>
      </div>

      <AdminState loading={!rows && !error} empty={!!rows && rows.length === 0} />
      {rows && rows.length > 0 && (
        <TableWrap>
          <thead><tr>
            <th>{t("admin.colCategory")}</th>
            <th>{ar ? "الحد الأدنى للمتوسط (ج.م)" : "Mid min (EGP)"}</th>
            <th>{ar ? "الحد الأقصى للمتوسط (ج.م)" : "Mid max (EGP)"}</th>
            <th>{ar ? "الفئة العالية" : "High segment"}</th>
            <th>{ar ? "آخر تحديث" : "Last updated"}</th>
            <th>{t("admin.actions")}</th>
          </tr></thead>
          <tbody>{rows.map((r) => {
            const draftMax = Number(r.draftMax);
            const highBound = Number.isFinite(draftMax) && r.draftMax !== "" ? draftMax : r.midMax;
            const dirty = Number(r.draftMin) !== r.midMin || Number(r.draftMax) !== r.midMax;
            return (
              <tr key={r.slug}>
                <td>
                  {nameOf(r)}
                  <br /><span className="ltr-isolate price-ranges-slug">{r.slug}</span>
                  {!r.fromServer && (
                    <><br /><span className="admin-segment admin-segment-unclassified">
                      {ar ? "افتراضي — غير محمّل من الخادم" : "Default — not loaded from server"}
                    </span></>
                  )}
                </td>
                <td>
                  <input className="admin-inline-input price-ranges-input" type="number" min="0" step="0.01"
                    aria-label={`${nameOf(r)} — ${ar ? "الحد الأدنى" : "Mid min"}`}
                    value={r.draftMin} onChange={(e) => setDraft(r.slug, "draftMin", e.target.value)} />
                </td>
                <td>
                  <input className="admin-inline-input price-ranges-input" type="number" min="0" step="0.01"
                    aria-label={`${nameOf(r)} — ${ar ? "الحد الأقصى" : "Mid max"}`}
                    value={r.draftMax} onChange={(e) => setDraft(r.slug, "draftMax", e.target.value)} />
                </td>
                <td><span className="ltr-isolate">{r.highInclusive ? "≥" : ">"} <Num value={highBound} /></span> {ar ? "ج.م" : "EGP"}</td>
                <td><DateTime value={r.updatedAt} /></td>
                <td>
                  <button type="button" className="btn btn-primary btn-sm" disabled={busySlug !== null || !dirty}
                    onClick={() => save(r)}>
                    {t("admin.save")}
                  </button>
                  {rowErrors[r.slug] && <><br /><span role="alert" className="admin-alert-inline">{rowErrors[r.slug]}</span></>}
                </td>
              </tr>
            );
          })}</tbody>
        </TableWrap>
      )}

      <Section title={ar ? "تحليلات التصنيف" : "Classification analytics"}>
        {analyticsError && <p role="alert" className="admin-alert">{analyticsError}</p>}
        {!analytics && !analyticsError && <p role="status" className="admin-empty">{t("admin.loading")}</p>}
        {analytics && (
          <>
            <div className="price-ranges-counts">
              {QUALITY_CLASSES.map((cls) => (
                <article key={cls} className="price-ranges-count-card">
                  <span className={`admin-segment admin-segment-${cls.toLowerCase().replace("_", "-")}`}>
                    {qualityLabel(cls, locale)}
                  </span>
                  <strong className="price-ranges-count-value"><Num value={analytics.counts[cls]} /></strong>
                  <span className="price-ranges-avg">
                    {ar ? "متوسط تكلفة الشراء" : "Avg purchase cost"}:{" "}
                    {analytics.avgCost[cls] === null ? "—" : <Money value={analytics.avgCost[cls]} />}
                  </span>
                </article>
              ))}
            </div>

            <h3 className="price-ranges-subtitle">{ar ? "التوزيع لكل فئة" : "Distribution by category"}</h3>
            {analytics.byCategory.length === 0
              ? <p className="admin-empty">{t("admin.noDataYet")}</p>
              : (
                <TableWrap>
                  <thead><tr>
                    <th>{t("admin.colCategory")}</th>
                    {QUALITY_CLASSES.map((cls) => <th key={cls}>{qualityLabel(cls, locale)}</th>)}
                    <th>{ar ? "الإجمالي" : "Total"}</th>
                  </tr></thead>
                  <tbody>{analytics.byCategory.map((c) => (
                    <tr key={c.slug || nameOf(c)}>
                      <td>{nameOf(c)}</td>
                      {QUALITY_CLASSES.map((cls) => <td key={cls}><Num value={c.counts[cls]} /></td>)}
                      <td><Num value={QUALITY_CLASSES.reduce((n, cls) => n + (c.counts[cls] || 0), 0)} /></td>
                    </tr>
                  ))}</tbody>
                </TableWrap>
              )}

            <h3 className="price-ranges-subtitle">{ar ? "آخر تغييرات التصنيف" : "Recent classification changes"}</h3>
            {analytics.recentChanges.length === 0
              ? <p className="admin-empty">{t("admin.noDataYet")}</p>
              : (
                <TableWrap>
                  <thead><tr>
                    <th>{t("admin.colName")}</th><th>{ar ? "من" : "From"}</th><th>{ar ? "إلى" : "To"}</th>
                    <th>{t("admin.colCost")}</th><th>{t("admin.colDateTime")}</th>
                  </tr></thead>
                  <tbody>{analytics.recentChanges.map((c, i) => (
                    <tr key={`${c.productSlug ?? c.productName ?? i}-${i}`}>
                      <td>{dash(c.productName ?? c.productSlug)}</td>
                      <td>{c.from ? qualityLabel(c.from, locale) : "—"}</td>
                      <td>{c.to ? qualityLabel(c.to, locale) : "—"}</td>
                      <td><Money value={c.cost} /></td>
                      <td><DateTime value={c.changedAt} /></td>
                    </tr>
                  ))}</tbody>
                </TableWrap>
              )}
          </>
        )}
      </Section>
    </div>
  );
}
