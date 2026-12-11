import { Link } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { CATEGORIES, PRODUCTS, loc } from "../../data/catalog.ts";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
import "./HomePage.css";
export function CategoriesPage() {
  const { t, locale } = useLocale();
  useCatalogState(); // re-render when the async catalog (API/demo fixture) arrives
  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[{ label: t("nav.home"), to: "/" }, { label: t("shop.categoriesTitle") }]} />
      <h1>{t("shop.categoriesTitle")}</h1>
      <div className="category-grid">
        {CATEGORIES.map((c) => (
          <Link key={c.slug} to={`/category/${c.slug}`} className="category-card">
            <img src={c.image} alt="" loading="lazy" width="800" height="800" />
            <span className="category-card-name">{c.name[loc(locale)]}</span>
            <span className="text-muted">{c.blurb[loc(locale)]}</span>
            <span className="text-muted category-card-count">{t("shop.productsCount").replace("{n}", String(PRODUCTS.filter((p) => p.category === c.slug).length))}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
