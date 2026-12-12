import { useCallback, useEffect, useRef, useState } from "react";
import { PageShell } from "../../components/ui/PageShell.jsx";
import { useLocale } from "../../context/LocaleContext.tsx";
import { errorMessageKey } from "../../services/api/client.ts";
import {
  approveWholesaleRequest, listWholesaleRequests, rejectWholesaleRequest,
} from "../../services/api/authApi.ts";

// Wholesale Requests review (Ahmed, 2026-12-12): pending wholesale
// requests (shop / owner / email / phone / date) with approve/reject.
// Backend: GET /admin/wholesale-requests/,
// POST /admin/wholesale-requests/{id}/approve/ | /reject/ — approval
// is the only path that unlocks wholesale prices for the account;
// rejection lets the applicant re-apply. Staff role is enforced by
// ProtectedRoute + the backend; errors are shown, never swallowed.
function shopOf(r) { return r.business_name || r.shop_name || "—"; }
function ownerOf(r) {
  return r.owner_name
    || [r.first_name, r.last_name].filter(Boolean).join(" ").trim()
    || [r.user?.first_name, r.user?.last_name].filter(Boolean).join(" ").trim()
    || "—";
}
function emailOf(r) { return r.email || r.user?.email || "—"; }
function phoneOf(r) { return r.phone || r.user?.phone || "—"; }
function dateOf(r) { return r.created_at || r.requested_at || r.date_joined || null; }
function statusOf(r) {
  const raw = String(r.wholesale_status || r.status || "pending").toLowerCase();
  if (raw.includes("approv")) return "approved";
  if (raw.includes("reject")) return "rejected";
  return "pending";
}

export function AdminWholesaleRequestsPage() {
  const { t, locale } = useLocale();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const busyRef = useRef(false);

  const load = useCallback(() => {
    setError(null);
    listWholesaleRequests()
      .then((list) => setRows(Array.isArray(list) ? list : []))
      .catch((err) => {
        setRows([]);
        setError(t(errorMessageKey(err)) === t("shop.orderErrorGeneric")
          ? t("admin.requestsLoadError") : t(errorMessageKey(err)));
      });
  }, [t]);
  useEffect(() => { load(); }, [load]);

  const act = async (row, approve) => {
    if (busyRef.current) return;
    if (!approve && !window.confirm(t("admin.confirmRejectRequest"))) return;
    busyRef.current = true;
    setBusyId(row.id);
    setError(null);
    setNotice(null);
    try {
      if (approve) await approveWholesaleRequest(row.id);
      else await rejectWholesaleRequest(row.id);
      setNotice(t(approve ? "admin.requestApproved" : "admin.requestRejected"));
      // Reflect the decision immediately, then reconcile with backend.
      setRows((prev) => (prev ?? []).map((r) => (r.id === row.id
        ? { ...r, wholesale_status: approve ? "approved" : "rejected" } : r)));
      load();
    } catch (err) {
      setError(t(errorMessageKey(err)) === t("shop.orderErrorGeneric")
        ? t("admin.requestActionError") : t(errorMessageKey(err)));
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  };

  const statusLabel = (r) => t({
    pending: "admin.statusPending",
    approved: "admin.statusApproved",
    rejected: "admin.statusRejected",
  }[statusOf(r)]);

  return (
    <div className="admin-requests">
      <PageShell titleKey="pages.adminRequests" />
      <p className="text-muted">{t("admin.requestsBody")}</p>
      {error && (
        <p role="alert">
          {error}{" "}
          <button type="button" className="btn btn-secondary btn-md" onClick={load}>
            {t("shop.retry")}
          </button>
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!rows && !error && <p role="status">…</p>}
      {rows && rows.length === 0 && !error && <p>{t("admin.noRequests")}</p>}
      {rows && rows.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table className="admin-table admin-requests-table">
            <thead>
              <tr>
                <th>{t("admin.colShop")}</th>
                <th>{t("admin.colOwner")}</th>
                <th>{t("admin.colEmail")}</th>
                <th>{t("admin.colPhone")}</th>
                <th>{t("admin.colDate")}</th>
                <th>{t("admin.colStatus")}</th>
                <th>{t("admin.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const date = dateOf(r);
                const pending = statusOf(r) === "pending";
                return (
                  <tr key={r.id}>
                    <td>{shopOf(r)}</td>
                    <td>{ownerOf(r)}</td>
                    <td className="ltr-isolate">{emailOf(r)}</td>
                    <td className="ltr-isolate">{phoneOf(r)}</td>
                    <td>{date ? new Date(date).toLocaleDateString(locale) : "—"}</td>
                    <td>{statusLabel(r)}</td>
                    <td>
                      {pending && (
                        <span className="admin-toolbar">
                          <button type="button" className="btn btn-primary btn-md"
                            disabled={busyId !== null}
                            aria-busy={busyId === r.id || undefined}
                            onClick={() => void act(r, true)}>
                            {t("admin.approve")}
                          </button>
                          <button type="button" className="btn btn-secondary btn-md"
                            disabled={busyId !== null}
                            aria-busy={busyId === r.id || undefined}
                            onClick={() => void act(r, false)}>
                            {t("admin.rejectApp")}
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
