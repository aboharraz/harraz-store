import { useEffect, useState } from "react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { errorMessageKey } from "../../services/api/client.ts";
import { getCatalogMeta, pick } from "../../services/api/adminApi.ts";
import { AdminTitle, AdminState, Num, Section, TableWrap } from "./adminShared.jsx";
import { dash } from "./adminHelpers.ts";

// التصنيفات والبراندات — GET /admin/catalog-meta/ with active/draft
// product counts per category/brand (missing counts render "—").
function MetaTable({ rows, locale, t }) {
  if (!rows.length) return <p className="admin-empty">{t("admin.empty")}</p>;
  return (
    <TableWrap>
      <thead><tr>
        <th>{t("admin.colName")}</th><th>{t("admin.colSlug")}</th><th>{t("admin.colIsActive")}</th>
        <th>{t("admin.colActiveCount")}</th><th>{t("admin.colDraftCount")}</th><th>{t("admin.colArchivedCount")}</th><th>{t("admin.kpiProducts")}</th>
      </tr></thead>
      <tbody>{rows.map((r, i) => (
        <tr key={r.id ?? r.slug ?? i}>
          <td>{dash(locale === "ar" ? pick(r, ["name_ar", "name"]) : pick(r, ["name", "name_ar"]))}</td>
          <td className="ltr-isolate">{dash(r.slug)}</td>
          <td>{r.is_active == null ? "—" : (r.is_active ? t("admin.yes") : t("admin.no"))}</td>
          <td><Num value={pick(r, ["active_count", "active_products", "products_active"])} /></td>
          <td><Num value={pick(r, ["draft_count", "draft_products", "products_draft"])} /></td>
          <td><Num value={pick(r, ["archived_count", "products_archived"])} /></td>
          <td><Num value={pick(r, ["products_count", "products_total", "total_count", "count"])} /></td>
        </tr>
      ))}</tbody>
    </TableWrap>
  );
}

export function AdminCatalogMetaPage() {
  const { t, locale } = useLocale();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let cancelled = false;
    getCatalogMeta()
      .then((d) => { if (!cancelled) setData(d && typeof d === "object" ? d : {}); })
      .catch((e) => { if (!cancelled) setError(t(errorMessageKey(e))); });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line

  const categories = Array.isArray(data?.categories) ? data.categories : [];
  const brands = Array.isArray(data?.brands) ? data.brands : [];
  return (
    <div>
      <AdminTitle titleKey="pages.adminCatalogMeta" />
      <AdminState error={error} loading={!data && !error}
        empty={!!data && categories.length === 0 && brands.length === 0} />
      {data && (
        <div className="admin-grid">
          <Section title={`${t("admin.categories")} (${categories.length})`}>
            <MetaTable rows={categories} locale={locale} t={t} />
          </Section>
          <Section title={`${t("admin.brands")} (${brands.length})`}>
            <MetaTable rows={brands} locale={locale} t={t} />
          </Section>
        </div>
      )}
    </div>
  );
}
