import { useEffect } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { LanguageToggle } from "../components/layout/LanguageToggle.jsx";
import { ThemeToggle } from "../components/layout/ThemeToggle.jsx";
import { useLocale } from "../context/LocaleContext.tsx";
import { trackEvent } from "../services/api/events.ts";
import "./CheckoutLayout.css";
// Distraction-free checkout shell (Spec 3.3): no nav, no frosted bottom bar.
export function CheckoutLayout() {
  const { t } = useLocale();
  const { pathname } = useLocation();
  useEffect(() => { trackEvent("page_view"); }, [pathname]);
  return (
    <div className="checkout-layout">
      <header className="checkout-header">
        <div className="container checkout-header-inner">
          <Link to="/" className="logo">HARRAZ <span>STORE</span></Link>
          <span className="text-muted">{t("checkout.secureNote")}</span>
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>
      <main className="container"><Outlet /></main>
    </div>
  );
}
