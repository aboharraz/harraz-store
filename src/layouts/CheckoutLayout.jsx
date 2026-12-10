import { Link, Outlet } from "react-router-dom";
import { LanguageToggle } from "../components/layout/LanguageToggle.jsx";
import { useLocale } from "../context/LocaleContext.tsx";
import "./CheckoutLayout.css";
// Distraction-free checkout shell (Spec 3.3): no nav, no frosted bottom bar.
export function CheckoutLayout() {
  const { t } = useLocale();
  return (
    <div className="checkout-layout">
      <header className="checkout-header">
        <div className="container checkout-header-inner">
          <Link to="/" className="logo">HARRAZ <span>STORE</span></Link>
          <span className="text-muted">{t("checkout.secureNote")}</span>
          <LanguageToggle />
        </div>
      </header>
      <main className="container"><Outlet /></main>
    </div>
  );
}
