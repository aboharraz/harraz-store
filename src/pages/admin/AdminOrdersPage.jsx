import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PageShell } from "../../components/ui/PageShell.jsx";
import { useLocale } from "../../context/LocaleContext.tsx";
import { apiFetch } from "../../services/api/client.ts";
import { formatEGP } from "../../i18n/formatters.js";

// Live orders from the store system (staff session required — this
// page only renders after the AdminLayout staff-role gate, and the
// API enforces staff visibility). Deposit amounts/status shown here
// are the SERVER-stored snapshots from checkout, never recomputed.
const minor = (v) => Math.round(Number(v ?? 0) * 100);

export function AdminOrdersPage() {
  const { t, locale } = useLocale();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    apiFetch("/orders/")
      .then((page) => setRows(page.results ?? page))
      .catch(() => setError(t("shop.orderErrorGeneric")));
  }, []); // eslint-disable-line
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
              <td><Link to={`/store-ops/orders/${o.id}`}>{o.number}</Link></td>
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
    </div>
  );
}
