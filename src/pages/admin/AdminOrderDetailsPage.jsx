import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { PageShell } from "../../components/ui/PageShell.jsx";
import { useLocale } from "../../context/LocaleContext.tsx";
import { apiFetch } from "../../services/api/client.ts";
import { formatEGP } from "../../i18n/formatters.js";

// Order detail + manual deposit verification (staff only — the
// AdminLayout gate and the API both enforce the staff role).
// Verify/reject act on DepositVerification records: verifying
// records the acting staff member and timestamp server-side;
// rejecting requires an internal reason that is never exposed to
// customers. Submitting evidence alone never confirms a payment.
const minor = (v) => Math.round(Number(v ?? 0) * 100);
const DECIDED = ["VERIFIED", "REJECTED"];

export function AdminOrderDetailsPage() {
  const { orderRef } = useParams();
  const { t, locale } = useLocale();
  const [order, setOrder] = useState(null);
  const [records, setRecords] = useState(null);
  const [error, setError] = useState(null);
  const [reasons, setReasons] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    Promise.all([
      apiFetch(`/orders/${orderRef}/`),
      apiFetch(`/payments/verifications/?order=${orderRef}`),
    ])
      .then(([o, page]) => { setOrder(o); setRecords(page.results ?? page); })
      .catch(() => setError(t("shop.orderErrorGeneric")));
  }, [orderRef]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);

  const decide = async (record, approve) => {
    setBusy(true); setError(null);
    try {
      await apiFetch(`/payments/verifications/${record.id}/verify/`, {
        method: "POST",
        body: JSON.stringify(approve
          ? { approve: true }
          : { approve: false, rejection_reason: reasons[record.id] ?? "" }),
      });
      load();
    } catch { setError(t("shop.orderErrorGeneric")); }
    setBusy(false);
  };

  return (
    <div>
      <PageShell titleKey="pages.adminOrderDetails" hidePhaseNote />
      {error && <p role="alert">{error}</p>}
      {!order && !error && <p role="status">…</p>}
      {order && (
        <div>
          <p><strong>{order.number}</strong> · {order.status}</p>
          <p>{t("admin.colTotal")}: <strong>{formatEGP(minor(order.total), locale)}</strong>
            {" · "}{t("admin.colDeposit")}: <strong>{formatEGP(minor(order.deposit_amount), locale)}</strong>
            {" · "}{t("admin.colRemaining")}: <strong>{formatEGP(minor(order.remaining_amount), locale)}</strong>
            {" · "}{t("admin.colDepositStatus")}: <strong>{order.deposit_status}</strong></p>
          <h2>{t("admin.verificationsTitle")}</h2>
          {records && records.length === 0 && <p className="text-muted">{t("admin.noVerifications")}</p>}
          {records && records.map((r) => (
            <div key={r.id} className="admin-verification">
              <p>{t("admin.channel")}: <strong>{r.channel}</strong>
                {" · "}{t("admin.amount")}: <strong>{formatEGP(minor(r.amount), locale)}</strong>
                {" · "}{t("admin.colStatus")}: <strong>{r.status}</strong></p>
              <p>{t("admin.reference")}: <span className="ltr-isolate">{r.payment_reference || "—"}</span>
                {" · "}{t("admin.evidence")}: {r.evidence_reference || "—"}</p>
              {r.note && <p>{r.note}</p>}
              {r.status === "REJECTED" && r.rejection_reason && (
                <p>{t("admin.rejectionReason")}: {r.rejection_reason}</p>)}
              {r.verified_by && (
                <p className="text-muted">{t("admin.verifiedBy")}: #{r.verified_by} · {r.verified_at}</p>)}
              {!DECIDED.includes(r.status) && (
                <p>
                  <button type="button" className="btn btn-primary btn-md" disabled={busy}
                    onClick={() => decide(r, true)}>{t("admin.verify")}</button>{" "}
                  <input aria-label={t("admin.rejectionReason")} placeholder={t("admin.rejectionReason")}
                    value={reasons[r.id] ?? ""}
                    onChange={(e) => setReasons((s) => ({ ...s, [r.id]: e.target.value }))} />{" "}
                  <button type="button" className="btn btn-secondary btn-md" disabled={busy}
                    onClick={() => decide(r, false)}>{t("admin.reject")}</button>
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
