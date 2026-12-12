import { useNavigate, useParams } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { getCategory, productsInCategory, loc } from "../../data/catalog.ts";
import { ProductListing } from "../../components/commerce/ProductListing.tsx";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
import { EmptyState } from "../../components/ui/States.tsx";
export function CategoryPage() {
  const { slug } = useParams();
  const catalog = useCatalogState(); // re-render when the async catalog arrives
  const { t, locale } = useLocale();
  const navigate = useNavigate();
  const category = slug ? getCategory(slug) : undefined;
  const products = slug ? productsInCategory(slug) : [];
  // Still loading and nothing known yet — honest loading, not not-found.
  if (!category && catalog.source === "api-loading") {
    return <section className="container page-shell"><EmptyState title={t("shop.catalogLoading")} body="" /></section>;
  }
  // Unknown slug, or a category with zero products in the loaded
  // catalog (empty categories are hidden from every UI surface; a
  // direct link lands here) — honest empty state back to categories.
  if (!category || (products.length === 0 && catalog.source !== "api-loading")) {
    return (
      <section className="container page-shell">
        <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[{ label: t("nav.home"), to: "/" }, { label: t("shop.categoriesTitle"), to: "/categories" }]} />
        <EmptyState title={t("shop.categoryEmptyTitle")} body={t("shop.categoryEmptyBody")}
          actionLabel={t("shop.categoriesTitle")} onAction={() => navigate("/categories")} />
      </section>
    );
  }
  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[{ label: t("nav.home"), to: "/" }, { label: t("shop.categoriesTitle"), to: "/categories" }, { label: category.name[loc(locale)] }]} />
      <h1>{category.name[loc(locale)]}</h1>
      <p className="text-muted">{category.blurb[loc(locale)]}</p>
      <ProductListing products={products} />
    </section>
  );
}
