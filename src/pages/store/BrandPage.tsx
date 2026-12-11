import { useParams } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { PRODUCTS } from "../../data/catalog.ts";
import { ProductListing } from "../../components/commerce/ProductListing.tsx";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
export function BrandPage() {
  const { slug } = useParams();
  useCatalogState(); // re-render when the async catalog (API/demo fixture) arrives
  const { t } = useLocale();
  const brand = PRODUCTS.find((p) => p.brand.toLowerCase().replace(/\s+/g, "-") === slug)?.brand ?? slug;
  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[{ label: t("nav.home"), to: "/" }, { label: t("pages.brand") }, { label: brand }]} />
      <h1>{brand}</h1>
      <ProductListing products={PRODUCTS.filter((p) => p.brand === brand)} />
    </section>
  );
}
