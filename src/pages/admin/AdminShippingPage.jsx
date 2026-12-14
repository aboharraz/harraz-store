import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { errorMessageKey } from "../../services/api/client.ts";
import {
  getShippingFees, patchShippingFee, listDeliveryAreas,
  createDeliveryArea, patchDeliveryArea, numOrNull, pick,
} from "../../services/api/adminApi.ts";
import { normalizeArabicSearch } from "../../domain/shipping/areas.ts";
import { AdminTitle, AdminState, Money, TableWrap } from "./adminShared.jsx";
import { dash } from "./adminHelpers.ts";

// الشحن — GET /admin/shipping-fees/ + PATCH …/<governorate_id>/: fee per
// governorate, PLUS the delivery-areas editor (Al-Dahshan areas,
// 2026-12-13): GET/POST /admin/delivery-areas/ + PATCH …/<id>/.
// This is the fee customers are charged at checkout, so edits are
// explicit (type → save) and failures are shown, never swallowed.
// Areas with a note (Ahmed's «سعر خاص» overrides, e.g. نبروه 15
// instead of Dahshan's نبروة 120) carry a visible badge.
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
  // Fee/area writes are OWNER/ADMINISTRATOR only (security finding 8,
  // 2026-12-14). STAFF keeps the read view, without controls that would
  // only come back as 403.
  const { user } = useAuth();
  const canWrite = user?.role === "OWNER" || user?.role === "ADMINISTRATOR";
  const [rows, setRows] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busyKey, setBusyKey] = useState(null);
  const busyRef = useRef(false);

  // Delivery areas editor state.
  const [areas, setAreas] = useState(null);
  const [areaDrafts, setAreaDrafts] = useState({});
  const [areaQuery, setAreaQuery] = useState("");
  const [newArea, setNewArea] = useState({ governorateId: "", nameAr: "", fee: "" });

  const load = useCallback(() => {
    getShippingFees()
      .then((list) => { setError(null); setRows(list); setDrafts({}); })
      .catch((e) => { setRows([]); setError(t(errorMessageKey(e))); });
    listDeliveryAreas()
      .then((page) => { setAreas(page.results); setAreaDrafts({}); })
      .catch((e) => { setAreas([]); setError(t(errorMessageKey(e))); });
  }, []); // eslint-disable-line
  useEffect(() => { load(); }, [load]);

  const run = async (key, fn, done) => {
    if (busyRef.current) return;
    busyRef.current = true; setBusyKey(key); setError(null); setNotice(null);
    try { await fn(); if (done) done(); }
    catch (e) { setError(`${t("admin.saveError")} (${t(errorMessageKey(e))})`); }
    finally { busyRef.current = false; setBusyKey(null); }
  };

  const save = async (row, key) => {
    const raw = String(drafts[key] ?? feeOf(row) ?? "").trim();
    const fee = numOrNull(raw);
    if (fee === null || fee < 0) { setError(t("admin.invalidFee")); return; }
    await run(key, async () => {
      await patchShippingFee(row, raw);
      setRows((rs) => rs.map((r, i) => (String(r.governorate_id ?? r.id ?? i) === key ? { ...r, fee: raw } : r)));
      setDrafts((d) => { const next = { ...d }; delete next[key]; return next; });
    }, () => setNotice(`${govName(row, locale)}: ${t("admin.saved")}`));
  };

  const saveAreaFee = async (area) => {
    const key = `area-${area.id}`;
    const raw = String(areaDrafts[area.id] ?? area.fee ?? "").trim();
    const fee = numOrNull(raw);
    if (fee === null || fee < 0) { setError(t("admin.invalidFee")); return; }
    await run(key, async () => {
      const updated = await patchDeliveryArea(area.id, { fee: raw });
      setAreas((list) => list.map((a) => (a.id === area.id ? { ...a, ...updated } : a)));
      setAreaDrafts((d) => { const next = { ...d }; delete next[area.id]; return next; });
    }, () => setNotice(`${area.name_ar}: ${t("admin.saved")}`));
  };

  const toggleArea = async (area) => {
    const key = `area-toggle-${area.id}`;
    await run(key, async () => {
      const updated = await patchDeliveryArea(area.id, { is_active: !area.is_active });
      setAreas((list) => list.map((a) => (a.id === area.id ? { ...a, ...updated } : a)));
    }, () => setNotice(`${area.name_ar}: ${t("admin.saved")}`));
  };

  const addArea = async (e) => {
    e.preventDefault();
    const fee = numOrNull(newArea.fee.trim());
    const governorateId = Number(newArea.governorateId
      || (rows ?? []).find((r) => r.name === "Dakahlia")?.governorate_id);
    if (!newArea.nameAr.trim() || fee === null || fee < 0 || !governorateId) {
      setError(t("admin.invalidFee")); return;
    }
    await run("area-add", async () => {
      const created = await createDeliveryArea({
        governorateId, nameAr: newArea.nameAr.trim(), fee: newArea.fee.trim(),
      });
      setAreas((list) => [...(list ?? []), created]
        .sort((a, b) => String(a.name_ar).localeCompare(String(b.name_ar), "ar")));
      setNewArea({ governorateId: "", nameAr: "", fee: "" });
    }, () => setNotice(t("admin.saved")));
  };

  const q = normalizeArabicSearch(areaQuery);
  const visibleAreas = (areas ?? []).filter((a) =>
    !q || normalizeArabicSearch(String(a.name_ar ?? "")).includes(q));

  return (
    <div>
      <AdminTitle titleKey="pages.adminShipping" />
      <p className="admin-note">{t("admin.shippingNote")}</p>
      {!canWrite && <p className="admin-note">{t("admin.ownerOnlyWrite")}</p>}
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
                  {canWrite ? (
                    <input className="admin-inline-input" type="number" min="0" step="0.01" inputMode="decimal" dir="ltr"
                      aria-label={`${t("admin.fee")} — ${govName(row, locale)}`}
                      value={drafts[key] ?? String(feeOf(row) ?? "")}
                      onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))} />
                  ) : <Money value={feeOf(row)} />}
                </td>
                <td>
                  {canWrite && (
                    <button type="button" className="btn btn-primary btn-sm" disabled={busyKey === key}
                      onClick={() => save(row, key)}>{t("admin.save")}</button>
                  )}
                </td>
              </tr>
            );
          })}</tbody>
        </TableWrap>
      )}

      <h2 className="admin-card-title">{t("admin.areasTitle")}</h2>
      <p className="admin-note">{t("admin.areasNote")}</p>
      {canWrite && (
      <form className="admin-filters" onSubmit={addArea}>
        <label>{t("admin.areaSearch")}
          <input type="search" value={areaQuery}
            onChange={(e) => setAreaQuery(e.target.value)}
            placeholder={t("admin.areaSearch")} />
        </label>
        <label>{t("admin.colGovernorate")}
          <select value={newArea.governorateId}
            onChange={(e) => setNewArea((n) => ({ ...n, governorateId: e.target.value }))}>
            <option value="">{(rows ?? []).find((r) => r.name === "Dakahlia")
              ? govName((rows ?? []).find((r) => r.name === "Dakahlia"), locale)
              : t("admin.colGovernorate")}</option>
            {(rows ?? []).map((row, i) => (
              <option key={String(row.governorate_id ?? row.id ?? i)}
                value={String(row.governorate_id ?? row.id ?? "")}>
                {govName(row, locale)}
              </option>
            ))}
          </select>
        </label>
        <label>{t("admin.areaName")}
          <input type="text" value={newArea.nameAr} maxLength={120}
            onChange={(e) => setNewArea((n) => ({ ...n, nameAr: e.target.value }))} />
        </label>
        <label>{t("admin.fee")}
          <input type="number" min="0" step="0.01" inputMode="decimal" dir="ltr"
            value={newArea.fee}
            onChange={(e) => setNewArea((n) => ({ ...n, fee: e.target.value }))} />
        </label>
        <button type="submit" className="btn btn-primary btn-md"
          disabled={busyKey === "area-add"}>{t("admin.addArea")}</button>
      </form>
      )}
      <AdminState error={null} loading={!areas && !error}
        empty={!!areas && visibleAreas.length === 0} />
      {areas && visibleAreas.length > 0 && (
        <>
          <p className="admin-count-line">
            {visibleAreas.length} {t("admin.areasCount")}
          </p>
          <TableWrap>
            <thead><tr>
              <th>{t("admin.colDeliveryArea")}</th><th>{t("admin.colGovernorate")}</th>
              <th>{t("admin.colShippingFee")}</th><th>{t("admin.editFee")}</th>
              <th>{t("admin.colNote")}</th><th>{t("admin.actions")}</th>
            </tr></thead>
            <tbody>{visibleAreas.map((area) => (
              <tr key={area.id}>
                <td>
                  {dash(area.name_ar)}
                  {area.note && <><br /><span className="admin-badge admin-badge-silver">{t("shop.specialPrice")}</span></>}
                  {!area.is_active && <><br /><span className="admin-badge">{t("admin.areaInactive")}</span></>}
                </td>
                <td>{dash(locale === "ar"
                  ? area.governorate_name_ar || area.governorate_name
                  : area.governorate_name)}</td>
                <td><Money value={area.fee} /></td>
                <td>
                  {canWrite ? (
                    <input className="admin-inline-input" type="number" min="0" step="0.01" inputMode="decimal" dir="ltr"
                      aria-label={`${t("admin.fee")} — ${area.name_ar}`}
                      value={areaDrafts[area.id] ?? String(area.fee ?? "")}
                      onChange={(e) => setAreaDrafts((d) => ({ ...d, [area.id]: e.target.value }))} />
                  ) : <Money value={area.fee} />}
                </td>
                <td>{dash(area.note)}</td>
                <td>
                  {canWrite && (<>
                  <button type="button" className="btn btn-primary btn-sm"
                    disabled={busyKey === `area-${area.id}`}
                    onClick={() => saveAreaFee(area)}>{t("admin.save")}</button>{" "}
                  <button type="button" className="btn btn-secondary btn-sm"
                    disabled={busyKey === `area-toggle-${area.id}`}
                    onClick={() => toggleArea(area)}>
                    {area.is_active ? t("admin.deactivate") : t("admin.activate")}
                  </button>
                  </>)}
                </td>
              </tr>
            ))}</tbody>
          </TableWrap>
        </>
      )}
    </div>
  );
}
