import { useCallback, useEffect, useState } from "react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { errorMessageKey } from "../../services/api/client.ts";
import { listAuditLog, pick } from "../../services/api/adminApi.ts";
import { AdminTitle, AdminState, DateTime, Num, Pagination, TableWrap } from "./adminShared.jsx";
import { dash } from "./adminHelpers.ts";

// سجل النشاط — GET /admin/audit-log/?page. Field names read
// defensively; details objects are shown as compact JSON text.
const PAGE_SIZE = 25;
const detailText = (v) => {
  if (v == null || v === "") return "—";
  if (typeof v === "string") return v;
  try { return JSON.stringify(v); } catch { return "—"; }
};

export function AdminAuditLogPage() {
  const { t } = useLocale();
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    listAuditLog(page, PAGE_SIZE)
      .then((d) => { setError(null); setData(d); })
      .catch((e) => { setData({ count: 0, results: [] }); setError(t(errorMessageKey(e))); });
  }, [page]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);

  const rows = data?.results ?? null;
  return (
    <div>
      <AdminTitle titleKey="pages.adminAudit" />
      <AdminState error={error} loading={!rows && !error} empty={!!rows && rows.length === 0} />
      {rows && rows.length > 0 && (
        <>
          <p className="admin-count-line">{t("admin.totalRows")}: <Num value={data.count} /></p>
          <TableWrap>
            <thead><tr>
              <th>{t("admin.colDateTime")}</th><th>{t("admin.colActor")}</th><th>{t("admin.colAction")}</th>
              <th>{t("admin.colTarget")}</th><th>{t("admin.colDetails")}</th>
            </tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={r.id ?? i}>
                <td><DateTime value={pick(r, ["created_at", "timestamp", "date", "at"])} /></td>
                <td>{dash(r.actor && typeof r.actor === "object" ? r.actor.email : pick(r, ["actor_email", "actor", "user_email", "user", "username"]))}</td>
                <td>{dash(pick(r, ["action", "event", "type", "verb"]))}</td>
                <td>{r.target_type ? `${r.target_type}${r.target_id != null ? ` #${r.target_id}` : ""}` : dash(pick(r, ["target", "object_repr", "entity", "model"]))}</td>
                <td>{detailText(pick(r, ["metadata", "details", "description", "message", "changes"]))}</td>
              </tr>
            ))}</tbody>
          </TableWrap>
          <Pagination page={page} count={data.count} pageSize={PAGE_SIZE} onPage={setPage} />
        </>
      )}
    </div>
  );
}
