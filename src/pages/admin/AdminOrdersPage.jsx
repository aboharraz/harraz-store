import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PageShell } from "../../components/ui/PageShell.jsx";
import { useLocale } from "../../context/LocaleContext.tsx";
import { apiFetch, errorMessageKey } from "../../services/api/client.ts";
import { formatEGP } from "../../i18n/formatters.js";

// Live orders (staff session). CT-11: real pagination — older orders are
// reachable page by page instead of silently truncated at page 1.
const minor = (v) => Math.round(Number(v ?? 0) * 100);
const PAGE_SIZE = 20;

export function AdminOrdersPage() {
  const { t, locale } = useLocale();
  const [rowsState, setRowsState] = useState(null); // {page, rows}
  const rows = rowsState && rowsState.page === page ? rowsState.rows : null;
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [error, setError] = useState(null);
  useEffect(() => {
    let cancelled = false;
    setError(null);
    apiFetch(`/orders/?page=${page}`)
      .then((data) => {
        if (cancelled) return;
        const list = data.results ?? data;
        setRowsState({ page, rows: Array.isArray(list) ? list : [] });
        setCount(typeof data.count === "number" ? data.count : (Array.isArray(list) ? list.length : 0));
      })
      .catch((e) => { if (!cancelled) setError(t(errorMessageKey(e))); });
    return () => { cancelled = true; };
  }, [page]); // eslint-disable-line
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  return (
    <div>
      <PageShell titleKey="pages.adminOrders" hidePhaseNote />
      {error && <p role="alert">{error}</p>}
      {!rows && !error && <p role="status">…</p>}
      {rows && (
        <div style={{ overflowX: "auto" }}>
        <table className="admin-table">
          <thead><tr>
            <th>{t("admin.colOrder")}</th><th>{t("admin.colStatus")}</th>
            <th>{t("admin.colTotal")}</th><th>{t("admin.colDeposit")}</th>
            <th>{t("admin.colRemaining")}</th><th>{t("admin.colDepositStatus")}</th>
          </tr></thead>
          <tbody>{rows.map((o) => (
            <tr key={o.id}>
              <td><Link to={`/store-ops/orders/${encodeURIComponent(String(o.id))}`}>{o.number}</Link></td>
              <td>{o.status}</td>
              <td>{formatEGP(minor(o.total), locale)}</td>
              <td>{formatEGP(minor(o.deposit_amount), locale)}</td>
              <td>{formatEGP(minor(o.remaining_amount), locale)}</td>
              <td>{o.deposit_status}</td>
            </tr>
          ))}</tbody>
        </table>
        </div>
      )}
      {pages > 1 && (
        <p className="admin-toolbar">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>{t("shop.prevPage")}</button>
          <span>{t("shop.pageOf").replace("{page}", String(page)).replace("{pages}", String(pages))}</span>
          <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>{t("shop.nextPage")}</button>
        </p>
      )}
    </div>
  );
}
