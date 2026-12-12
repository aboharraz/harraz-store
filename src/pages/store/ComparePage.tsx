import { useNavigate } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { useShop } from "../../context/ShopContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { getProduct, getCategory, loc } from "../../data/catalog.ts";
import type { Product } from "../../data/catalog.ts";
import { EmptyState } from "../../components/ui/States.tsx";
import { formatEGP } from "../../i18n/formatters.js";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
import "./ProductDetailsPage.css";
export function ComparePage() {
  const { t, locale } = useLocale();
  useCatalogState(); // re-render when the async catalog (API/demo fixture) arrives
  const navigate = useNavigate();
  const { compare, toggleCompare } = useShop();
  const { isWholesale } = useAuth();
  const items = compare.map(getProduct).filter((p): p is Product => Boolean(p));
  if (items.length === 0) return (
    <section className="container page-shell"><h1>{t("shop.compareTitle")}</h1>
      <EmptyState title={t("shop.compareEmpty")} body={t("shop.compareEmptyBody")} actionLabel={t("shop.continueShopping")} onAction={() => navigate("/shop")} /></section>);
  const stockLabel = (s: string) => (s === "in_stock" ? t("uikit.inStock") : s === "low" ? t("uikit.lowStock") : s === "unknown" ? t("shop.stockUnknown") : t("uikit.outOfStock"));
  const rows: { label: string; get: (p: Product) => string | number }[] = [
    { label: t("shop.price"), get: (p) => formatEGP(p.priceMinor, locale) },
    { label: t("shop.wholesaleFrom"), get: (p) => isWholesale && p.wholesalePriceMinor != null ? formatEGP(p.wholesalePriceMinor, locale) : t("shop.wholesaleRegisterInvite") },
    { label: t("shop.moq").replace("{n}", ""), get: (p) => p.moq },
    { label: t("shop.brand"), get: (p) => p.brand },
    { label: t("shop.categories"), get: (p) => getCategory(p.category)?.name[loc(locale)] ?? "" },
    { label: t("shop.stock"), get: (p) => stockLabel(p.stockStatus) },
  ];
  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[{ label: t("nav.home"), to: "/" }, { label: t("pages.compare") }]} />
      <h1>{t("shop.compareTitle")}</h1>
      <div style={{ overflowX: "auto" }}>
        <table className="spec-table">
          <thead><tr><th scope="col">{t("shop.field")}</th>{items.map((p) => <th key={p.slug} scope="col">{p.name[loc(locale)]} <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggleCompare(p.slug)} aria-label={`${t("shop.remove")} ${p.name[loc(locale)]}`}>×</button></th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.label}><th scope="row">{r.label}</th>{items.map((p) => <td key={p.slug}>{r.get(p)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}
