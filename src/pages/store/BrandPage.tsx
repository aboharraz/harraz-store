import { useParams } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { PRODUCTS } from "../../data/catalog.ts";
import { ProductListing } from "../../components/commerce/ProductListing.tsx";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
import { EmptyState } from "../../components/ui/States.tsx";
export function BrandPage() {
  const { slug } = useParams();
  const catalog = useCatalogState(); // re-render when the async catalog (API/demo fixture) arrives
  const { t } = useLocale();
  if (catalog.source === "api-loading" && PRODUCTS.length === 0) {
    return <section className="container page-shell"><EmptyState title={t("shop.catalogLoading")} body="" /></section>;
  }
  const brand = PRODUCTS.find((p) => p.brand.toLowerCase().replace(/\s+/g, "-") === slug)?.brand ?? slug;
  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[{ label: t("nav.home"), to: "/" }, { label: t("pages.brand") }, { label: brand }]} />
      <h1>{brand}</h1>
      <ProductListing products={PRODUCTS.filter((p) => p.brand === brand)} />
    </section>
  );
}
