import { useCallback, useEffect, useRef, useState } from "react";
import { PageShell } from "../../components/ui/PageShell.jsx";
import { useLocale } from "../../context/LocaleContext.tsx";
import { apiFetch, fetchAllPages, errorMessageKey, fieldErrors } from "../../services/api/client.ts";
import { formatEGP } from "../../i18n/formatters.js";
// Live product management against the store system (staff session
// required — this page is only reachable after the AdminLayout
// staff-role gate passes, and the API itself enforces staff-only
// writes). Create/edit covers the fields the write serializer exposes:
// names, slug, SKU, category, brand, prices, wholesale price + MOQ,
// status, availability (status). Product images/variants are managed
// through the API until a dedicated media flow exists (ADMIN report).
const minor = (v) => Math.round(Number(v ?? 0) * 100);
const emptyForm = { name: "", name_ar: "", slug: "", sku: "", category: "", brand: "", description: "", base_price: "", wholesale_price: "", compare_at_price: "", min_wholesale_qty: 1, status: "DRAFT", is_featured: false };

export function AdminProductsPage() {
  const { t, locale } = useLocale();
  const [rows, setRows] = useState(null);
  const [cats, setCats] = useState([]);
  const [brands, setBrands] = useState([]);
  const [error, setError] = useState(null);
  const [form, setForm] = useState(null); // null = closed
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [fieldErrs, setFieldErrs] = useState({});

  const load = useCallback(() => {
    Promise.all([
      fetchAllPages("/catalog/products/"),
      fetchAllPages("/catalog/categories/").catch(() => []),
      fetchAllPages("/catalog/brands/").catch(() => []),
    ]).then(([p, c, b]) => { setRows(p); setCats(c); setBrands(b); })
      .catch(() => setError(t("shop.orderErrorGeneric")));
  }, []); // eslint-disable-line
  useEffect(() => { load(); }, [load]);

  const openEdit = (p) => setForm({
    id: p.id, name: p.name ?? "", name_ar: p.name_ar ?? "", slug: p.slug ?? "", sku: p.sku ?? "",
    category: p.category ?? "", brand: p.brand ?? "", description: p.description ?? "",
    base_price: p.base_price ?? "", wholesale_price: p.wholesale_price ?? "",
    compare_at_price: p.compare_at_price ?? "", min_wholesale_qty: p.min_wholesale_qty ?? 1,
    status: p.status ?? "DRAFT", is_featured: !!p.is_featured,
  });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (busyRef.current) return; // FE-25 synchronous guard
    // FE-45 client validation: wholesale must be below retail, MOQ >= 1.
    const base = Number(form.base_price), wholesale = form.wholesale_price ? Number(form.wholesale_price) : null;
    const compare = form.compare_at_price ? Number(form.compare_at_price) : null;
    const errs = {};
    if (!(base > 0)) errs.base_price = t("shop.errorValidation");
    if (wholesale != null && !(wholesale > 0 && wholesale < base)) errs.wholesale_price = t("shop.errorValidation");
    if (compare != null && compare <= base) errs.compare_at_price = t("shop.errorValidation");
    if (!Number.isInteger(Number(form.min_wholesale_qty)) || Number(form.min_wholesale_qty) < 1) errs.min_wholesale_qty = t("shop.errorValidation");
    setFieldErrs(errs);
    if (Object.keys(errs).length) return;
    busyRef.current = true; setBusy(true); setError(null);
    const body = {
      name: form.name, name_ar: form.name_ar, slug: form.slug, sku: form.sku,
      category: Number(form.category), brand: form.brand ? Number(form.brand) : null,
      description: form.description, base_price: form.base_price,
      wholesale_price: form.wholesale_price || null, compare_at_price: form.compare_at_price || null,
      min_wholesale_qty: Number(form.min_wholesale_qty), status: form.status, is_featured: form.is_featured,
    };
    try {
      await apiFetch(form.id ? `/catalog/products/${encodeURIComponent(String(form.id))}/` : "/catalog/products/", {
        method: form.id ? "PATCH" : "POST", body: JSON.stringify(body),
      });
      setForm(null); load();
    } catch (err) {
      const fields = fieldErrors(err);
      if (Object.keys(fields).length) setFieldErrs(fields);
      else setError(t(errorMessageKey(err)));
    } finally { busyRef.current = false; setBusy(false); }
  };

  return (
    <div>
      <PageShell titleKey="pages.adminProducts" />
      <p className="text-muted">{t("admin.liveProducts")}</p>
      {error && <p role="alert">{error}</p>}
      {Object.entries(fieldErrs).map(([k, v]) => <p key={k} role="alert">{k}: {v}</p>)}
      <div className="admin-toolbar">
        <button type="button" onClick={() => setForm({ ...emptyForm })}>{t("admin.addProduct")}</button>
      </div>
      {form && (
        <form className="admin-form" onSubmit={submit}>
          <label>{t("admin.nameEn")}<input required value={form.name} onChange={set("name")} /></label>
          <label>{t("admin.nameAr")}<input value={form.name_ar} onChange={set("name_ar")} /></label>
          <label>Slug<input required value={form.slug} onChange={set("slug")} /></label>
          <label>{t("admin.colSku")}<input required value={form.sku} onChange={set("sku")} /></label>
          <label>{t("admin.colCategory")}
            <select required value={form.category} onChange={set("category")}>
              <option value="">—</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{locale === "ar" && c.name_ar ? c.name_ar : c.name}</option>)}
            </select></label>
          <label>{t("admin.colBrand")}
            <select value={form.brand ?? ""} onChange={set("brand")}>
              <option value="">—</option>
              {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select></label>
          <label>{t("admin.colPrice")} (EGP)<input required type="number" min="0" step="0.01" value={form.base_price} onChange={set("base_price")} /></label>
          <label>{t("admin.colWholesale")} (EGP)<input type="number" min="0" step="0.01" value={form.wholesale_price ?? ""} onChange={set("wholesale_price")} /></label>
          <label>{t("admin.colMoq")}<input type="number" min="1" step="1" value={form.min_wholesale_qty} onChange={set("min_wholesale_qty")} /></label>
          <label>{t("admin.status")}
            <select value={form.status} onChange={set("status")}>
              <option value="DRAFT">DRAFT</option><option value="ACTIVE">ACTIVE</option><option value="ARCHIVED">ARCHIVED</option>
            </select></label>
          <label>Description<textarea value={form.description} onChange={set("description")} rows={3} /></label>
          <div className="admin-toolbar">
            <button type="submit" disabled={busy}>{form.id ? t("admin.save") : t("admin.create")}</button>
            <button type="button" onClick={() => setForm(null)}>{t("admin.cancel")}</button>
          </div>
        </form>
      )}
      {!rows && !error && <p role="status">…</p>}
      {rows && (
        <div style={{ overflowX: "auto" }}>
        <table className="admin-table">
          <thead><tr><th>{t("admin.colName")}</th><th>{t("admin.colSku")}</th><th>{t("admin.colStatus")}</th><th>{t("admin.colPrice")}</th><th>{t("admin.colWholesale")}</th><th>{t("admin.colMoq")}</th><th>{t("admin.actions")}</th></tr></thead>
          <tbody>{rows.map((p) => (
            <tr key={p.id}>
              <td>{locale === "ar" && p.name_ar ? p.name_ar : p.name}</td><td>{p.sku}</td><td>{p.status}</td>
              <td>{formatEGP(minor(p.base_price), locale)}</td>
              <td>{p.wholesale_price != null ? formatEGP(minor(p.wholesale_price), locale) : "—"}</td>
              <td>{p.min_wholesale_qty}</td>
              <td><button type="button" onClick={() => openEdit(p)}>{t("admin.editProduct")}</button></td>
            </tr>
          ))}</tbody>
        </table>
        </div>
      )}
    </div>
  );
}
