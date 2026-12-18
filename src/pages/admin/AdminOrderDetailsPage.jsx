import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { PageShell } from "../../components/ui/PageShell.jsx";
import { useLocale } from "../../context/LocaleContext.tsx";
import { apiFetch, fetchAllPages, errorMessageKey, fieldErrors } from "../../services/api/client.ts";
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
  const busyRef = useRef(false);
  const [reasonErrors, setReasonErrors] = useState({});
  const [amountsReceived, setAmountsReceived] = useState({});

  const load = useCallback(() => {
    Promise.all([
      apiFetch(`/orders/${encodeURIComponent(String(orderRef))}/`),
      fetchAllPages(`/payments/verifications/?order=${encodeURIComponent(String(orderRef))}`),
    ])
      .then(([o, records]) => { setOrder(o); setRecords(records); })
      .catch((e) => setError(t(errorMessageKey(e))));
  }, [orderRef]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);

  const decide = async (record, approve) => {
    if (busyRef.current) return; // FE-25 synchronous guard
    const reason = (reasons[record.id] ?? "").trim();
    if (!approve && !reason) { // FE-45: rejection reason is required
      setReasonErrors((s) => ({ ...s, [record.id]: t("admin.rejectReasonRequired") }));
      return;
    }
    // BE-08: approval must state the actual amount received; the
    // server blocks approval when it differs from the deposit due.
    const amountReceived = (amountsReceived[record.id] ?? String(record.amount ?? "")).trim();
    if (approve && !(Number(amountReceived) > 0)) {
      setReasonErrors((s) => ({ ...s, [record.id]: t("admin.amountReceivedRequired") }));
      return;
    }
    if (!window.confirm(approve ? t("admin.confirmVerify") : t("admin.confirmReject"))) return;
    busyRef.current = true; setBusy(true); setError(null);
    setReasonErrors((s) => ({ ...s, [record.id]: undefined }));
    try {
      await apiFetch(`/payments/verifications/${encodeURIComponent(String(record.id))}/verify/`, {
        method: "POST",
        body: JSON.stringify(approve
          ? { approve: true, amount_received: amountReceived }
          : { approve: false, rejection_reason: reason }),
      });
      load();
    } catch (e) {
      const fields = fieldErrors(e);
      if (fields.amount_received) setReasonErrors((s) => ({ ...s, [record.id]: fields.amount_received }));
      else if (fields.rejection_reason) setReasonErrors((s) => ({ ...s, [record.id]: fields.rejection_reason }));
      else setError(t(errorMessageKey(e)));
    } finally { busyRef.current = false; setBusy(false); }
  };

  return (
    <div>
      <PageShell titleKey="pages.adminOrderDetails" hidePhaseNote />
      {error && <p role="alert">{error}</p>}
      {!order && !error && <p role="status">…</p>}
      {order && (
        <div>
          <p><strong>{order.number}</strong> · {order.status}</p>
          {order.invoice_path && (
            <p>
              <a className="btn btn-secondary btn-md" href={order.invoice_path}
                 target="_blank" rel="noreferrer">{t("invoice.view")}</a>{" "}
              <button type="button" className="btn btn-secondary btn-md"
                onClick={() => navigator.clipboard?.writeText(
                  `${window.location.origin}${order.invoice_path}`)}>
                {t("invoice.copyLink")}
              </button>
            </p>
          )}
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
                  <input aria-label={t("admin.amountReceived")} placeholder={t("admin.amountReceived")}
                    inputMode="decimal" dir="ltr"
                    value={amountsReceived[r.id] ?? String(r.amount ?? "")}
                    onChange={(e) => setAmountsReceived((s) => ({ ...s, [r.id]: e.target.value }))} />{" "}
                  <button type="button" className="btn btn-primary btn-md" disabled={busy}
                    onClick={() => decide(r, true)}>{t("admin.verify")}</button>{" "}
                  <input aria-label={t("admin.rejectionReason")} placeholder={t("admin.rejectionReason")}
                    aria-invalid={Boolean(reasonErrors[r.id]) || undefined}
                    value={reasons[r.id] ?? ""}
                    onChange={(e) => setReasons((s) => ({ ...s, [r.id]: e.target.value }))} />{" "}
                  {reasonErrors[r.id] && <span role="alert">{reasonErrors[r.id]}</span>}{" "}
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
