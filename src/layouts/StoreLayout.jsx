import { Outlet, useLocation } from "react-router-dom";
import { Header } from "../components/layout/Header.jsx";
import { DesktopNav } from "../components/layout/DesktopNav.jsx";
import { FrostedBottomNav } from "../components/layout/FrostedBottomNav.jsx";
import { Footer } from "../components/layout/Footer.jsx";
import { useLocale } from "../context/LocaleContext.tsx";
import "./StoreLayout.css";
export function StoreLayout() {
  const { t } = useLocale();
  const { pathname } = useLocation();
  // On product pages the sticky purchase bar replaces the floating bottom
  // nav (owner "After" reference) — the two never overlap.
  const onProductPage = pathname.startsWith("/product/");
  return (
    <div className="store-layout">
      <a className="skip-link" href="#main-content">{t("a11y.skipToContent")}</a>
      <Header />
      <DesktopNav />
      <main id="main-content" className="store-main"><div className="route-enter" key={pathname}><Outlet /></div></main>
      <Footer />
      {!onProductPage && <FrostedBottomNav />}
    </div>
  );
}
