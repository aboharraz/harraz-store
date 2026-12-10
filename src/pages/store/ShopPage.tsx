import { useLocale } from "../../context/LocaleContext.tsx";
import { PRODUCTS } from "../../data/catalog.ts";
import { ProductListing } from "../../components/commerce/ProductListing.tsx";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
export function ShopPage() {
  const { t } = useLocale();
  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[{ label: t("nav.home"), to: "/" }, { label: t("pages.shop") }]} />
      <h1>{t("pages.shop")}</h1>
      <ProductListing products={PRODUCTS} showCategory />
    </section>
  );
}
