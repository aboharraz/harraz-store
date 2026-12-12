import { useEffect, useLayoutEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Header } from "../components/layout/Header.jsx";
import { DesktopNav } from "../components/layout/DesktopNav.jsx";
import { FrostedBottomNav } from "../components/layout/FrostedBottomNav.jsx";
import { Footer } from "../components/layout/Footer.jsx";
import { useLocale } from "../context/LocaleContext.tsx";
import { useCatalogState } from "../context/CatalogContext.tsx";
import { trackEvent } from "../services/api/events.ts";
import "./StoreLayout.css";
export function StoreLayout() {
  const { t } = useLocale();
  const catalog = useCatalogState();
  const { pathname, hash } = useLocation();
  // On product pages the sticky purchase bar replaces the floating bottom
  // nav (owner "After" reference) — the two never overlap.
  const onProductPage = pathname.startsWith("/product/");
  // Every navigation opens at the TOP of the new page (Ahmed 2026-12-12:
  // clicking anything landed scrolled at the footer — ScrollRestoration
  // restored the old scroll position). Intentional hash anchors only
  // exception. Manual restoration stops the browser interfering.
  // Event tracking (2026-12-12): page_view per storefront route.
  useEffect(() => { trackEvent("page_view"); }, [pathname]);
  useLayoutEffect(() => {
    if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
    if (!hash) window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname, hash]);
  // Staggered text reveal on each page open/navigation (Ahmed 2026-12-12).
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.querySelector(".route-enter");
    if (!root) return;
    let order = 0;
    const arm = (el) => {
      if (el.dataset.staggered) return;
      el.dataset.staggered = "1";
      el.style.setProperty("--stagger-delay", `${Math.min(order++ * 55, 660)}ms`);
      el.classList.add("stagger-in");
    };
    const scan = () => root.querySelectorAll("h1, h2, h3, .section-head, .product-card, .category-card, .rw-card, .trust-list li")
      .forEach((el) => { if (el.getBoundingClientRect().top < window.innerHeight * 1.15) arm(el); });
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(root, { childList: true, subtree: true });
    const stop = window.setTimeout(() => mo.disconnect(), 2500);
    return () => { mo.disconnect(); window.clearTimeout(stop); };
  }, [pathname]);
  return (
    <div className="store-layout">
      <a className="skip-link" href="#main-content">{t("a11y.skipToContent")}</a>
      <Header />
      <DesktopNav />
      {catalog.source === "api-loading" && <p className="demo-banner" role="status">{t("shop.catalogLoading")}</p>}
      {catalog.source === "api-error" && <p className="demo-banner" role="alert">{t("shop.catalogError")} <button type="button" className="btn btn-secondary btn-sm" onClick={catalog.retry}>{t("shop.retry")}</button></p>}
      {catalog.source === "api-empty" && <p className="demo-banner" role="status">{t("shop.catalogEmpty")}</p>}
      <main id="main-content" className="store-main"><div className="route-enter" key={pathname}><Outlet /></div></main>
      <Footer />
      {!onProductPage && <FrostedBottomNav />}
    </div>
  );
}
