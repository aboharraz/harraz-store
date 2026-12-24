import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { apiFetch, errorMessageKey, fieldErrors } from "../../services/api/client.ts";
import {
  listAdminProducts, patchAdminProductStatus, downloadAdminProductsCsv, getCatalogMeta, pick,
} from "../../services/api/adminApi.ts";
import { AdminTitle, AdminState, Money, Num, Pagination, ProductStatus, TableWrap } from "./adminShared.jsx";
import { dash } from "./adminHelpers.ts";
import {
  DEFAULT_PRICE_RANGES, QUALITY_CLASSES, classifyPreview, normalizeQuality, qualityHeading, qualityLabel,
} from "../../domain/quality/quality.ts";
import { getPriceRanges, rangesBySlug } from "../../services/api/classificationApi.ts";
import { profitPreview } from "../../domain/pricing/pricing.ts";
import { SUPPLIER_CODES, SUPPLIER_NAMES, normalizeSupplierCode } from "../../domain/supplier/supplier.ts";

// المنتجات — full admin table over GET /admin/products/ (search /
// status / category / brand filters, sort, server pagination), CSV
// export (Excel-compatible; no xlsx library in the bundle), inline
// status toggle via PATCH /admin/products/<id>/status/, plus the existing
// create/edit form (catalog write API) kept working.
const PAGE_SIZE = 25;
const SORTS = [
  ["-created_at", "admin.sortNewest"], ["created_at", "admin.sortOldest"],
  ["base_price", "admin.sortPriceAsc"], ["-base_price", "admin.sortPriceDesc"],
  ["name", "admin.sortNameAsc"], ["-name", "admin.sortNameDesc"],
  ["sku", "admin.colSku"],
];
// quality_class is READ-ONLY (computed server-side from supplier cost
// vs the category range) — never in the form body. server_quality only
// seeds the preview when no cost is typed yet.
const emptyForm = { name: "", name_ar: "", slug: "", sku: "", category: "", brand: "", description: "", base_price: "", wholesale_price: "", compare_at_price: "", min_wholesale_qty: 30, status: "DRAFT", is_featured: false, supplier_code: "", supplier_name: "", cost_price: "", stock_quantity: null, server_quality: "UNCLASSIFIED" };
const nameOf = (v, locale) => {
  if (v && typeof v === "object") return (locale === "ar" && v.name_ar) || v.name || v.slug || "—";
  return dash(v);
};

