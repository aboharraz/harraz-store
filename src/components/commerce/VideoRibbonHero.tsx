import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowDown } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { CATEGORIES, loc } from "../../data/catalog.ts";
import { useCatalogState } from "../../context/CatalogContext.tsx";

/* Hero categories are store STRUCTURE, not catalog data: the hero must
   animate even while the API catalog is loading, empty, or unreachable
   (root cause of the empty hero on the owner's device, 2026-12-11 —
   cards were read from the API-fed CATEGORIES array, which is [] until
   the backend answers). Live category names win when the catalog has
   arrived; these built-in names are the always-available fallback. */
const HERO_CATEGORIES = [
  { slug: "cases-covers", name: { ar: "جرابات وأغطية", en: "Cases & Covers" } },
  { slug: "screen-protectors", name: { ar: "سكرينات حماية", en: "Screen Protectors" } },
  { slug: "chargers", name: { ar: "شواحن", en: "Chargers" } },
  { slug: "cables", name: { ar: "كابلات", en: "Cables" } },
  { slug: "power-banks", name: { ar: "باور بانك", en: "Power Banks" } },
  { slug: "audio", name: { ar: "سماعات", en: "Audio" } },
  { slug: "smartwatch", name: { ar: "إكسسوارات ساعة ذكية", en: "Smartwatch Accessories" } },
  { slug: "car-accessories", name: { ar: "إكسسوارات سيارة", en: "Car Accessories" } },
];
import { CATEGORY_COLORS, CATEGORY_ICONS } from "../brand/categoryIcons.ts";
import "./VideoRibbonHero.css";

/* ── HARRAZ STORE hero — rebuilt from scratch 2026-12-11 (owner request).
   Diagnosis of the previous hero failing on the owner's device:
   1. The giant title was DESIGNED to run off-screen (translate -50vw →
      +76vw), so on his phone it read as cut/broken.
   2. Cards followed a complex parametric 3D path projected in JS; any
      measurement quirk on his browser could strand them off-stage.
   3. A stale service-worker shell could keep serving the old build.
   This rebuild removes all three failure modes:
   - Title is static, centred, fully visible at 320/390/1440 — never cut.
   - Eight category cards orbit on a simple ellipse (plain DOM + CSS
     transforms, NO WebGL, no canvas): visible in spread positions from
     the first frame even before JS runs, then autoplaying continuously
     in a slow 28s loop, like the TACTIX-XI hero feel. Scrolling is
     never required and never controls it — scroll goes straight to
     categories/products. Touch/cursor gently parallaxes the orbit.
   - Tagline is a tiny caption only, never an overlay pill.
   - Cache-busting: service worker bumped (public/sw.js) so devices
     pick this build up instead of a cached shell. */

