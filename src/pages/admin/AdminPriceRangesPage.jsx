import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { errorMessageKey } from "../../services/api/client.ts";
import { getCatalogMeta } from "../../services/api/adminApi.ts";
import {
  applyBulkClassification, getClassificationAnalytics, getPriceRanges,
  patchPriceRange, previewBulkClassification, resetPriceRanges,
} from "../../services/api/classificationApi.ts";
import { DEFAULT_PRICE_RANGES, QUALITY_CLASSES, qualityLabel } from "../../domain/quality/quality.ts";
import { AdminState, AdminTitle, DateTime, Money, Num, Section, TableWrap } from "./adminShared.jsx";
import { dash } from "./adminHelpers.ts";
import "./AdminPriceRangesPage.css";

// نطاقات الأسعار والتصنيف — owner dashboard for the classification
// system (2026-12-24, completed same day). Classification is
// computed server-side from the supplier purchase cost against the
// per-category range; customer wording is quality (جودة متوسطة /
// جودة عالية). This page: summary counts, per-category
// distribution, recent changes (filterable), bulk classification
// with mandatory preview before apply, and editable ranges.
// Rows the server did not return fall back to the brief's defaults,
// clearly marked, never presented as saved.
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
  // Dashboard filters (distribution + recent changes).
  const [filterCategory, setFilterCategory] = useState("");
  const [filterSegment, setFilterSegment] = useState("");
  // Bulk classification scope + preview (apply needs a fresh preview
  // for the exact current scope — changing scope clears it).
  const [bulkCategory, setBulkCategory] = useState("");
  const [bulkSegment, setBulkSegment] = useState("UNCLASSIFIED");
  const [bulkPreview, setBulkPreview] = useState(null);
  const [bulkError, setBulkError] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);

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
      const fallback = DEFAULT_PRICE_RANGES[slug];
      const configured = srv ? srv.configured : false;
      const midMin = configured ? srv.midMin : fallback?.midMin ?? null;
      const midMax = configured ? srv.midMax : fallback?.midMax ?? null;
      return {
        slug,
        nameAr: srv?.nameAr ?? metaNames[slug]?.nameAr ?? null,
        nameEn: srv?.nameEn ?? metaNames[slug]?.nameEn ?? null,
        midMin, midMax,
        highInclusive: srv?.highInclusive ?? fallback?.highInclusive ?? false,
        updatedAt: srv?.updatedAt ?? null,
        fromServer: !!srv,
        configured,
        counts: srv?.counts ?? null,
        productCount: srv?.productCount ?? null,
        draftMin: midMin === null ? "" : String(midMin),
        draftMax: midMax === null ? "" : String(midMax),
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
      setRowErrors((e) => ({ ...e, [row.slug]: t("admin.classInvalidRange") }));
      return;
    }
    if (busyRef.current) return;
    busyRef.current = true; setBusySlug(row.slug); setNotice(null);
    setRowErrors((e) => ({ ...e, [row.slug]: undefined }));
    try {
      await patchPriceRange(row.slug, min, max);
      setNotice(t("admin.saved"));
      setBulkPreview(null);
      await load(); // fresh bounds + updated_at + reclassified analytics
    } catch (e) {
      setRowErrors((errs) => ({ ...errs, [row.slug]: t(errorMessageKey(e)) }));
    } finally { busyRef.current = false; setBusySlug(null); }
  };

  const reset = async () => {
    if (busyRef.current) return;
    if (!window.confirm(t("admin.classConfirmReset"))) return;
    busyRef.current = true; setBusySlug("__reset__"); setNotice(null); setError(null);
    try {
      await resetPriceRanges();
      setNotice(t("admin.saved"));
      setBulkPreview(null);
      await load();
    } catch (e) { setError(t(errorMessageKey(e))); }
    finally { busyRef.current = false; setBusySlug(null); }
  };

  const changeBulkScope = (setter) => (value) => {
    setter(value);
    setBulkPreview(null); // stale preview can never be applied
    setBulkError(null);
  };

  const runPreview = async () => {
    if (bulkBusy) return;
    setBulkBusy(true); setBulkError(null); setNotice(null);
    try {
      const plan = await previewBulkClassification(
        bulkCategory || null, bulkSegment || null);
      setBulkPreview(plan);
    } catch (e) { setBulkError(t(errorMessageKey(e))); }
    finally { setBulkBusy(false); }
  };

  const runApply = async () => {
    if (bulkBusy || !bulkPreview) return;
    const ok = window.confirm(
      t("admin.classConfirmApply").replace("{count}", String(bulkPreview.wouldChange)));
    if (!ok) return;
    setBulkBusy(true); setBulkError(null); setNotice(null);
    try {
      const result = await applyBulkClassification(
        bulkCategory || null, bulkSegment || null);
      setNotice(t("admin.classApplied").replace(
        "{count}", String(result.applied ?? result.wouldChange)));
      setBulkPreview(null);
      await load();
    } catch (e) { setBulkError(t(errorMessageKey(e))); }
    finally { setBulkBusy(false); }
  };

  const nameOf = (r) => (ar ? r.nameAr ?? r.nameEn : r.nameEn ?? r.nameAr) ?? r.slug;
  const categoryOptions = useMemo(
    () => (rows ?? []).filter((r) => r.fromServer || r.productCount),
    [rows]);
  const distribution = useMemo(() => {
    if (!analytics) return [];
    return analytics.byCategory.filter((c) =>
      (!filterCategory || c.slug === filterCategory)
      && (!filterSegment || (c.counts[filterSegment] ?? 0) > 0));
  }, [analytics, filterCategory, filterSegment]);
  const recentChanges = useMemo(() => {
    if (!analytics) return [];
    return analytics.recentChanges.filter((c) =>
      (!filterCategory || c.categorySlug === filterCategory)
      && (!filterSegment || c.to === filterSegment));
  }, [analytics, filterCategory, filterSegment]);

  const segmentBadge = (cls) => (
    <span className={`admin-segment admin-segment-${cls.toLowerCase().replace("_", "-")}`}>
      {qualityLabel(cls, locale)}
    </span>
  );

  return (
    <div className="price-ranges-page">
      <AdminTitle titleKey="pages.adminPriceRanges" />
      <p className="admin-note">{t("admin.classNote")}</p>
      {notice && <p role="status" className="admin-notice">{notice}</p>}
      {error && <p role="alert" className="admin-alert">{error}</p>}

      <Section title={t("admin.classDashboard")}>
        {analyticsError && <p role="alert" className="admin-alert">{analyticsError}</p>}
        {!analytics && !analyticsError && <p role="status" className="admin-empty">{t("admin.loading")}</p>}
        {analytics && (
          <>
            <div className="price-ranges-counts">
              <article className="price-ranges-count-card">
                <span className="price-ranges-count-label">{t("admin.classTotalProducts")}</span>
                <strong className="price-ranges-count-value">
                  <Num value={analytics.totalProducts
                    ?? QUALITY_CLASSES.reduce((n, cls) => n + (analytics.counts[cls] || 0), 0)} />
                </strong>
              </article>
              {QUALITY_CLASSES.map((cls) => (
                <article key={cls} className="price-ranges-count-card">
                  {segmentBadge(cls)}
                  <strong className="price-ranges-count-value"><Num value={analytics.counts[cls]} /></strong>
                  <span className="price-ranges-avg">
                    {t("admin.classAvgCost")}:{" "}
                    {analytics.avgCost[cls] === null ? "—" : <Money value={analytics.avgCost[cls]} />}
                  </span>
                </article>
              ))}
              <article className="price-ranges-count-card price-ranges-count-alert">
                <span className="price-ranges-count-label">{t("admin.classMissingCost")}</span>
                <strong className="price-ranges-count-value"><Num value={analytics.missingCostCount} /></strong>
              </article>
            </div>

            <div className="admin-filters price-ranges-filters">
              <label>
                {t("admin.colCategory")}
                <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
                  <option value="">{t("admin.classAllCategories")}</option>
                  {categoryOptions.map((r) => (
                    <option key={r.slug} value={r.slug}>{nameOf(r)}</option>
                  ))}
                </select>
              </label>
              <label>
                {t("admin.classFilterSegment")}
                <select value={filterSegment} onChange={(e) => setFilterSegment(e.target.value)}>
                  <option value="">{t("admin.classAllSegments")}</option>
                  {QUALITY_CLASSES.map((cls) => (
                    <option key={cls} value={cls}>{qualityLabel(cls, locale)}</option>
                  ))}
                </select>
              </label>
            </div>

            <h3 className="price-ranges-subtitle">{t("admin.classByCategory")}</h3>
            {distribution.length === 0
              ? <p className="admin-empty">{t("admin.noDataYet")}</p>
              : (
                <TableWrap>
                  <thead><tr>
                    <th>{t("admin.colCategory")}</th>
                    {QUALITY_CLASSES.map((cls) => <th key={cls}>{qualityLabel(cls, locale)}</th>)}
                    <th>{t("admin.classMissingCost")}</th>
                    <th>{t("admin.colTotal")}</th>
                  </tr></thead>
                  <tbody>{distribution.map((c) => (
                    <tr key={c.slug || nameOf(c)}>
                      <td>{nameOf(c)}<br /><span className="ltr-isolate price-ranges-slug">{c.slug}</span></td>
                      {QUALITY_CLASSES.map((cls) => <td key={cls}><Num value={c.counts[cls]} /></td>)}
                      <td><Num value={c.missingCostCount} /></td>
                      <td><Num value={c.total
                        ?? QUALITY_CLASSES.reduce((n, cls) => n + (c.counts[cls] || 0), 0)} /></td>
                    </tr>
                  ))}</tbody>
                </TableWrap>
              )}

            <h3 className="price-ranges-subtitle">{t("admin.classRecentChanges")}</h3>
            <p className="admin-note">{t("admin.classRecentNote")}</p>
            {recentChanges.length === 0
              ? <p className="admin-empty">{t("admin.noDataYet")}</p>
              : (
                <TableWrap>
                  <thead><tr>
                    <th>{t("admin.colName")}</th><th>{t("admin.colCategory")}</th>
                    <th>{t("admin.classFrom")}</th><th>{t("admin.classTo")}</th>
                    <th>{t("admin.colCost")}</th><th>{t("admin.colDateTime")}</th>
                  </tr></thead>
                  <tbody>{recentChanges.map((c, i) => (
                    <tr key={`${c.sku ?? c.productSlug ?? c.productName ?? i}-${i}`}>
                      <td>{dash(c.productName ?? c.productSlug)}
                        {c.sku && <><br /><span className="ltr-isolate price-ranges-slug">{c.sku}</span></>}</td>
                      <td>{dash(ar ? c.categoryNameAr ?? c.categoryNameEn : c.categoryNameEn ?? c.categoryNameAr)}</td>
                      <td>{c.from ? segmentBadge(c.from) : "—"}</td>
                      <td>{c.to ? segmentBadge(c.to) : "—"}</td>
                      <td><Money value={c.cost} /></td>
                      <td><DateTime value={c.changedAt} /></td>
                    </tr>
                  ))}</tbody>
                </TableWrap>
              )}
          </>
        )}
      </Section>

      <Section title={t("admin.classBulkTitle")}>
        <p className="admin-note">{t("admin.classBulkNote")}</p>
        {bulkError && <p role="alert" className="admin-alert">{bulkError}</p>}
        <div className="admin-filters price-ranges-filters">
          <label>
            {t("admin.colCategory")}
            <select value={bulkCategory}
              onChange={(e) => changeBulkScope(setBulkCategory)(e.target.value)}>
              <option value="">{t("admin.classAllCategories")}</option>
              {categoryOptions.map((r) => (
                <option key={r.slug} value={r.slug}>{nameOf(r)}</option>
              ))}
            </select>
          </label>
          <label>
            {t("admin.classFilterSegment")}
            <select value={bulkSegment}
              onChange={(e) => changeBulkScope(setBulkSegment)(e.target.value)}>
              <option value="">{t("admin.classAllSegments")}</option>
              {QUALITY_CLASSES.map((cls) => (
                <option key={cls} value={cls}>{qualityLabel(cls, locale)}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="admin-toolbar price-ranges-toolbar">
          <button type="button" className="btn btn-secondary btn-md"
            disabled={bulkBusy} onClick={runPreview}>
            {t("admin.classPreview")}
          </button>
          <button type="button" className="btn btn-primary btn-md"
            disabled={bulkBusy || !bulkPreview || bulkPreview.wouldChange === 0}
            onClick={runApply}>
            {t("admin.classApplyBulk")}
          </button>
        </div>
        {!bulkPreview && <p className="admin-note">{t("admin.classPreviewFirst")}</p>}
        {bulkPreview && (
          <>
            <p role="status" className="price-ranges-bulk-summary">
              <Num value={bulkPreview.totalExamined} /> {t("admin.classExamined")}
              {" · "}<Num value={bulkPreview.wouldChange} /> {t("admin.classWouldChange")}
              {" · "}<Num value={bulkPreview.unchanged} /> {t("admin.classUnchanged")}
              {" · "}<Num value={bulkPreview.missingCostCount} /> {t("admin.classMissingCost")}
            </p>
            {bulkPreview.changes.length > 0 && (
              <div className="price-ranges-bulk-table">
                <TableWrap>
                  <thead><tr>
                    <th>{t("admin.colName")}</th><th>{t("admin.colCategory")}</th>
                    <th>{t("admin.colCost")}</th>
                    <th>{t("admin.classFrom")}</th><th>{t("admin.classTo")}</th>
                  </tr></thead>
                  <tbody>{bulkPreview.changes.map((c, i) => (
                    <tr key={`${c.productId ?? c.sku ?? i}-${i}`}>
                      <td>{dash(ar ? c.productNameAr ?? c.productName : c.productName ?? c.productNameAr)}
                        {c.sku && <><br /><span className="ltr-isolate price-ranges-slug">{c.sku}</span></>}</td>
                      <td>{dash(ar ? c.categoryNameAr ?? c.categoryNameEn : c.categoryNameEn ?? c.categoryNameAr)}</td>
                      <td><Money value={c.cost} /></td>
                      <td>{segmentBadge(c.from)}</td>
                      <td>{segmentBadge(c.to)}</td>
                    </tr>
                  ))}</tbody>
                </TableWrap>
              </div>
            )}
          </>
        )}
      </Section>

      <div className="admin-toolbar price-ranges-toolbar">
        <button type="button" className="btn btn-secondary btn-md" disabled={busySlug !== null} onClick={reset}>
          {t("admin.classRestoreDefaults")}
        </button>
      </div>

      <AdminState loading={!rows && !error} empty={!!rows && rows.length === 0} />
      {rows && rows.length > 0 && (
        <TableWrap>
          <thead><tr>
            <th>{t("admin.colCategory")}</th>
            <th>{t("admin.classMidMin")}</th>
            <th>{t("admin.classMidMax")}</th>
            <th>{t("admin.classHighBound")}</th>
            <th>{t("admin.classCounts")}</th>
            <th>{t("admin.classLastUpdated")}</th>
            <th>{t("admin.actions")}</th>
          </tr></thead>
          <tbody>{rows.map((r) => {
            const draftMax = Number(r.draftMax);
            const highBound = r.draftMax !== "" && Number.isFinite(draftMax) ? draftMax : r.midMax;
            const dirty = !r.configured
              || Number(r.draftMin) !== r.midMin || Number(r.draftMax) !== r.midMax;
            return (
              <tr key={r.slug}>
                <td>
                  {nameOf(r)}
                  <br /><span className="ltr-isolate price-ranges-slug">{r.slug}</span>
                  {!r.fromServer && (
                    <><br /><span className="admin-segment admin-segment-unclassified">
                      {t("admin.classDefaultNotLoaded")}
                    </span></>
                  )}
                  {r.fromServer && !r.configured && (
                    <><br /><span className="admin-segment admin-segment-unclassified">
                      {t("admin.classNotConfigured")}
                    </span></>
                  )}
                </td>
                <td>
                  <input className="admin-inline-input price-ranges-input" type="number" min="0" step="0.01"
                    aria-label={`${nameOf(r)} — ${t("admin.classMidMin")}`}
                    value={r.draftMin} onChange={(e) => setDraft(r.slug, "draftMin", e.target.value)} />
                </td>
                <td>
                  <input className="admin-inline-input price-ranges-input" type="number" min="0" step="0.01"
                    aria-label={`${nameOf(r)} — ${t("admin.classMidMax")}`}
                    value={r.draftMax} onChange={(e) => setDraft(r.slug, "draftMax", e.target.value)} />
                </td>
                <td>{highBound === null || highBound === undefined
                  ? "—"
                  : <><span className="ltr-isolate">{r.highInclusive ? "≥" : ">"} <Num value={highBound} /></span> {ar ? "ج.م" : "EGP"}</>}</td>
                <td>
                  {r.counts
                    ? <span className="price-ranges-row-counts">
                        {QUALITY_CLASSES.map((cls) => (
                          <span key={cls} title={qualityLabel(cls, locale)}>
                            {qualityLabel(cls, locale)}: <Num value={r.counts[cls]} />
                          </span>
                        ))}
                      </span>
                    : "—"}
                </td>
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
    </div>
  );
}
