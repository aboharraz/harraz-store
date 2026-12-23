import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { PRODUCTS, loc, visibleCategories } from "../../data/catalog.ts";
import { VideoRibbonHero } from "../../components/commerce/VideoRibbonHero.tsx";
import { ProductCard } from "../../components/commerce/ProductCard.tsx";
import { CATEGORY_COLORS, CATEGORY_ICONS } from "../../components/brand/categoryIcons.ts";
import { topOfferPerCategory } from "../../domain/pricing/pricing.ts";
import "./HomePage.css";
// Homepage (Ahmed, 2026-12-23): hero → categories → current offers
// ONLY. No ordinary product sections on the home page — products
// live in categories/shop/search; the only products shown here are
// real-discount offers, and the offers section hides when empty.
export function HomePage() {
  const { t, locale } = useLocale();
  // Current Offers (Ahmed 2026-12-12): highest-discount offer from
  // EACH non-empty category, grouped by category, groups ordered by
  // that offer's discount desc — not a flat top-12 overall.
  const offerGroups = topOfferPerCategory(PRODUCTS, visibleCategories().map((c) => c.slug))
    .map((g) => ({ ...g, category: visibleCategories().find((c) => c.slug === g.categorySlug) }))
    .filter((g) => g.category);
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
  }, []);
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




    </div>
  );
}
