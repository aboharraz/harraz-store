import { Link, NavLink, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { Bell, Heart, ShoppingCart, Store, User } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { Logo } from "../brand/Logo.tsx";
import { ICON } from "../brand/iconSizes.ts";
import { LanguageToggle } from "./LanguageToggle.jsx";
import { SearchBar } from "./SearchBar.jsx";
import { useShop } from "../../context/ShopContext.tsx";
import { PRODUCTS, visibleCategories } from "../../data/catalog.ts";
import { useAuth } from "../../context/AuthContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { searchProducts } from "../../domain/search/search.ts";
import "./Header.css";

export function Header() {
  const { t, locale } = useLocale();
  const { cartCount, wishlist } = useShop();
  const { user, status } = useAuth();
  useCatalogState(); // re-render when catalog arrives (search facets)
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQuery(query), 150);
    return () => window.clearTimeout(id);
  }, [query]);
  return (
    <header className="site-header">
      <div className="announcement-bar"><div className="container">{t("announcement")}</div></div>
      <div className="container header-main">
        <Link to="/" className="logo-link" aria-label={t("store.name")}><Logo /></Link>
        <div className="header-search">
          <SearchBar value={query} onChange={setQuery}
            onSubmit={(v) => navigate(`/search?q=${encodeURIComponent(v ?? query)}`)}
            suggestions={searchProducts(PRODUCTS, visibleCategories(), debouncedQuery).slice(0, 6).map((p) => ({ id: p.slug, label: p.name[locale], hint: p.brand, value: p.name.en }))}
            placeholder={t("nav.search")} searchLabel={t("uikit.searchLabel")} suggestionsLabel={t("uikit.suggestions")} />
        </div>
        <nav className="header-actions" aria-label={t("a11y.mainNav")}>
          <NavLink to="/wholesale" className="header-action"><Store size={ICON.header} aria-hidden="true" /><span>{t("nav.wholesale")}</span></NavLink>
          <NavLink to="/notifications" className="header-action"><Bell size={ICON.header} aria-hidden="true" /><span>{t("nav.notifications")}</span></NavLink>
          <NavLink to="/wishlist" className="header-action"><Heart size={ICON.header} aria-hidden="true" /><span>{t("nav.wishlist")}</span>{wishlist.length > 0 && <span className="header-badge ltr-isolate">{wishlist.length}</span>}</NavLink>
          <NavLink to="/cart" className="header-action" data-cart-target><ShoppingCart size={ICON.header} aria-hidden="true" /><span>{t("nav.cart")}</span>{cartCount > 0 && <span className="header-badge ltr-isolate" data-cart-badge>{cartCount}</span>}</NavLink>
          <NavLink to="/account" className="header-action"><User size={ICON.header} aria-hidden="true" /><span>{user || status === "checking" || status === "offline" ? t("nav.account") : t("auth.login")}</span></NavLink>
          <LanguageToggle />
        </nav>
      </div>
    </header>
  );
}
