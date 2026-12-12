import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useShop } from "../../context/ShopContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { PRODUCTS, getProduct, loc, visibleCategories } from "../../data/catalog.ts";
import { VideoRibbonHero } from "../../components/commerce/VideoRibbonHero.tsx";
import { ProductCard } from "../../components/commerce/ProductCard.tsx";
import { CATEGORY_COLORS, CATEGORY_ICONS } from "../../components/brand/categoryIcons.ts";
import { Check } from "lucide-react";
import { topOfferPerCategory } from "../../domain/pricing/pricing.ts";
import "./HomePage.css";
// Complete homepage: announcement (in Header) → VideoRibbonHero (scroll
// ribbon of the 8 categories landing in a grid; replaces the old Gateway3D
// section + hero, 2026-12-10) → categories → featured → offers (data-driven,
// hides when empty) → retail & wholesale → trust → recently viewed.
export function HomePage() {
  const { t, locale } = useLocale();
  const { recentlyViewed } = useShop();
  const featured = PRODUCTS.filter((p) => p.featured);
  // Current Offers (Ahmed 2026-12-12): highest-discount offer from
  // EACH non-empty category, grouped by category, groups ordered by
  // that offer's discount desc — not a flat top-12 overall.
  const offerGroups = topOfferPerCategory(PRODUCTS, visibleCategories().map((c) => c.slug))
    .map((g) => ({ ...g, category: visibleCategories().find((c) => c.slug === g.categorySlug) }))
    .filter((g) => g.category);
  // Second product row (big-store homepage rhythm): a spotlight on the
  // largest real category, with its own section header + view-all route.
  const spotlightCat = visibleCategories()
    .map((c) => ({ c, n: PRODUCTS.filter((p) => p.category === c.slug).length }))
    .sort((a, b) => b.n - a.n)[0];
  const spotlight = spotlightCat && spotlightCat.n >= 4
    ? { category: spotlightCat.c, products: PRODUCTS.filter((p) => p.category === spotlightCat.c.slug).slice(0, 8) }
    : null;
  const recent = recentlyViewed.map(getProduct).filter((p): p is NonNullable<typeof p> => Boolean(p));
  // Categories: show only the 4 most important first (by real product
  // count; screen protectors/speakers/cables/chargers lead the catalog),
  // rest behind «عرض المزيد» (Ahmed 2026-12-12 — not all at once).
  const [catsExpanded, setCatsExpanded] = useState(false);
  const sortedCats = [...visibleCategories()].sort((a, b) =>
    PRODUCTS.filter((p) => p.category === b.slug).length -
    PRODUCTS.filter((p) => p.category === a.slug).length);
  const visibleCats = catsExpanded ? sortedCats : sortedCats.slice(0, 4);
  const homeRef = useRef<HTMLDivElement>(null);
  // Scroll reveal: sections rise in once (transform/opacity only).
  // Reduced-motion users get everything visible immediately.
  useEffect(() => {
    const root = homeRef.current;
    if (!root) return;
    const els = root.querySelectorAll(".reveal");
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
      els.forEach((el) => el.classList.add("is-visible"));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-visible"); io.unobserve(e.target); }
    }, { threshold: 0.06, rootMargin: "0px 0px -6% 0px" });
    // Arm the hidden state only on sections below the fold; anything
    // already on screen (or if this effect never runs) stays visible.
    els.forEach((el) => {
      if (el.getBoundingClientRect().top > window.innerHeight * 0.92) {
        el.classList.add("reveal-armed");
        io.observe(el);
      } else {
        el.classList.add("is-visible");
      }
    });
    // Safety net: nothing may stay hidden longer than 2.5s, whatever happens.
    const safety = window.setTimeout(() => {
      els.forEach((el) => el.classList.add("is-visible"));
    }, 2500);
    return () => { io.disconnect(); window.clearTimeout(safety); };
  }, [recent.length]);
  return (
    <div className="home" ref={homeRef}>
      <VideoRibbonHero />

      {useCatalogState().source === "demo" && (
        <div className="container"><p className="demo-banner" role="note">{t("shop.demoBanner")}</p></div>
      )}

      <section className="container home-section reveal" id="home-store" aria-labelledby="cat-title">
        <div className="section-head"><h2 id="cat-title">{t("shop.categories")}</h2><Link to="/categories">{t("shop.viewAll")}</Link></div>
        <div className="category-grid">
          {visibleCats.map((c) => {
            const Icon = CATEGORY_ICONS[c.slug];
            return (
            <Link key={c.slug} to={`/category/${c.slug}`} className="category-card"
              style={{ ["--cat-color" as string]: CATEGORY_COLORS[c.slug] ?? "#C7CDD6" }}>
              <span className="category-card-icon" aria-hidden="true">{Icon && <Icon size={26} strokeWidth={1.7} />}</span>
              <span className="category-card-name">{c.name[loc(locale)]}</span>
            </Link>
            );
          })}
        </div>
        {sortedCats.length > 4 && (
          <button type="button" className="btn btn-secondary btn-md cats-more"
            aria-expanded={catsExpanded} onClick={() => setCatsExpanded((v) => !v)}>
            {catsExpanded ? (locale === "ar" ? "عرض أقل" : "Show less")
                          : (locale === "ar" ? "عرض المزيد" : "Show more")}
          </button>
        )}
      </section>

      <section className="container home-section reveal" id="home-products" aria-labelledby="feat-title">
        <div className="section-head"><h2 id="feat-title">{t("shop.featured")}</h2><Link to="/shop">{t("shop.viewAll")}</Link></div>
        <div className="product-grid">{featured.map((p) => <ProductCard key={p.slug} product={p} />)}</div>
      </section>

      {offerGroups.length > 0 && (
        <section className="container home-section reveal" aria-labelledby="promo-title">
          <div className="section-head"><h2 id="promo-title">{t("shop.promoTitle")}</h2></div>
          <div className="offer-groups">
            {offerGroups.map((g) => (
              <div key={g.categorySlug} className="offer-group">
                <h3 className="offer-group-title">
                  <Link to={`/category/${g.categorySlug}`}>{g.category!.name[loc(locale)]}</Link>
                </h3>
                <ProductCard product={g.product} />
              </div>
            ))}
          </div>
        </section>
      )}

      {spotlight && (
        <section className="container home-section reveal" aria-labelledby="spot-title">
          <div className="section-head"><h2 id="spot-title">{spotlight.category.name[loc(locale)]}</h2><Link to={`/category/${spotlight.category.slug}`}>{t("shop.viewAll")}</Link></div>
          <div className="product-grid">{spotlight.products.map((p) => <ProductCard key={p.slug} product={p} />)}</div>
        </section>
      )}

      <section className="container home-section rw-grid reveal" aria-label={t("shop.retailTitle")}>
        <article className="rw-card">
          <h2>{t("shop.retailTitle")}</h2><p className="text-muted">{t("shop.retailBody")}</p>
          <Link to="/shop" className="btn btn-primary btn-md">{t("shop.heroPrimary")}</Link>
        </article>
        <article className="rw-card">
          <h2>{t("shop.wholesaleTitle")}</h2><p className="text-muted">{t("shop.wholesaleBody")}</p>
          <Link to="/wholesale" className="btn btn-secondary btn-md">{t("shop.wholesaleCta")}</Link>
        </article>
      </section>

      <section className="container home-section reveal" aria-labelledby="trust-title">
        <h2 id="trust-title">{t("shop.trustTitle")}</h2>
        <ul className="trust-list">
          {[t("shop.trust1"), t("shop.trust2"), t("shop.trust3"), t("shop.trust4")].map((x) => <li key={x}><span className="trust-check" aria-hidden="true"><Check size={14} strokeWidth={3} /></span> {x}</li>)}
        </ul>
      </section>

      {recent.length > 0 && (
        <section className="container home-section reveal" aria-labelledby="recent-title">
          <div className="section-head"><h2 id="recent-title">{t("shop.recentlyViewed")}</h2></div>
          <div className="product-grid">{recent.map((p) => <ProductCard key={p.slug} product={p} />)}</div>
        </section>
      )}
    </div>
  );
}
