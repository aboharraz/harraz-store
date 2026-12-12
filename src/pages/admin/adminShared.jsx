import { useLocale } from "../../context/LocaleContext.tsx";
import { formatEGP, formatNumber } from "../../i18n/formatters.js";
import { orderStatusLabelKey, depositStatusLabelKey } from "../../domain/orders/statusLabels.ts";
import { numOrNull } from "../../services/api/adminApi.ts";
import { dash } from "./adminHelpers.ts";

// Shared admin building blocks (2026-12-12 rebuild). Defensive by
// design: any missing/odd API value renders "—", never a crash and
// never an invented number. All text centered (owner rule).

/** Money from the API is a decimal EGP string/number → localized EGP. */
export function Money({ value }) {
  const { locale } = useLocale();
  const n = numOrNull(value);
  if (n === null) return "—";
  return <span className="ltr-isolate">{formatEGP(Math.round(n * 100), locale)}</span>;
}

export function Num({ value }) {
  const { locale } = useLocale();
  const n = numOrNull(value);
  return n === null ? "—" : formatNumber(n, locale);
}

export function DateTime({ value }) {
  const { locale } = useLocale();
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-EG", {
    dateStyle: "medium", timeStyle: "short",
  }).format(d);
}

export function OrderStatus({ code }) {
  const { t } = useLocale();
  return code ? t(orderStatusLabelKey(code)) : "—";
}
export function DepositStatus({ code }) {
  const { t } = useLocale();
  return code ? t(depositStatusLabelKey(code)) : "—";
}
export function ProductStatus({ code }) {
  const { t } = useLocale();
  const key = { ACTIVE: "admin.statusActive", DRAFT: "admin.statusDraft", ARCHIVED: "admin.statusArchived" }[String(code ?? "").toUpperCase()];
  return key ? t(key) : dash(code);
}

export function AdminTitle({ titleKey }) {
  const { t } = useLocale();
  return <h1 className="admin-title">{t(titleKey)}</h1>;
}

export function AdminState({ error, loading, empty, emptyText }) {
  const { t } = useLocale();
  if (error) return <p role="alert" className="admin-alert">{error}</p>;
  if (loading) return <p role="status" className="admin-empty">{t("admin.loading")}</p>;
  if (empty) return <p role="status" className="admin-empty">{emptyText ?? t("admin.empty")}</p>;
  return null;
}

export function Pagination({ page, count, pageSize, onPage }) {
  const { t } = useLocale();
  const pages = Math.max(1, Math.ceil((count || 0) / pageSize));
  if (pages <= 1) return null;
  return (
    <p className="admin-toolbar admin-pagination">
      <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>{t("shop.prevPage")}</button>
      <span>{t("shop.pageOf").replace("{page}", String(page)).replace("{pages}", String(pages))}</span>
      <button type="button" className="btn btn-secondary btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>{t("shop.nextPage")}</button>
    </p>
  );
}

export function TableWrap({ children }) {
  return <div className="admin-table-wrap"><table className="admin-table admin-table-center">{children}</table></div>;
}

/** Clean CSS bar chart: rows of {label, value, display?}. No deps. */
export function BarChart({ rows, emptyText }) {
  const { t, locale } = useLocale();
  const clean = (rows ?? []).filter((r) => r && r.label !== undefined && numOrNull(r.value) !== null);
  if (!clean.length) return <p className="admin-empty">{emptyText ?? t("admin.noDataYet")}</p>;
  const max = Math.max(...clean.map((r) => Number(r.value)), 1);
  return (
    <div className="admin-bars">
      {clean.map((r, i) => (
        <div className="admin-bar-row" key={`${r.label}-${i}`}>
          <span className="admin-bar-label" title={String(r.label)}>{dash(r.label)}</span>
          <span className="admin-bar-track" aria-hidden="true">
            <span className="admin-bar-fill" style={{ width: `${Math.max(2, (Number(r.value) / max) * 100)}%` }} />
          </span>
          <strong className="admin-bar-value">{r.display ?? formatNumber(Number(r.value), locale)}</strong>
        </div>
      ))}
    </div>
  );
}

export function Section({ title, children }) {
  return (
    <section className="admin-card">
      <h2 className="admin-card-title">{title}</h2>
      {children}
    </section>
  );
}
