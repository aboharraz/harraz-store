import { useParams } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { getCategory, productsInCategory, loc } from "../../data/catalog.ts";
import { ProductListing } from "../../components/commerce/ProductListing.tsx";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
import { EmptyState } from "../../components/ui/States.tsx";
export function CategoryPage() {
  const { slug } = useParams();
  useCatalogState(); // re-render when the async catalog (API/demo fixture) arrives
  const { t, locale } = useLocale();
  const category = slug ? getCategory(slug) : undefined;
  if (!category) return <section className="container page-shell"><EmptyState title={t("shop.noResults")} body={t("shop.noResultsBody")} /></section>;
  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[{ label: t("nav.home"), to: "/" }, { label: t("shop.categoriesTitle"), to: "/categories" }, { label: category.name[loc(locale)] }]} />
      <h1>{category.name[loc(locale)]}</h1>
      <p className="text-muted">{category.blurb[loc(locale)]}</p>
      <ProductListing products={productsInCategory(slug ?? "")} />
    </section>
  );
}
