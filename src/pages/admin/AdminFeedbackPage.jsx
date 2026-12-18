import { useCallback, useEffect, useState } from "react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { errorMessageKey } from "../../services/api/client.ts";
import { listAdminFeedback, patchAdminFeedback, pick } from "../../services/api/adminApi.ts";
import { AdminTitle, AdminState, DateTime, Num, Pagination, TableWrap } from "./adminShared.jsx";
import { dash } from "./adminHelpers.ts";

// صندوق الاقتراحات والفيدباك — GET /admin/feedback/?status=&kind=&page=
// Triage: new -> read -> done via PATCH. Staff-only server-side.
const PAGE_SIZE = 25;
export function AdminFeedbackPage() {
  const { t } = useLocale();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => {
    listAdminFeedback({ page, page_size: PAGE_SIZE, status: statusFilter })
      .then((d) => { setError(null); setData(d); })
      .catch((e) => { setData({ count: 0, results: [] }); setError(t(errorMessageKey(e))); });
  }, [page, statusFilter]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);
  const triage = (id, status) => { patchAdminFeedback(id, status).then(load).catch(() => {}); };
  const rows = data?.results ?? null;
  return (
    <div>
      <AdminTitle titleKey="pages.adminFeedback" />
      <p>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          aria-label={t("feedback.statusLabel")}>
          <option value="">{t("feedback.statusAll")}</option>
          <option value="new">{t("feedback.status.new")}</option>
          <option value="read">{t("feedback.status.read")}</option>
          <option value="done">{t("feedback.status.done")}</option>
        </select>
      </p>
      <AdminState error={error} loading={!rows && !error} empty={!!rows && rows.length === 0} />
      {rows && rows.length > 0 && (
        <>
          <p className="admin-count-line">{t("admin.totalRows")}: <Num value={data.count} /></p>
          <TableWrap>
            <thead><tr>
              <th>{t("admin.colDateTime")}</th><th>{t("feedback.kindLabel")}</th>
              <th>{t("feedback.messageLabel")}</th><th>{t("feedback.contactLabel")}</th>
              <th>{t("feedback.statusLabel")}</th><th></th>
            </tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={r.id ?? i}>
                <td><DateTime value={pick(r, ["created_at"])} /></td>
                <td>{t(`feedback.kind.${r.kind}`)}</td>
                <td>{dash(r.message)}{r.page_path ? <div className="text-muted">{r.page_path}</div> : null}</td>
                <td>{dash(r.contact || r.user_email || r.name)}</td>
                <td>{t(`feedback.status.${r.status}`)}</td>
                <td>
                  {r.status === "new" && <button type="button" onClick={() => triage(r.id, "read")}>{t("feedback.status.read")}</button>}
                  {r.status !== "done" && <button type="button" onClick={() => triage(r.id, "done")}>{t("feedback.status.done")}</button>}
                </td>
              </tr>
            ))}</tbody>
          </TableWrap>
          <Pagination page={page} count={data.count} pageSize={PAGE_SIZE} onPage={setPage} />
        </>
      )}
    </div>
  );
}
