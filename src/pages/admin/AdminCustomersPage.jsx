import { useCallback, useEffect, useState } from "react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { errorMessageKey } from "../../services/api/client.ts";
import { listAdminCustomers, pick } from "../../services/api/adminApi.ts";
import { AdminTitle, AdminState, Money, Num, DateTime, Pagination, TableWrap } from "./adminShared.jsx";
import { dash, waLink } from "./adminHelpers.ts";

// العملاء — GET /admin/customers/?q&role&wholesale_status&page.
// Columns are read defensively (candidate field names) so a slightly
// different serializer shape still renders instead of crashing.
const PAGE_SIZE = 25;

export function AdminCustomersPage() {
  const { t } = useLocale();
  const [params, setParams] = useState({ q: "", role: "", wholesale_status: "", page: 1 });
  const [draftQ, setDraftQ] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    listAdminCustomers({ ...params, page_size: PAGE_SIZE })
      .then((d) => { setError(null); setData(d); })
      .catch((e) => { setData({ count: 0, results: [] }); setError(t(errorMessageKey(e))); });
  }, [params]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);
  const setParam = (k, v) => setParams((p) => ({ ...p, [k]: v, page: k === "page" ? v : 1 }));

  const rows = data?.results ?? null;
  return (
    <div>
      <AdminTitle titleKey="pages.adminCustomers" />
      <form className="admin-filters" onSubmit={(e) => { e.preventDefault(); setParam("q", draftQ.trim()); }}>
        <label>{t("admin.search")}
          <input type="search" value={draftQ} onChange={(e) => setDraftQ(e.target.value)} placeholder={t("admin.searchPlaceholder")} />
        </label>
        <label>{t("admin.colRole")}
          <select value={params.role} onChange={(e) => setParam("role", e.target.value)}>
            <option value="">{t("admin.all")}</option>
            <option value="CUSTOMER">{t("admin.retail")}</option>
            <option value="WHOLESALE_CUSTOMER">{t("admin.wholesale")}</option>
            <option value="STAFF">Staff</option>
            <option value="ADMINISTRATOR">Admin</option>
            <option value="OWNER">Owner</option>
          </select>
        </label>
        <label>{t("admin.colWholesaleStatus")}
          <select value={params.wholesale_status} onChange={(e) => setParam("wholesale_status", e.target.value)}>
            <option value="">{t("admin.all")}</option>
            <option value="pending">{t("admin.statusPending")}</option>
            <option value="approved">{t("admin.statusApproved")}</option>
            <option value="rejected">{t("admin.statusRejected")}</option>
            <option value="none">—</option>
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
              <th>{t("admin.colCustomer")}</th><th>{t("admin.colEmail")}</th><th>{t("admin.colPhone")}</th>
              <th>{t("admin.colRole")}</th><th>{t("admin.colWholesaleStatus")}</th><th>{t("admin.colShop")}</th>
              <th>{t("admin.colOrdersCount")}</th><th>{t("admin.colTotalSpent")}</th><th>{t("admin.colJoined")}</th>
            </tr></thead>
            <tbody>{rows.map((c, i) => {
              const wa = waLink(pick(c, ["phone", "mobile"]));
              const name = pick(c, ["name", "full_name", "customer_name"])
                || [c.first_name, c.last_name].filter(Boolean).join(" ").trim() || undefined;
              return (
                <tr key={c.id ?? c.email ?? i}>
                  <td>{dash(name)}</td>
                  <td><span className="ltr-isolate">{dash(c.email)}</span></td>
                  <td>
                    <span className="ltr-isolate">{dash(pick(c, ["phone", "mobile"]))}</span>
                    {wa && <><br /><a className="admin-wa" href={wa} target="_blank" rel="noreferrer">{t("admin.whatsappCustomer")}</a></>}
                  </td>
                  <td>{dash(pick(c, ["role", "user_role", "account_type"]))}</td>
                  <td>{dash(pick(c, ["wholesale_status", "wholesale_state"]))}</td>
                  <td>{dash(pick(c, ["business_name", "shop_name"]))}</td>
                  <td><Num value={pick(c, ["orders_count", "order_count", "total_orders"])} /></td>
                  <td><Money value={pick(c, ["total_spent", "lifetime_value", "total_purchases"])} /></td>
                  <td><DateTime value={pick(c, ["date_joined", "created_at", "joined_at"])} /></td>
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