export const HERO_VERSION = "orbit-2026-12-11-v1";
const LOOP_MS = 28000; // one full orbit — long, smooth, continuous
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export function VideoRibbonHero() {
  const { t, locale } = useLocale();
  const navigate = useNavigate();
  const [reduced] = useState(
    () => typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const stageRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  useCatalogState(); // re-render when the live catalog arrives (names)
  const cards = HERO_CATEGORIES.map((hc) => {
    const live = CATEGORIES.find((c) => c.slug === hc.slug);
    return { slug: hc.slug, name: live ? live.name : hc.name };
  });

  const shopNow = () => {
    const el = document.getElementById("home-products") || document.getElementById("home-store");
    if (el) el.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
    else navigate("/shop");
  };

  useEffect(() => {
    if (reduced) return;
    const stage = stageRef.current;
    if (!stage) return;
    let raf = 0;
    let running = true;
    let visible = true;
    const start = performance.now();
    // Pointer parallax (touch + cursor), eased toward its target.
    let px = 0, py = 0, tx = 0, ty = 0;
    const onPointer = (e: PointerEvent) => {
      const r = stage.getBoundingClientRect();
      if (!r.width || !r.height) return;
      tx = clamp((e.clientX - r.left) / r.width - 0.5, -0.5, 0.5) * 28;
      ty = clamp((e.clientY - r.top) / r.height - 0.5, -0.5, 0.5) * 18;
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || document.hidden) return;
      const W = stage.clientWidth, H = stage.clientHeight;
      if (!W || !H) return;
      px += (tx - px) * 0.045;
      py += (ty - py) * 0.045;
      const base = ((now - start) % LOOP_MS) / LOOP_MS * Math.PI * 2;
      const rx = Math.min(W * 0.40, 560);
      const ry = Math.min(H * 0.34, 190);
      cards.forEach((_, i) => {
        const el = cardRefs.current[i];
        if (!el) return;
        const a = base + (i / cards.length) * Math.PI * 2;
        const depth = (Math.sin(a) + 1) / 2; // 0 back → 1 front
        const half = el.offsetWidth / 2 || 80;
        const x = clamp(Math.cos(a) * rx + px * depth, -W / 2 + half + 6, W / 2 - half - 6);
        const y = Math.sin(a) * ry + py * depth;
        const scale = 0.74 + depth * 0.34;
        el.style.transform =
          `translate(-50%,-50%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)` +
          ` rotate(${(Math.cos(a) * 5).toFixed(2)}deg) scale(${scale.toFixed(3)})`;
        el.style.opacity = String(0.78 + depth * 0.22);
        el.style.zIndex = String(10 + Math.round(depth * 20));
      });
    };
    raf = requestAnimationFrame(frame);
    stage.addEventListener("pointermove", onPointer);
    const io = typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver((es) => { visible = es[0]?.isIntersecting ?? true; })
      : null;
    io?.observe(stage);
    return () => {
      running = false;
      void running;
      cancelAnimationFrame(raf);
      stage.removeEventListener("pointermove", onPointer);
      io?.disconnect();
    };
    // cards is a stable slice of a module constant
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  return (
    <section className="hero" data-hero-version={HERO_VERSION} aria-label="HARRAZ STORE">
      <div className="hero-inner">
        <p className="hero-caption" dir={locale === "ar" ? "rtl" : "ltr"}>
          {t("shop.ribbonCaption")}
        </p>
        <h1 className="hero-title" dir="ltr">
          HARRAZ <span>STORE</span>
        </h1>
        <p className="hero-desc" dir={locale === "ar" ? "rtl" : "ltr"}>
          {t("shop.ribbonDesc")}
        </p>

        <div className={`hero-stage${reduced ? " is-static" : ""}`} ref={stageRef}>
          <div className="hero-orbit" aria-hidden="true" />
          <div className="hero-core" aria-hidden="true">
            <svg viewBox="0 0 512 512" aria-hidden="true">
              <rect x="150" y="140" width="64" height="232" rx="24" className="hero-core-pillar" />
              <rect x="298" y="140" width="64" height="232" rx="24" className="hero-core-pillar" />
              <polygon points="150,306 362,206 362,264 150,364" className="hero-core-diag" />
            </svg>
          </div>
          {cards.map((cat, i) => {
            const Icon = CATEGORY_ICONS[cat.slug];
            // Spread first-frame positions (visible before/without JS).
            const a = (i / cards.length) * Math.PI * 2;
            const ix = Math.cos(a) * 34, iy = Math.sin(a) * 15;
            return (
              <Link
                key={cat.slug}
                to={`/category/${cat.slug}`}
                className="hero-card"
                ref={(el) => { cardRefs.current[i] = el; }}
                style={{
                  transform: `translate(-50%,-50%) translate(${ix}vw,${iy}vh)`,
                  ["--cat-color" as string]: CATEGORY_COLORS[cat.slug] ?? "#C7CDD6",
                }}
                aria-label={cat.name[loc(locale)]}
              >
                <span className="hero-card-num">0{i + 1}</span>
                <span className="hero-card-icon">
                  {Icon ? <Icon size={34} strokeWidth={1.7} aria-hidden="true" /> : null}
                </span>
                <span className="hero-card-name" dir={locale === "ar" ? "rtl" : "ltr"}>
                  {cat.name[loc(locale)]}
                </span>
                <span className="hero-card-line" aria-hidden="true" />
              </Link>
            );
          })}
        </div>

        <div className="hero-actions">
          <button type="button" className="btn btn-primary btn-lg hero-cta" onClick={shopNow}>
            {t("shop.ribbonSkip")} <ArrowDown size={20} aria-hidden="true" />
          </button>
          <Link to="/wholesale" className="btn btn-secondary btn-lg hero-cta">
            {t("shop.ribbonWholesale")}
          </Link>
        </div>
      </div>
    </section>
  );
}
