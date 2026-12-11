import { useRef, useState } from "react";
import { PageShell } from "../../components/ui/PageShell.jsx";
import { useLocale } from "../../context/LocaleContext.tsx";
import { apiFetch, fetchAllPages, errorMessageKey } from "../../services/api/client.ts";
import { parseCsv, toCsv, validateImportRows, IMPORT_HEADERS } from "../../features/admin/excel/csv.ts";
// Excel Centre (staff only). Exports are CSV files — they open
// directly in Excel/Sheets — generated from LIVE API data. Import is
// CSV saved from Excel, validated row-by-row with a preview and an
// error report BEFORE anything is applied; rows are created one by
// one through the staff product API, existing SKUs are rejected and
// never overwritten, and every row's outcome is reported. An optional
// initial_stock column is applied through the inventory adjust
// endpoint after creation. No demo data is ever imported from here.
function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AdminExcelPage() {
  const { t } = useLocale();
  const [error, setError] = useState(null);
  const [preview, setPreview] = useState(null); // ImportRowResult[]
  const [report, setReport] = useState(null);   // {created, failed:[{sku,reason}]}
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const fileRef = useRef(null);
  const ctxRef = useRef(null); // {products, categories} captured at preview time

  const guard = async (fn) => { setError(null); try { await fn(); } catch (e) { setError(t(errorMessageKey(e))); } };

  const exportProducts = () => guard(async () => {
    const products = await fetchAllPages("/catalog/products/");
    download("harraz-products.csv", toCsv(
      ["sku", "name", "name_ar", "category_slug", "brand", "base_price", "wholesale_price", "compare_at_price", "min_wholesale_qty", "status"],
      products.map((p) => [p.sku, p.name, p.name_ar, p.category_slug, p.brand_name, p.base_price, p.wholesale_price, p.compare_at_price, p.min_wholesale_qty, p.status]),
    ));
  });
  const exportInventory = () => guard(async () => {
    const levels = await fetchAllPages("/inventory/stock/");
    download("harraz-inventory.csv", toCsv(
      ["product_sku", "variant_sku", "quantity", "reserved", "available", "low_stock_threshold", "is_low_stock"],
      levels.map((l) => [l.product_sku, l.variant_sku, l.quantity, l.reserved, l.available, l.low_stock_threshold, l.is_low_stock]),
    ));
  });
  const exportOrders = () => guard(async () => {
    const orders = await fetchAllPages("/orders/");
    download("harraz-orders.csv", toCsv(
      ["number", "status", "total", "deposit_amount", "remaining_amount", "deposit_status", "created_at"],
      orders.map((o) => [o.number, o.status, o.total, o.deposit_amount, o.remaining_amount, o.deposit_status, o.created_at]),
    ));
  });

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setError(t("shop.errorValidation")); return; }
    setReport(null); setError(null);
    try {
      const [products, categories] = await Promise.all([fetchAllPages("/catalog/products/"), fetchAllPages("/catalog/categories/")]);
      ctxRef.current = { products, categories };
      const rows = parseCsv(await file.text());
      setPreview(validateImportRows(rows, new Set(products.map((p) => p.sku)), new Set(categories.map((c) => c.slug))));
    } catch { setError(t("shop.orderErrorGeneric")); }
  };

  const applyImport = async () => {
    if (!preview || !ctxRef.current || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(null);
    const { categories } = ctxRef.current;
    const catId = (slug) => categories.find((c) => c.slug === slug)?.id;
    let created = 0; const failed = [];
    for (const row of preview.filter((r) => r.ok)) {
      const d = row.data;
      try {
        const createdProduct = await apiFetch("/catalog/products/", {
          method: "POST",
          body: JSON.stringify({
            name: d.name, name_ar: d.name_ar, slug: d.sku.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
            sku: d.sku, category: catId(d.category_slug), brand: null, description: "",
            base_price: d.base_price, wholesale_price: d.wholesale_price || null,
            compare_at_price: null, min_wholesale_qty: Number(d.min_wholesale_qty),
            status: d.status, is_featured: false,
          }),
        });
        const stock = Number(d.initial_stock);
        if (stock > 0) {
          if (createdProduct?.id == null) { failed.push({ sku: row.sku, reason: "created_no_id_stock_not_applied" }); created++; continue; }
          try {
            await apiFetch("/inventory/stock/adjust/", {
              method: "POST",
              body: JSON.stringify({ product: createdProduct.id, delta: stock, reason: "excel-import" }),
            });
          } catch { failed.push({ sku: row.sku, reason: "created_stock_failed" }); created++; continue; }
        }
        created++;
      } catch { failed.push({ sku: row.sku, reason: "api_rejected" }); }
    }
    setReport({ created, failed });
    setPreview(null);
    busyRef.current = false; setBusy(false);
  };

  const validCount = preview ? preview.filter((r) => r.ok).length : 0;
  return (
    <div>
      <PageShell titleKey="pages.adminExcel" />
      {error && <p role="alert">{error}</p>}
      <div className="admin-toolbar">
        <button type="button" onClick={exportProducts}>{t("admin.exportProducts")}</button>
        <button type="button" onClick={exportInventory}>{t("admin.exportInventory")}</button>
        <button type="button" onClick={exportOrders}>{t("admin.exportOrders")}</button>
        <button type="button" onClick={() => download("harraz-import-template.csv", IMPORT_HEADERS.join(",") + "\n")}>{t("admin.downloadTemplate")}</button>
      </div>
      <h2>{t("admin.importProducts")}</h2>
      <p className="text-muted">{t("admin.importNote")}</p>
      <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={onFile} aria-label={t("admin.importProducts")} />
      {preview && (
        <div>
          <div style={{ overflowX: "auto" }}>
          <table className="admin-table">
            <thead><tr><th>{t("admin.colRow")}</th><th>{t("admin.colSku")}</th><th>{t("admin.colResult")}</th></tr></thead>
            <tbody>{preview.slice(0, 200).map((r) => (
              <tr key={r.rowNumber}><td>{r.rowNumber}</td><td>{r.sku || "—"}</td>
              <td>{r.ok ? t("admin.willCreate") : `${t("admin.rejected")}: ${r.reason}`}</td></tr>
            ))}</tbody>
          </table>
          </div>
          <div className="admin-toolbar">
            <button type="button" disabled={busy || validCount === 0} onClick={applyImport}>{t("admin.applyImport")} ({validCount})</button>
            <button type="button" onClick={() => setPreview(null)}>{t("admin.cancel")}</button>
          </div>
        </div>
      )}
      {report && (
        <p role="status">{t("admin.importDone")}: {report.created}
          {report.failed.length > 0 && ` — ${t("admin.rejected")}: ${report.failed.map((f) => `${f.sku} (${f.reason})`).join(", ")}`}</p>
      )}
    </div>
  );
}
