import { Link } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { loc, visibleCategories } from "../../data/catalog.ts";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
import { CATEGORY_COLORS, CATEGORY_ICONS } from "../../components/brand/categoryIcons.ts";
import "./HomePage.css";
export function CategoriesPage() {
  const { t, locale } = useLocale();
  useCatalogState(); // re-render when the async catalog (API/demo fixture) arrives
  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[{ label: t("nav.home"), to: "/" }, { label: t("shop.categoriesTitle") }]} />
      <h1>{t("shop.categoriesTitle")}</h1>
      <div className="category-grid">
        {visibleCategories().map((c) => {
          const Icon = CATEGORY_ICONS[c.slug];
          return (
          <Link key={c.slug} to={`/category/${c.slug}`} className="category-card"
            style={{ ["--cat-color" as string]: CATEGORY_COLORS[c.slug] ?? "#C7CDD6" }}>
            <span className="category-card-icon" aria-hidden="true">{Icon && <Icon size={26} strokeWidth={1.7} />}</span>
            <span className="category-card-name">{c.name[loc(locale)]}</span>
            <span className="text-muted">{c.blurb[loc(locale)]}</span>
          </Link>
          );
        })}
      </div>
    </section>
  );
}
