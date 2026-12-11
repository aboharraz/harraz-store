import { useCallback, useEffect, useRef, useState } from "react";
import { PageShell } from "../../components/ui/PageShell.jsx";
import { useLocale } from "../../context/LocaleContext.tsx";
import { apiFetch, fetchAllPages, errorMessageKey } from "../../services/api/client.ts";
// Inventory operations against the store system (staff only — the API
// enforces IsStaffRole on every inventory endpoint). Stock levels with
// low-stock flags, manual adjustments (the backend records every
// adjustment as a stock movement with the acting staff member, and its
// service layer refuses adjustments that would drive stock negative),
// and the movement history.
export function AdminInventoryPage() {
  const { t } = useLocale();
  const [levels, setLevels] = useState(null);
  const [movements, setMovements] = useState([]);
  const [products, setProducts] = useState([]);
  const [lowOnly, setLowOnly] = useState(false);
  const [error, setError] = useState(null);
  const [adj, setAdj] = useState({ product: "", delta: "", reason: "" });
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const load = useCallback(() => {
    Promise.all([
      fetchAllPages(lowOnly ? "/inventory/stock/?low_stock=1" : "/inventory/stock/"),
      fetchAllPages("/inventory/movements/").catch(() => []),
      fetchAllPages("/catalog/products/").catch(() => []),
    ]).then(([l, m, p]) => { setLevels(l); setMovements(m); setProducts(p); })
      .catch(() => setError(t("shop.orderErrorGeneric")));
  }, [lowOnly]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);

  const submitAdjust = async (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(null);
    try {
      await apiFetch("/inventory/stock/adjust/", {
        method: "POST",
        body: JSON.stringify({ product: Number(adj.product), delta: Number(adj.delta), reason: adj.reason }),
      });
      setAdj({ product: "", delta: "", reason: "" }); load();
    } catch (err) { setError(t(errorMessageKey(err))); }
    finally { busyRef.current = false; setBusy(false); }
  };

  return (
    <div>
      <PageShell titleKey="pages.adminInventory" />
      {error && <p role="alert">{error}</p>}
      <div className="admin-toolbar">
        <button type="button" aria-pressed={lowOnly} onClick={() => setLowOnly((v) => !v)}>
          {lowOnly ? t("admin.allStock") : t("admin.lowStockOnly")}
        </button>
      </div>
      {!levels && !error && <p role="status">…</p>}
      {levels && (
        <div style={{ overflowX: "auto" }}>
        <table className="admin-table">
          <thead><tr><th>{t("admin.colSku")}</th><th>{t("admin.colStock")}</th><th>{t("admin.colReserved")}</th><th>{t("admin.colAvailable")}</th><th>{t("admin.colLow")}</th></tr></thead>
          <tbody>{levels.map((l) => (
            <tr key={l.id}>
              <td>{l.variant_sku || l.product_sku}</td><td>{l.quantity}</td><td>{l.reserved}</td><td>{l.available}</td>
              <td>{l.is_low_stock ? <span className="admin-low">{t("admin.colLow")}</span> : "—"}</td>
            </tr>
          ))}</tbody>
        </table>
        </div>
      )}
      <form className="admin-form" onSubmit={submitAdjust}>
        <strong>{t("admin.adjustStock")}</strong>
        <label>{t("admin.colName")}
          <select required value={adj.product} onChange={(e) => setAdj((a) => ({ ...a, product: e.target.value }))}>
            <option value="">—</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}
          </select></label>
        <label>{t("admin.delta")}<input required type="number" step="1" value={adj.delta} onChange={(e) => setAdj((a) => ({ ...a, delta: e.target.value }))} /></label>
        <label>{t("admin.reason")}<input value={adj.reason} onChange={(e) => setAdj((a) => ({ ...a, reason: e.target.value }))} /></label>
        <div className="admin-toolbar"><button type="submit" disabled={busy}>{t("admin.apply")}</button></div>
      </form>
      <h2>{t("admin.movements")}</h2>
      {movements.length > 0 && (
        <div style={{ overflowX: "auto" }}>
        <table className="admin-table">
          <thead><tr><th>{t("admin.colDate")}</th><th>{t("admin.colType")}</th><th>{t("admin.colQty")}</th><th>{t("admin.reason")}</th><th>{t("admin.colActor")}</th></tr></thead>
          <tbody>{movements.slice(0, 50).map((m) => (
            <tr key={m.id}><td>{new Date(m.created_at).toLocaleString()}</td><td>{m.type}</td><td>{m.quantity_delta}</td><td>{m.reason}</td><td>{m.actor ?? "—"}</td></tr>
          ))}</tbody>
        </table>
        </div>
      )}
    </div>
  );
}
