import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { errorMessageKey } from "../../services/api/client.ts";
import { listAdminOrders, patchAdminOrderStatus, pick } from "../../services/api/adminApi.ts";
import { orderStatusLabelKey } from "../../domain/orders/statusLabels.ts";
import { AdminTitle, AdminState, Money, Num, DateTime, DepositStatus, Pagination, TableWrap, CollectedCell } from "./adminShared.jsx";
import { dash, waLink } from "./adminHelpers.ts";

// الطلبات — GET /admin/orders/ with status / wholesale / search
// filters + pagination, WhatsApp link per customer, and inline status
// transition via POST /admin/orders/<id>/transition/. Row click opens
// the existing order detail page (deposit verification lives there).
const PAGE_SIZE = 25;
const STATUSES = ["PLACED", "CONFIRMED", "PREPARING", "SHIPPED", "DELIVERED", "CANCELLED", "RETURNED"];

export function AdminOrdersPage() {
  const { t } = useLocale();
  const [params, setParams] = useState({ q: "", status: "", wholesale: "", page: 1 });
  const [draftQ, setDraftQ] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const load = useCallback(() => {
    listAdminOrders({ ...params, page_size: PAGE_SIZE })
      .then((d) => { setError(null); setData(d); })
      .catch((e) => { setData({ count: 0, results: [] }); setError(t(errorMessageKey(e))); });
  }, [params]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);

  const setParam = (k, v) => setParams((p) => ({ ...p, [k]: v, page: k === "page" ? v : 1 }));

  const changeStatus = async (order, status) => {
    if (busyRef.current || status === order.status || order.id == null) return;
    busyRef.current = true; setBusy(true); setError(null); setNotice(null);
    try {
      await patchAdminOrderStatus(order.id, status);
      setData((d) => d && ({ ...d, results: d.results.map((r) => (r.id === order.id ? { ...r, status } : r)) }));
      setNotice(t("admin.saved"));
    } catch (e) { setError(t(errorMessageKey(e))); load(); }
    finally { busyRef.current = false; setBusy(false); }
  };

  const rows = data?.results ?? null;
  return (
    <div>
      <AdminTitle titleKey="pages.adminOrders" />
      {notice && <p role="status" className="admin-notice">{notice}</p>}
      <form className="admin-filters" onSubmit={(e) => { e.preventDefault(); setParam("q", draftQ.trim()); }}>
        <label>{t("admin.search")}
          <input type="search" value={draftQ} onChange={(e) => setDraftQ(e.target.value)} placeholder={t("admin.searchPlaceholder")} />
        </label>
        <label>{t("admin.status")}
          <select value={params.status} onChange={(e) => setParam("status", e.target.value)}>
            <option value="">{t("admin.all")}</option>
            {STATUSES.map((s) => <option key={s} value={s}>{t(orderStatusLabelKey(s))}</option>)}
          </select>
        </label>
        <label>{t("admin.colType")}
          <select value={params.wholesale} onChange={(e) => setParam("wholesale", e.target.value)}>
            <option value="">{t("admin.all")}</option>
            <option value="true">{t("admin.wholesale")}</option>
            <option value="false">{t("admin.retail")}</option>
          </select>
        </label>
        <button type="submit" className="btn btn-primary btn-md">{t("admin.applyFilters")}</button>
      </form>
      <AdminState error={error} loading={!rows && !error} empty={!!rows && rows.length === 0} />
      {rows && rows.length > 0 && (
        <>
          <p className="admin-count-line">{t("admin.totalRows")}: <Num value={data.count} /></p>
          <TableWrap>
            <thead><tr>
              <th>{t("admin.colOrder")}</th><th>{t("admin.colDateTime")}</th><th>{t("admin.colCustomer")}</th>
              <th>{t("admin.colPhone")}</th><th>{t("admin.colGovernorate")}</th><th>{t("admin.colItems")}</th>
              <th>{t("admin.colSubtotal")}</th><th>{t("admin.colShippingFee")}</th><th>{t("admin.colTotal")}</th>
              <th>{t("admin.colDeposit")}</th><th>{t("admin.colRemaining")}</th><th>{t("admin.colCollected")}</th><th>{t("admin.colDepositStatus")}</th>
              <th>{t("admin.colType")}</th><th>{t("admin.colStatus")}</th>
            </tr></thead>
            <tbody>{rows.map((o, i) => {
              const wa = o.whatsapp_phone ? `https://wa.me/${String(o.whatsapp_phone).replace(/\D/g, "")}` : waLink(o.customer_phone ?? o.phone);
              return (
                <tr key={o.number ?? o.id ?? i}>
                  <td>{o.id != null
                    ? <Link to={`/store-ops/orders/${encodeURIComponent(String(o.id))}`}>{dash(o.number ?? o.id)}</Link>
                    : dash(o.number)}</td>
                  <td><DateTime value={o.created_at} /></td>
                  <td>
                    {dash(pick(o, ["customer_name", "customer", "name"]))}
                    {o.is_guest != null && <><br /><span className="admin-badge">{o.is_guest ? t("admin.guest") : t("admin.registered")}</span></>}
                    {(o.customer_email ?? o.email) && <><br /><span className="ltr-isolate">{o.customer_email ?? o.email}</span></>}
                  </td>
                  <td>
                    <span className="ltr-isolate">{dash(o.customer_phone ?? o.phone)}</span>
                    {wa && <><br /><a className="admin-wa" href={wa} target="_blank" rel="noreferrer">{t("admin.whatsappCustomer")}</a></>}
                  </td>
                  <td>
                    {dash(pick(o, ["governorate_name", "governorate"]))}
                    {o.delivery_area_name && <><br /><span className="admin-badge admin-badge-silver">{o.delivery_area_name}</span></>}
                  </td>
                  <td><Num value={o.items_count} /></td>
                  <td><Money value={o.subtotal} /></td>
                  <td>{o.shipping_fee_known === false
                    ? <span className="admin-badge">{t("admin.shippingUnknownShort")}</span>
                    : <Money value={o.shipping_fee} />}</td>
                  <td><Money value={o.total} /></td>
                  <td><Money value={o.deposit_amount} /></td>
                  <td><Money value={o.remaining_amount} /></td>
                  <td><CollectedCell order={o} onSaved={(u) => setData((d) => d && ({ ...d, results: d.results.map((r) => (r.id === o.id ? { ...r, ...u } : r)) }))} /></td>
                  <td><DepositStatus code={o.deposit_status} /></td>
                  <td>{o.is_wholesale == null ? "—" : <span className={`admin-badge${o.is_wholesale ? " admin-badge-silver" : ""}`}>{o.is_wholesale ? t("admin.wholesale") : t("admin.retail")}</span>}</td>
                  <td>
                    <select className="admin-inline-select" aria-label={t("admin.changeStatus")} disabled={busy || o.id == null}
                      value={String(o.status ?? "PLACED").toUpperCase()}
                      onChange={(e) => changeStatus(o, e.target.value)}>
                      {STATUSES.map((s) => <option key={s} value={s}>{t(orderStatusLabelKey(s))}</option>)}
                    </select>
                  </td>
                </tr>
              );
            })}</tbody>
          </TableWrap>
          <Pagination page={params.page} count={data.count} pageSize={PAGE_SIZE} onPage={(pg) => setParam("page", pg)} />
        </>
      )}
    </div>
  );
}