export function AdminProductsPage() {
  const { t, locale } = useLocale();
  const [params, setParams] = useState({ q: "", status: "", category: "", brand: "", quality: "", sort: "-created_at", page: 1 });
  const [draftQ, setDraftQ] = useState("");
  const [data, setData] = useState(null);
  const [meta, setMeta] = useState({ categories: [], brands: [] });
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [fieldErrs, setFieldErrs] = useState({});
  const [loadedRanges, setLoadedRanges] = useState(null); // owner ranges; null = defaults
  const [stockAdj, setStockAdj] = useState({ delta: "", reason: "" });
  const busyRef = useRef(false);

  const load = useCallback(() => {
    listAdminProducts({ ...params, page_size: PAGE_SIZE })
      .then((d) => { setError(null); setData(d); })
      .catch((e) => { setData({ count: 0, results: [] }); setError(t(errorMessageKey(e))); });
  }, [params]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    getCatalogMeta()
      .then((m) => setMeta({
        categories: Array.isArray(m?.categories) ? m.categories : [],
        brands: Array.isArray(m?.brands) ? m.brands : [],
      }))
      .catch(() => { /* filter options are best-effort; table still works */ });
  }, []);

  useEffect(() => {
    // Owner price ranges for the instant classification preview;
    // best-effort — DEFAULT_PRICE_RANGES preview until/if they load.
    getPriceRanges().then((rows) => { if (rows.length) setLoadedRanges(rangesBySlug(rows)); }).catch(() => {});
  }, []);

  const setParam = (k, v) => setParams((p) => ({ ...p, [k]: v, page: k === "page" ? v : 1 }));

  const toggleStatus = async (row, status) => {
    if (busyRef.current || status === row.status) return;
    busyRef.current = true; setBusy(true); setError(null); setNotice(null);
    try {
      await patchAdminProductStatus(row.id, status);
      setData((d) => d && ({ ...d, results: d.results.map((r) => (r.id === row.id ? { ...r, status } : r)) }));
      setNotice(t("admin.saved"));
    } catch (e) { setError(t(errorMessageKey(e))); load(); }
    finally { busyRef.current = false; setBusy(false); }
  };

  const changeSupplier = async (row, supplier_code) => {
    if (busyRef.current || supplier_code === (row.supplier_code ?? "")) return;
    busyRef.current = true; setBusy(true); setError(null); setNotice(null);
    try {
      // Staff-only catalog PATCH; server validates the code.
      await apiFetch(`/catalog/products/${encodeURIComponent(String(row.id))}/`, {
        method: "PATCH", body: JSON.stringify({ supplier_code }),
      });
      setData((d) => d && ({ ...d, results: d.results.map((r) => (r.id === row.id ? { ...r, supplier_code } : r)) }));
      setNotice(t("admin.saved"));
    } catch (e) { setError(t(errorMessageKey(e))); load(); }
    finally { busyRef.current = false; setBusy(false); }
  };

  const exportCsv = async () => {
    setExporting(true); setError(null);
    try { await downloadAdminProductsCsv(params); }
    catch (e) { setError(t(errorMessageKey(e))); }
    finally { setExporting(false); }
  };

  const openEdit = async (row) => {
    // Admin rows are summary-shaped; fetch the full product for editing.
    try {
      const p = await apiFetch(`/catalog/products/${encodeURIComponent(String(row.id))}/`);
      setForm({
        id: p.id, name: p.name ?? "", name_ar: p.name_ar ?? "", slug: p.slug ?? "", sku: p.sku ?? "",
        category: p.category ?? "", brand: p.brand ?? "", description: p.description ?? "",
        base_price: p.base_price ?? "", wholesale_price: p.wholesale_price ?? "",
        compare_at_price: p.compare_at_price ?? "", min_wholesale_qty: p.min_wholesale_qty ?? 30,
        status: p.status ?? "DRAFT", is_featured: !!p.is_featured,
        supplier_code: normalizeSupplierCode(p.supplier_code) ?? "",
        supplier_name: p.supplier_name ?? row.supplier_name ?? "",
        cost_price: p.cost_price ?? row.cost_price ?? "",
        stock_quantity: p.stock_quantity ?? row.stock_quantity ?? row.stock ?? null,
        server_quality: normalizeQuality(p.quality_class ?? p.price_segment ?? row.quality_class ?? row.price_segment),
      });
      setStockAdj({ delta: "", reason: "" });
    } catch (e) { setError(t(errorMessageKey(e))); }
  };
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  const adjustStock = async () => {
    const delta = Number(stockAdj.delta);
    if (busyRef.current || !form?.id || !Number.isInteger(delta) || delta === 0 || !stockAdj.reason.trim()) return;
    busyRef.current = true; setBusy(true); setError(null); setNotice(null);
    try {
      await apiFetch("/inventory/stock/adjust/", {
        method: "POST",
        body: JSON.stringify({ product: Number(form.id), delta, reason: stockAdj.reason.trim() }),
      });
      setForm((f) => (f ? { ...f, stock_quantity: (Number(f.stock_quantity) || 0) + delta } : f));
      setStockAdj({ delta: "", reason: "" });
      setNotice(t("admin.saved")); load();
    } catch (e) { setError(t(errorMessageKey(e))); }
    finally { busyRef.current = false; setBusy(false); }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    const base = Number(form.base_price), wholesale = form.wholesale_price ? Number(form.wholesale_price) : null;
    const compare = form.compare_at_price ? Number(form.compare_at_price) : null;
    const errs = {};
    if (!(base > 0)) errs.base_price = t("shop.errorValidation");
    if (wholesale != null && !(wholesale > 0 && wholesale < base)) errs.wholesale_price = t("shop.errorValidation");
    if (compare != null && compare <= base) errs.compare_at_price = t("shop.errorValidation");
    if (!Number.isInteger(Number(form.min_wholesale_qty)) || Number(form.min_wholesale_qty) < 1) errs.min_wholesale_qty = t("shop.errorValidation");
    if (form.cost_price !== "" && form.cost_price != null && !(Number(form.cost_price) >= 0)) errs.cost_price = t("shop.errorValidation");
    setFieldErrs(errs);
    if (Object.keys(errs).length) return;
    busyRef.current = true; setBusy(true); setError(null);
    const body = {
      name: form.name, name_ar: form.name_ar, slug: form.slug, sku: form.sku,
      category: Number(form.category), brand: form.brand ? Number(form.brand) : null,
      description: form.description, base_price: form.base_price,
      wholesale_price: form.wholesale_price || null, compare_at_price: form.compare_at_price || null,
      min_wholesale_qty: Number(form.min_wholesale_qty), status: form.status, is_featured: form.is_featured, supplier_code: form.supplier_code ?? "",
      supplier_name: form.supplier_name ?? "",
      cost_price: form.cost_price === "" || form.cost_price == null ? null : form.cost_price,
    };
    try {
      await apiFetch(form.id ? `/catalog/products/${encodeURIComponent(String(form.id))}/` : "/catalog/products/", {
        method: form.id ? "PATCH" : "POST", body: JSON.stringify(body),
      });
      setForm(null); setNotice(t("admin.saved")); load();
    } catch (err) {
      const fields = fieldErrors(err);
      if (Object.keys(fields).length) setFieldErrs(fields);
      else setError(t(errorMessageKey(err)));
    } finally { busyRef.current = false; setBusy(false); }
  };

  const rows = data?.results ?? null;
  // Instant read-only preview: category slug (form holds the id) +
  // typed cost against owner-loaded ranges (defaults until loaded).
  const formCategorySlug = form
    ? meta.categories.find((c) => String(c.id) === String(form.category))?.slug ?? ""
    : "";
  const previewClass = !form ? "UNCLASSIFIED"
    : form.cost_price === "" || form.cost_price == null
      ? normalizeQuality(form.server_quality)
      : classifyPreview(formCategorySlug, form.cost_price, { ...DEFAULT_PRICE_RANGES, ...(loadedRanges ?? {}) });
  const formProfit = form ? profitPreview(form.base_price, form.cost_price) : { profit: null, marginPct: null };
  return (
    <div>
      <AdminTitle titleKey="pages.adminProducts" />
      {notice && <p role="status" className="admin-notice">{notice}</p>}
      <form className="admin-filters" onSubmit={(e) => { e.preventDefault(); setParam("q", draftQ.trim()); }}>
        <label>{t("admin.search")}
          <input type="search" value={draftQ} onChange={(e) => setDraftQ(e.target.value)} placeholder={t("admin.searchPlaceholder")} />
        </label>
        <label>{t("admin.status")}
          <select value={params.status} onChange={(e) => setParam("status", e.target.value)}>
            <option value="">{t("admin.all")}</option>
            <option value="ACTIVE">{t("admin.statusActive")}</option>
            <option value="DRAFT">{t("admin.statusDraft")}</option>
            <option value="ARCHIVED">{t("admin.statusArchived")}</option>
          </select>
        </label>
        <label>{t("admin.colCategory")}
          <select value={params.category} onChange={(e) => setParam("category", e.target.value)}>
            <option value="">{t("admin.all")}</option>
            {meta.categories.map((c) => <option key={c.id ?? c.slug} value={c.slug ?? c.id}>{locale === "ar" && c.name_ar ? c.name_ar : c.name}</option>)}
          </select>
        </label>
        <label>{t("admin.colBrand")}
          <select value={params.brand} onChange={(e) => setParam("brand", e.target.value)}>
            <option value="">{t("admin.all")}</option>
            {meta.brands.map((b) => <option key={b.id ?? b.slug ?? b.name} value={b.slug ?? b.id ?? b.name}>{locale === "ar" && b.name_ar ? b.name_ar : b.name}</option>)}
          </select>
        </label>
        <label>{qualityHeading(locale)}
          <select value={params.quality} onChange={(e) => setParam("quality", e.target.value)}>
            <option value="">{t("admin.all")}</option>
            {QUALITY_CLASSES.map((q) => <option key={q} value={q}>{qualityLabel(q, locale)}</option>)}
          </select>
        </label>
        <label>{t("admin.sort")}
          <select value={params.sort} onChange={(e) => setParam("sort", e.target.value)}>
            {SORTS.map(([v, k]) => <option key={v || "default"} value={v}>{t(k)}</option>)}
          </select>
        </label>
        <button type="submit" className="btn btn-primary btn-md">{t("admin.applyFilters")}</button>
        <button type="button" className="btn btn-secondary btn-md" disabled={exporting} onClick={exportCsv}>
          {exporting ? t("admin.exporting") : t("admin.exportCsv")}
        </button>
        <button type="button" className="btn btn-secondary btn-md" onClick={() => setForm({ ...emptyForm })}>{t("admin.addProduct")}</button>
      </form>
      {Object.entries(fieldErrs).map(([k, v]) => <p key={k} role="alert" className="admin-alert">{k}: {v}</p>)}
      {form && (
        <form className="admin-form" onSubmit={submit} style={{ marginInline: "auto", textAlign: "center" }}>
          <label>{t("admin.nameEn")}<input required value={form.name} onChange={set("name")} /></label>
          <label>{t("admin.nameAr")}<input value={form.name_ar} onChange={set("name_ar")} /></label>
          <label>Slug<input required value={form.slug} onChange={set("slug")} /></label>
          <label>{t("admin.colSku")}<input required value={form.sku} onChange={set("sku")} /></label>
          <label>{t("admin.colCategory")}
            <select required value={form.category} onChange={set("category")}>
              <option value="">—</option>
              {meta.categories.map((c) => <option key={c.id} value={c.id}>{locale === "ar" && c.name_ar ? c.name_ar : c.name}</option>)}
            </select></label>
          <label>{t("admin.colBrand")}
            <select value={form.brand ?? ""} onChange={set("brand")}>
              <option value="">—</option>
              {meta.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select></label>
          <label>{locale === "en" ? "Supplier name" : "اسم المورد"}<input value={form.supplier_name ?? ""} onChange={set("supplier_name")} /></label>
          <label>{locale === "en" ? "Purchase cost (EGP)" : "تكلفة الشراء (ج.م)"}<input type="number" min="0" step="0.01" value={form.cost_price ?? ""} onChange={set("cost_price")} /></label>
          <label>{qualityHeading(locale)} ({locale === "en" ? "automatic, read-only" : "تلقائي، للعرض فقط"})
            <span className={`admin-segment admin-segment-${previewClass.toLowerCase().replace("_", "-")}`} role="status">
              {qualityLabel(previewClass, locale)}
            </span>
            {!loadedRanges && <span className="admin-note">{locale === "en" ? "Preview uses the default ranges" : "المعاينة بالحدود الافتراضية"}</span>}
          </label>
          <label>{t("admin.colPrice")} (EGP)<input required type="number" min="0" step="0.01" value={form.base_price} onChange={set("base_price")} /></label>
          <label>{locale === "en" ? "Profit per unit" : "الربح للوحدة"}
            <span role="status">{formProfit.profit === null ? "—" : <Money value={formProfit.profit} />}</span>
          </label>
          <label>{locale === "en" ? "Profit margin" : "هامش الربح"}
            <span role="status">{formProfit.marginPct === null ? "—" : <span className="ltr-isolate">{formProfit.marginPct.toFixed(1)}%</span>}</span>
          </label>
          <label>{t("admin.colWholesale")} (EGP)<input type="number" min="0" step="0.01" value={form.wholesale_price ?? ""} onChange={set("wholesale_price")} /></label>
          <label>{t("admin.colCompareAt")} (EGP)<input type="number" min="0" step="0.01" value={form.compare_at_price ?? ""} onChange={set("compare_at_price")} /></label>
          <label>{t("admin.colMoq")}<input type="number" min="1" step="1" value={form.min_wholesale_qty} onChange={set("min_wholesale_qty")} /></label>
          <label>{t("admin.status")}
            <select value={form.status} onChange={set("status")}>
              <option value="DRAFT">{t("admin.statusDraft")}</option>
              <option value="ACTIVE">{t("admin.statusActive")}</option>
              <option value="ARCHIVED">{t("admin.statusArchived")}</option>
            </select></label>
          <label>{t("admin.colStock")}
            <span role="status">{form.stock_quantity == null ? "—" : <Num value={form.stock_quantity} />}</span>
          </label>
          {form.id && (
            <label>{locale === "en" ? "Adjust stock (± qty + reason)" : "تعديل المخزون (± كمية + سبب)"}
              <span className="admin-collected-row">
                <input type="number" step="1" aria-label={t("admin.delta")} value={stockAdj.delta}
                  onChange={(e) => setStockAdj((a) => ({ ...a, delta: e.target.value }))} />
                <input aria-label={t("admin.reason")} placeholder={t("admin.reason")} value={stockAdj.reason}
                  onChange={(e) => setStockAdj((a) => ({ ...a, reason: e.target.value }))} />
                <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={adjustStock}>{t("admin.apply")}</button>
              </span>
            </label>
          )}
          <label>{locale === "en" ? "Supplier code" : "رمز الشركة"}
            <select value={form.supplier_code ?? ""} onChange={set("supplier_code")}>
              <option value="">{locale === "en" ? "No code" : "بدون رمز"}</option>
              {SUPPLIER_CODES.map((c) => <option key={c} value={c}>{c} — {SUPPLIER_NAMES[c]}</option>)}
            </select></label>
          <label>Description<textarea value={form.description} onChange={set("description")} rows={3} /></label>
          <div className="admin-toolbar" style={{ justifyContent: "center" }}>
            <button type="submit" className="btn btn-primary btn-md" disabled={busy}>{form.id ? t("admin.save") : t("admin.create")}</button>
            <button type="button" className="btn btn-secondary btn-md" onClick={() => setForm(null)}>{t("admin.cancel")}</button>
          </div>
        </form>
      )}
      <AdminState error={error} loading={!rows && !error} empty={!!rows && rows.length === 0} />
      {rows && rows.length > 0 && (
        <>
          <p className="admin-count-line">{t("admin.totalRows")}: <Num value={data.count} /></p>
          <TableWrap>
            <thead><tr>
              <th>{t("admin.colSku")}</th><th>{t("admin.colName")}</th><th>{t("admin.colCategory")}</th><th>{t("admin.colBrand")}</th>
              <th>{t("admin.colCost")}</th><th>{t("admin.colWholesale")}</th><th>{t("admin.colPrice")}</th><th>{t("admin.colCompareAt")}</th>
              <th>{t("admin.colDiscount")}</th><th>{t("admin.colMoq")}</th><th>{t("admin.colStock")}</th>
              <th>{t("admin.colImages")}</th><th>{t("admin.colVariants")}</th><th>{qualityHeading(locale)}</th><th>{locale === "en" ? "Supplier" : "المورد"}</th><th>{locale === "en" ? "Supplier code" : "رمز الشركة"}</th><th>{locale === "en" ? "Profit/unit" : "الربح/وحدة"}</th><th>{locale === "en" ? "Margin" : "الهامش"}</th><th>{t("admin.colStatus")}</th><th>{t("admin.actions")}</th>
            </tr></thead>
            <tbody>{rows.map((p) => (
              <tr key={p.id ?? p.sku}>
                <td className="ltr-isolate">{dash(p.sku)}</td>
                <td>{dash(locale === "ar" ? pick(p, ["name_ar", "name"]) : pick(p, ["name", "name_ar"]))}</td>
                <td>{nameOf(p.category_name ?? p.category, locale)}</td>
                <td>{nameOf(p.brand_name ?? p.brand, locale)}</td>
                <td><Money value={p.cost_price} /></td>
                <td><Money value={p.wholesale_price} /></td>
                <td><Money value={p.base_price} /></td>
                <td><Money value={p.compare_at_price} /></td>
                <td>{p.discount_pct == null ? "—" : <><Num value={p.discount_pct} />%</>}</td>
                <td><Num value={p.min_wholesale_qty} /></td>
                <td>{p.track_stock === false ? t("admin.no") : <Num value={p.stock ?? p.stock_quantity} />}</td>
                <td><Num value={p.images_count} /></td>
                <td><Num value={p.variants_count} /></td>
                <td>
                  {(() => { const cls = normalizeQuality(p.quality_class ?? p.price_segment); return (
                    <span className={`admin-segment admin-segment-${cls.toLowerCase().replace("_", "-")}`}>{qualityLabel(cls, locale)}</span>
                  ); })()}
                </td>
                <td>{dash(p.supplier_name)}</td>
                <td>
                  <select className="admin-inline-select" disabled={busy}
                    aria-label={locale === "en" ? "Supplier code" : "رمز الشركة"}
                    value={normalizeSupplierCode(p.supplier_code) ?? ""}
                    onChange={(e) => changeSupplier(p, e.target.value)}>
                    <option value="">{locale === "en" ? "No code" : "بدون رمز"}</option>
                    {SUPPLIER_CODES.map((c) => <option key={c} value={c}>{c} — {SUPPLIER_NAMES[c]}</option>)}
                  </select>
                </td>
                <td>{(() => { const fb = profitPreview(p.base_price, p.cost_price);
                  return <Money value={p.profit_per_unit ?? fb.profit} />; })()}</td>
                <td>{(() => { const fb = profitPreview(p.base_price, p.cost_price);
                  const m = p.profit_margin_pct ?? fb.marginPct;
                  return m == null || Number.isNaN(Number(m)) ? "—" : <span className="ltr-isolate">{Number(m).toFixed(1)}%</span>; })()}</td>
                <td>
                  <span className={`admin-badge${String(p.status).toUpperCase() === "ACTIVE" ? " admin-badge-silver" : ""}`}>
                    <ProductStatus code={p.status} />
                  </span>
                </td>
                <td>
                  <select className="admin-inline-select" aria-label={t("admin.toggleStatus")} disabled={busy}
                    value={String(p.status ?? "DRAFT").toUpperCase()}
                    onChange={(e) => toggleStatus(p, e.target.value)}>
                    <option value="ACTIVE">{t("admin.statusActive")}</option>
                    <option value="DRAFT">{t("admin.statusDraft")}</option>
                    {String(p.status).toUpperCase() === "ARCHIVED" && (
                      <option value="ARCHIVED" disabled>{t("admin.statusArchived")}</option>)}
                  </select>{" "}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(p)}>{t("admin.editProduct")}</button>
                </td>
              </tr>
            ))}</tbody>
          </TableWrap>
          <Pagination page={params.page} count={data.count} pageSize={PAGE_SIZE} onPage={(pg) => setParam("page", pg)} />
        </>
      )}
    </div>
  );
}
