import { NavLink } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { visibleCategories } from "../../data/catalog.ts";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import "./DesktopNav.css";
// Category links derive from the single catalog source of truth
// (src/data/catalog.ts) — empty categories are never rendered.
export function DesktopNav() {
  const { t, locale } = useLocale();
  useCatalogState(); // re-render when the async catalog arrives
  return (
    <nav className="desktop-nav" aria-label={t("a11y.mainNav")}>
      <div className="container desktop-nav-inner">
        <NavLink to="/shop">{t("nav.shop")}</NavLink>
        {visibleCategories().map((c) => (<NavLink key={c.slug} to={`/category/${c.slug}`}>{c.name[locale]}</NavLink>))}
        <NavLink to="/wholesale">{t("nav.wholesale")}</NavLink>
      </div>
    </nav>
  );
}
