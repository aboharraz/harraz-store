import { useNavigate } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { useShop } from "../../context/ShopContext.tsx";
import { getProduct } from "../../data/catalog.ts";
import { ProductCard } from "../../components/commerce/ProductCard.tsx";
import { EmptyState } from "../../components/ui/States.tsx";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
export function WishlistPage() {
  const { t } = useLocale();
  useCatalogState(); // re-render when the async catalog (API/demo fixture) arrives
  const navigate = useNavigate();
  const { wishlist } = useShop();
  const items = wishlist.map(getProduct).filter((p): p is NonNullable<typeof p> => Boolean(p));
  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[{ label: t("nav.home"), to: "/" }, { label: t("pages.wishlist") }]} />
      <h1>{t("pages.wishlist")}</h1>
      {items.length === 0
        ? <EmptyState title={t("shop.wishEmpty")} body={t("shop.wishEmptyBody")} actionLabel={t("shop.continueShopping")} onAction={() => navigate("/shop")} />
        : <div className="product-grid">{items.map((p) => <ProductCard key={p.slug} product={p} />)}</div>}
    </section>
  );
}
