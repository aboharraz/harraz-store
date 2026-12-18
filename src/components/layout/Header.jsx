import { Link, NavLink, useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { Bell, Heart, ShieldCheck, ShoppingCart, Store, User } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { Logo } from "../brand/Logo.tsx";
import { ICON } from "../brand/iconSizes.ts";
import { LanguageToggle } from "./LanguageToggle.jsx";
import { ThemeToggle } from "./ThemeToggle.jsx";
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
  const { user, status, isStaff } = useAuth();
  useCatalogState(); // re-render when catalog arrives (search facets)
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [headerHidden, setHeaderHidden] = useState(false);
  const headerRef = useRef(null);
  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQuery(query), 150);
    return () => window.clearTimeout(id);
  }, [query]);
  // Auto-hide header (Ahmed 2026-12-12): slides up while scrolling down,
  // reappears on scroll up, at the top, and when scrolling stops.
  // Transform only — the sticky header keeps its layout space, so the
  // page content never jumps. Never hides while typing in search.
  // A tapped header button (theme/language toggle) keeps focus on
  // mobile, so button/link focus must NOT pin the header open —
  // only text-entry focus does (Ahmed 2026-12-18).
  // Route change scrolls to top (StoreLayout), which re-shows via y<=8 below.
  useEffect(() => {
    let lastY = window.scrollY;
    let accumulated = 0;
    let stopTimer = 0;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        ticking = false;
        const y = window.scrollY;
        const delta = y - lastY;
        lastY = y;
        window.clearTimeout(stopTimer);
        stopTimer = window.setTimeout(() => setHeaderHidden(false), 1600);
        if (y <= 8) { accumulated = 0; setHeaderHidden(false); return; }
        const active = document.activeElement;
        const typing = headerRef.current?.contains(active) && active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.tagName === "SELECT" || active.isContentEditable);
        if (typing) { setHeaderHidden(false); return; }
        accumulated = Math.sign(delta) === Math.sign(accumulated) ? accumulated + delta : delta;
        if (accumulated > 8 && y > 60) { setHeaderHidden(true); accumulated = 0; }
        else if (accumulated < -8) { setHeaderHidden(false); accumulated = 0; }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); window.clearTimeout(stopTimer); };
  }, []);
  return (
    <header ref={headerRef} className={`site-header${headerHidden ? " site-header--hidden" : ""}`} inert={headerHidden || undefined}>
      <div className="announcement-bar"><div className="container">{t("announcement")}</div></div>
      <div className="container header-main">
        <Link to="/" className="logo-link" aria-label={t("store.name")}><Logo /></Link>
        <div className="header-search">
          <SearchBar value={query} onChange={setQuery}
            onSubmit={(v) => navigate(`/search?q=${encodeURIComponent(v ?? query)}`)}
            suggestions={searchProducts(PRODUCTS, visibleCategories(), debouncedQuery).slice(0, 6).map((p) => ({ id: p.slug, label: p.name[locale] ?? p.name.en, hint: [p.brand, p.sku].filter(Boolean).join(" · "), value: p.sku ?? p.name[locale] ?? p.name.en }))}
            placeholder={t("nav.search")} searchLabel={t("uikit.searchLabel")} suggestionsLabel={t("uikit.suggestions")} />
        </div>
        <nav className="header-actions" aria-label={t("a11y.mainNav")}>
          <NavLink to="/wholesale" className="header-action"><Store size={ICON.header} aria-hidden="true" /><span>{t("nav.wholesale")}</span></NavLink>
          <NavLink to="/notifications" className="header-action"><Bell size={ICON.header} aria-hidden="true" /><span>{t("nav.notifications")}</span></NavLink>
          <NavLink to="/wishlist" className="header-action"><Heart size={ICON.header} aria-hidden="true" /><span>{t("nav.wishlist")}</span>{wishlist.length > 0 && <span className="header-badge ltr-isolate">{wishlist.length}</span>}</NavLink>
          <NavLink to="/cart" className="header-action" data-cart-target><ShoppingCart size={ICON.header} aria-hidden="true" /><span>{t("nav.cart")}</span>{cartCount > 0 && <span className="header-badge ltr-isolate" data-cart-badge>{cartCount}</span>}</NavLink>
          {isStaff && (
            <NavLink to="/store-ops" className="header-action"><ShieldCheck size={ICON.header} aria-hidden="true" /><span>{t("nav.admin")}</span></NavLink>
          )}
          <NavLink to="/account" className="header-action"><User size={ICON.header} aria-hidden="true" /><span>{user || status === "checking" || status === "unknown" || status === "offline" ? t("nav.account") : t("auth.login")}</span></NavLink>
          <ThemeToggle />
          <LanguageToggle />
        </nav>
      </div>
    </header>
  );
}
