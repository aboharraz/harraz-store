import { Link } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { whatsappLink } from "../../utils/whatsappLink.js";
import { CATEGORIES } from "../../data/catalog.ts";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { depositConfig } from "../../config/checkout.config.ts";
import { Logo } from "../brand/Logo.tsx";
import "./Footer.css";
export function Footer() {
  const { t, locale } = useLocale();
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div>
          <p className="footer-logo"><Logo /></p>
          <p className="text-muted">{t("store.tagline")}</p>
          {useCatalogState().source === "demo" && <p className="demo-notice">{t("shell.demoNotice")}</p>}
        </div>
        <nav aria-label={t("footer.shop")}>
          <h3>{t("footer.shop")}</h3>
          <Link to="/shop">{t("nav.shop")}</Link>
          <Link to="/wholesale">{t("nav.wholesale")}</Link>
          {CATEGORIES.slice(0, 5).map((c) => (<Link key={c.slug} to={`/category/${c.slug}`}>{c.name[locale]}</Link>))}
          <Link to="/wishlist">{t("nav.wishlist")}</Link>
        </nav>
        <nav aria-label={t("footer.support")}>
          <h3>{t("footer.support")}</h3>
          <Link to="/faq">{t("pages.faq")}</Link>
          <Link to="/shipping">{t("pages.shipping")}</Link>
          <Link to="/returns-warranty">{t("pages.returnsWarranty")}</Link>
          <Link to="/track-order">{t("pages.trackOrder")}</Link>
          <a href={whatsappLink("HARRAZ STORE support")} target="_blank" rel="noreferrer">{t("footer.whatsappSupport")}</a>
        </nav>
        <nav aria-label={t("footer.company")}>
          <h3>{t("footer.company")}</h3>
          <Link to="/about">{t("pages.about")}</Link>
          <Link to="/contact">{t("pages.contact")}</Link>
          <Link to="/privacy">{t("pages.privacy")}</Link>
          <Link to="/terms">{t("pages.terms")}</Link>
        </nav>
        <nav aria-label={t("footer.contactPay")}>
          <h3>{t("footer.contactPay")}</h3>
          <a href={whatsappLink("HARRAZ STORE support")} target="_blank" rel="noreferrer">{t("footer.whatsappSupport")}</a>
          {/* Only payment methods actually configured for this store
              (deposit channels from the single checkout config). */}
          {depositConfig.channels.map((c) => (
            <span key={c.name}>{c.name}: <span className="num ltr-isolate">{c.number}</span></span>
          ))}
          <span className="text-muted">{depositConfig.channelInstructions[locale]}</span>
        </nav>
      </div>
      <div className="container footer-base"><span>{t("footer.rights")}</span></div>
    </footer>
  );
}
