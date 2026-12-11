import { useCallback, useEffect, useRef, useState } from "react";
import { PageShell } from "../../components/ui/PageShell.jsx";
import { useLocale } from "../../context/LocaleContext.tsx";
import { apiFetch, fetchAllPages, errorMessageKey } from "../../services/api/client.ts";
// Wholesale application review (Owner/Administrator only — the API's
// review action enforces IsOwnerOrAdministrator; the service records
// reviewer, timestamp and notes, and approval is the ONLY path that
// grants wholesale status). Staff roles below that see the list the
// API allows them (their own applications) and review calls are
// rejected by the API if unauthorized.
export function AdminWholesalePage() {
  const { t } = useLocale();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [notes, setNotes] = useState({});
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const load = useCallback(() => {
    fetchAllPages("/customers/wholesale-applications/")
      .then(setRows)
      .catch(() => setError(t("shop.orderErrorGeneric")));
  }, []); // eslint-disable-line
  useEffect(() => { load(); }, [load]);

  const review = async (app, approve) => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(null);
    try {
      await apiFetch(`/customers/wholesale-applications/${encodeURIComponent(String(app.id))}/review/`, {
        method: "POST",
        body: JSON.stringify({ approve, notes: notes[app.id] ?? "" }),
      });
      load();
    } catch (err) { setError(t(errorMessageKey(err))); }
    finally { busyRef.current = false; setBusy(false); }
  };

  return (
    <div>
      <PageShell titleKey="pages.adminWholesale" />
      {error && <p role="alert">{error}</p>}
      {!rows && !error && <p role="status">…</p>}
      {rows && rows.length === 0 && <p>{t("admin.noApplications")}</p>}
      {rows && rows.length > 0 && (
        <div style={{ overflowX: "auto" }}>
        <table className="admin-table">
          <thead><tr><th>{t("admin.colBusiness")}</th><th>{t("admin.colStatus")}</th><th>{t("admin.colDate")}</th><th>{t("admin.reviewNote")}</th><th>{t("admin.actions")}</th></tr></thead>
          <tbody>{rows.map((a) => (
            <tr key={a.id}>
              <td>{a.business_name}</td><td>{a.status}</td><td>{new Date(a.created_at).toLocaleDateString()}</td>
              <td>{a.status === "PENDING"
                ? <input value={notes[a.id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [a.id]: e.target.value }))} aria-label={t("admin.reviewNote")} />
                : (a.review_notes || "—")}</td>
              <td>{a.status === "PENDING" && (
                <span className="admin-toolbar">
                  <button type="button" disabled={busy} onClick={() => review(a, true)}>{t("admin.approve")}</button>
                  <button type="button" disabled={busy} onClick={() => review(a, false)}>{t("admin.rejectApp")}</button>
                </span>)}
              </td>
            </tr>
          ))}</tbody>
        </table>
        </div>
      )}
    </div>
  );
}
