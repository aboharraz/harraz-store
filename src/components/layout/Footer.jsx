import { Link } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { whatsappLink } from "../../utils/whatsappLink.js";
import { visibleCategories } from "../../data/catalog.ts";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { Logo } from "../brand/Logo.tsx";
import "./Footer.css";
// Compact centered footer (Ahmed 2026-12-12): shop links are only
// non-empty categories + store/wholesale/favourites; support/company
// links all land on real pages. NO «التواصل والدفع» section — the
// deposit channels (Vodafone Cash / InstaPay) live in checkout and
// the WhatsApp order flow only, never in the footer.
export function Footer() {
  const { t, locale } = useLocale();
  const catalog = useCatalogState(); // re-render when catalog arrives
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div>
          <p className="footer-logo"><Logo /></p>
          <p className="text-muted">{t("store.tagline")}</p>
          {catalog.source === "demo" && <p className="demo-notice">{t("shell.demoNotice")}</p>}
        </div>
        <nav aria-label={t("footer.shop")}>
          <h3>{t("footer.shop")}</h3>
          <Link to="/shop">{t("nav.shop")}</Link>
          <Link to="/wholesale">{t("nav.wholesale")}</Link>
          {visibleCategories().slice(0, 5).map((c) => (<Link key={c.slug} to={`/category/${c.slug}`}>{c.name[locale]}</Link>))}
          <Link to="/wishlist">{t("nav.wishlist")}</Link>
        </nav>
        <nav aria-label={t("footer.support")}>
          <h3>{t("footer.support")}</h3>
          <Link to="/faq">{t("pages.faq")}</Link>
          <Link to="/shipping">{t("pages.shipping")}</Link>
          <Link to="/returns-warranty">{t("pages.returnsWarranty")}</Link>
          <Link to="/track-order">{t("pages.trackOrder")}</Link>
          <Link to="/account">{t("nav.account")}</Link>
          <Link to="/notifications">{t("nav.notifications")}</Link>
          <a href={whatsappLink("HARRAZ STORE support")} target="_blank" rel="noreferrer">{t("footer.whatsappSupport")}</a>
        </nav>
        <nav aria-label={t("footer.company")}>
          <h3>{t("footer.company")}</h3>
          <Link to="/about">{t("pages.about")}</Link>
          <Link to="/contact">{t("pages.contact")}</Link>
          <Link to="/privacy">{t("pages.privacy")}</Link>
          <Link to="/terms">{t("pages.terms")}</Link>
        </nav>
      </div>
      <div className="container footer-base"><span>{t("footer.rights")}</span></div>
    </footer>
  );
}
