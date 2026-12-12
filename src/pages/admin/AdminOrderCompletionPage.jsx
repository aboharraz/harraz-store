import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { errorMessageKey } from "../../services/api/client.ts";
import { decideOrderCompletion, listOrderCompletion, pick } from "../../services/api/adminApi.ts";
import { AdminTitle, AdminState, Money, Num, DateTime, Pagination, TableWrap, CollectedCell } from "./adminShared.jsx";
import { dash, waLink } from "./adminHelpers.ts";

// إتمام الطلبات (Ahmed 2026-12-13): every incoming order (saved on the
// platform, sent to the store on WhatsApp with its order number) waits
// here with ✓ / ✗ beside it. ✓ = order completed (confirmed, stock
// committed once), ✗ = not completed (cancelled, reservation
// released). Decided orders move to the history tab with result +
// timestamp + decider. Pending queue is oldest-first.
const PAGE_SIZE = 25;

export function AdminOrderCompletionPage() {
  const { t } = useLocale();
  const [tab, setTab] = useState("pending");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const busyRef = useRef(false);

  const load = useCallback(() => {
    listOrderCompletion(tab, { page, page_size: PAGE_SIZE })
      .then((d) => { setError(null); setData(d); })
      .catch((e) => { setData({ count: 0, results: [] }); setError(t(errorMessageKey(e))); });
  }, [tab, page]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);

  const decide = async (order, completed) => {
    if (busyRef.current || order.id == null) return;
    const question = completed ? t("admin.completionConfirmDone") : t("admin.completionConfirmNotDone");
    if (!window.confirm(`${dash(order.number)}\n${question}`)) return;
    busyRef.current = true; setBusyId(order.id); setError(null); setNotice(null);
    try {
      await decideOrderCompletion(order.id, completed);
      setData((d) => d && ({
        ...d,
        count: Math.max(0, d.count - 1),
        results: d.results.filter((r) => r.id !== order.id),
      }));
      setNotice(completed ? t("admin.completionSavedDone") : t("admin.completionSavedNotDone"));
      load();
    } catch (e) { setError(t(errorMessageKey(e))); load(); }
    finally { busyRef.current = false; setBusyId(null); }
  };

  const rows = data?.results ?? null;
  const switchTab = (next) => { setTab(next); setPage(1); setData(null); setNotice(null); };
  return (
    <div>
      <AdminTitle titleKey="pages.adminOrderCompletion" />
      <p className="admin-note">{t("admin.completionHint")}</p>
      {notice && <p role="status" className="admin-notice">{notice}</p>}
      <p className="admin-toolbar admin-pagination" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "pending"}
          className={`btn btn-md ${tab === "pending" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => switchTab("pending")}>{t("admin.completionPending")}</button>
        <button type="button" role="tab" aria-selected={tab === "history"}
          className={`btn btn-md ${tab === "history" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => switchTab("history")}>{t("admin.completionHistory")}</button>
      </p>
      <AdminState error={error} loading={!rows && !error}
        empty={!!rows && rows.length === 0}
        emptyText={tab === "pending" ? t("admin.completionEmpty") : t("admin.completionHistoryEmpty")} />
      {rows && rows.length > 0 && (
        <>
          <p className="admin-count-line">{t("admin.totalRows")}: <Num value={data.count} /></p>
          <TableWrap>
            <thead><tr>
              <th>{t("admin.colOrder")}</th><th>{t("admin.colDateTime")}</th><th>{t("admin.colCustomer")}</th>
              <th>{t("admin.colPhone")}</th><th>{t("admin.colGovernorate")}</th><th>{t("admin.colItems")}</th>
              <th>{t("admin.colShippingFee")}</th>
              <th>{t("admin.colTotal")}</th><th>{t("admin.colDeposit")}</th><th>{t("admin.colRemaining")}</th><th>{t("admin.colCollected")}</th>
              {tab === "pending"
                ? <th>{t("admin.actions")}</th>
                : <><th>{t("admin.completionResult")}</th><th>{t("admin.completionDecidedAt")}</th><th>{t("admin.completionDecidedBy")}</th></>}
            </tr></thead>
            <tbody>{rows.map((o, i) => {
              const wa = o.whatsapp_phone ? `https://wa.me/${String(o.whatsapp_phone).replace(/\D/g, "")}` : waLink(o.customer_phone ?? o.phone);
              const items = Array.isArray(o.items_summary) ? o.items_summary : [];
              return (
                <tr key={o.number ?? o.id ?? i}>
                  <td>{o.id != null
                    ? <Link to={`/store-ops/orders/${encodeURIComponent(String(o.id))}`}>{dash(o.number ?? o.id)}</Link>
                    : dash(o.number)}</td>
                  <td><DateTime value={o.created_at} /></td>
                  <td>
                    {dash(pick(o, ["customer_name", "customer", "name"]))}
                    {o.is_guest != null && <><br /><span className="admin-badge">{o.is_guest ? t("admin.guest") : t("admin.registered")}</span></>}
                  </td>
                  <td>
                    <span className="ltr-isolate">{dash(o.customer_phone ?? o.phone)}</span>
                    {wa && <><br /><a className="admin-wa" href={wa} target="_blank" rel="noreferrer">{t("admin.whatsappCustomer")}</a></>}
                  </td>
                  <td>
                    {dash(pick(o, ["governorate_name", "governorate"]))}
                    {o.delivery_area_name && <><br /><span className="admin-badge admin-badge-silver">{o.delivery_area_name}</span></>}
                  </td>
                  <td>
                    <Num value={o.items_count} />
                    {items.length > 0 && <><br /><span className="admin-items-summary">{items.map((it) => `${it.name} ×${it.quantity}`).join("، ")}</span></>}
                  </td>
                  <td>{o.shipping_fee_known === false
                    ? <span className="admin-badge">{t("admin.shippingUnknownShort")}</span>
                    : <Money value={o.shipping_fee} />}</td>
                  <td><Money value={o.total} /></td>
                  <td><Money value={o.deposit_amount} /></td>
                  <td><Money value={o.remaining_amount} /></td>
                  <td><CollectedCell order={o} onSaved={(u) => setData((d) => d && ({ ...d, results: d.results.map((r) => (r.id === o.id ? { ...r, ...u } : r)) }))} /></td>
                  {tab === "pending" ? (
                    <td>
                      <span className="admin-decide-actions">
                        <button type="button" className="btn btn-primary btn-md admin-decide-yes"
                          aria-label={`${t("admin.completionDone")} ${dash(o.number)}`}
                          disabled={busyId != null} onClick={() => decide(o, true)}>✓</button>
                        <button type="button" className="btn btn-secondary btn-md admin-decide-no"
                          aria-label={`${t("admin.completionNotDone")} ${dash(o.number)}`}
                          disabled={busyId != null} onClick={() => decide(o, false)}>✗</button>
                      </span>
                    </td>
                  ) : (
                    <>
                      <td><span className={`admin-badge${o.completion_decision === "COMPLETED" ? " admin-badge-silver" : ""}`}>
                        {o.completion_decision === "COMPLETED" ? t("admin.completionDone") : t("admin.completionNotDone")}
                      </span></td>
                      <td><DateTime value={o.completion_decided_at} /></td>
                      <td><span className="ltr-isolate">{dash(o.completion_decided_by)}</span></td>
                    </>
                  )}
                </tr>
              );
            })}</tbody>
          </TableWrap>
          <Pagination page={page} count={data.count} pageSize={PAGE_SIZE} onPage={setPage} />
        </>
      )}
    </div>
  );
}
