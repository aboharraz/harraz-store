import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { errorMessageKey } from "../../services/api/client.ts";
import { getShippingFees, patchShippingFee, numOrNull, pick } from "../../services/api/adminApi.ts";
import { AdminTitle, AdminState, Money, TableWrap } from "./adminShared.jsx";
import { dash } from "./adminHelpers.ts";

// الشحن — GET /admin/shipping-fees/ + PATCH …/<governorate_id>/: fee per
// governorate. This is the fee customers are charged at checkout, so
// edits are explicit (type → save) and failures are shown, never
// silently swallowed.
const govName = (row, locale) => {
  const g = row.governorate;
  if (g && typeof g === "object") return (locale === "ar" && g.name_ar) || g.name || "—";
  return dash(pick(row, locale === "ar"
    ? ["governorate_name_ar", "name_ar", "governorate_name", "name", "governorate"]
    : ["governorate_name", "name", "governorate_name_ar", "name_ar", "governorate"]));
};
const feeOf = (row) => pick(row, ["fee", "shipping_fee", "amount", "price"]);

export function AdminShippingPage() {
  const { t, locale } = useLocale();
  const [rows, setRows] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busyKey, setBusyKey] = useState(null);
  const busyRef = useRef(false);

  const load = useCallback(() => {
    getShippingFees()
      .then((list) => { setError(null); setRows(list); setDrafts({}); })
      .catch((e) => { setRows([]); setError(t(errorMessageKey(e))); });
  }, []); // eslint-disable-line
  useEffect(() => { load(); }, [load]);

  const save = async (row, key) => {
    const raw = String(drafts[key] ?? feeOf(row) ?? "").trim();
    const fee = numOrNull(raw);
    if (fee === null || fee < 0) { setError(t("admin.invalidFee")); return; }
    if (busyRef.current) return;
    busyRef.current = true; setBusyKey(key); setError(null); setNotice(null);
    try {
      await patchShippingFee(row, raw);
      setRows((rs) => rs.map((r, i) => (String(r.governorate_id ?? r.id ?? i) === key ? { ...r, fee: raw } : r)));
      setDrafts((d) => { const next = { ...d }; delete next[key]; return next; });
      setNotice(`${govName(row, locale)}: ${t("admin.saved")}`);
    } catch (e) { setError(`${t("admin.saveError")} (${t(errorMessageKey(e))})`); }
    finally { busyRef.current = false; setBusyKey(null); }
  };

  return (
    <div>
      <AdminTitle titleKey="pages.adminShipping" />
      <p className="admin-note">{t("admin.shippingNote")}</p>
      {notice && <p role="status" className="admin-notice">{notice}</p>}
      <AdminState error={error} loading={!rows && !error} empty={!!rows && rows.length === 0} />
      {rows && rows.length > 0 && (
        <TableWrap>
          <thead><tr>
            <th>{t("admin.colGovernorate")}</th><th>{t("admin.colShippingFee")}</th>
            <th>{t("admin.editFee")}</th><th>{t("admin.actions")}</th>
          </tr></thead>
          <tbody>{rows.map((row, i) => {
            const key = String(row.governorate_id ?? row.id ?? i);
            return (
              <tr key={key}>
                <td>{govName(row, locale)}</td>
                <td><Money value={feeOf(row)} /></td>
                <td>
                  <input className="admin-inline-input" type="number" min="0" step="0.01" inputMode="decimal" dir="ltr"
                    aria-label={`${t("admin.fee")} — ${govName(row, locale)}`}
                    value={drafts[key] ?? String(feeOf(row) ?? "")}
                    onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))} />
                </td>
                <td>
                  <button type="button" className="btn btn-primary btn-sm" disabled={busyKey === key}
                    onClick={() => save(row, key)}>{t("admin.save")}</button>
                </td>
              </tr>
            );
          })}</tbody>
        </TableWrap>
      )}
    </div>
  );
}
