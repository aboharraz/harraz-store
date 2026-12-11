import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { CATEGORIES, loc } from "../../data/catalog.ts";
import { ArrowDown } from "lucide-react";
import { CATEGORY_ICONS } from "../brand/categoryIcons.ts";
import "./VideoRibbonHero.css";

/* ── DOM ribbon hero (owner decision 2026-12-11) ─────────────────────────
   The WebGL/three.js ribbon never became ready on Ahmed's GPU, leaving
   only the static fallback grid — "مبقاش في انيميشن اصلاً". The hero is
   now pure DOM/CSS transforms driven by one rAF loop: it runs on every
   device, no WebGL dependency, title + cards visible from the first
   frame, never blank.

   Standing owner spec:
   - Complete slow loop (~44s): cards glide in a ribbon flow → settle
     into the complete 3×2 grid (2×3 mobile) → alive hold (gentle bob)
     → glide back to the ribbon → seamless repeat forever.
   - Always playing from load, zero interaction; keeps looping even
     after scrolling down and back up (no off-screen pause); scroll
     never drives it and goes straight to the products below.
   - transform/opacity only, delta-time rAF, cached stage size (no
     layout reads per frame), prefers-reduced-motion → static grid. */

const CYCLE_MS = 44000;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const span = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const ease = (t: number) => t * t * (3 - 2 * t); // smoothstep

/* Settle amount q for card i at cycle phase p ∈ [0,1):
     0.00–0.38  ribbon → grid (per-card stagger, travel is visible)
     0.38–0.54  complete grid hold (bob added separately)
     0.54–0.90  grid → ribbon glide back (reverse stagger)
     0.90–1.00  ribbon flow (cards keep drifting, wraps to phase 0)
   q is continuous at the wrap: q(0)=q(1)=0 for every card. */
function settleAt(p: number, i: number): number {
  const stag = i * 0.018;
  if (p < 0.54) return ease(span(p, 0.02 + stag, 0.36 + stag));
  return 1 - ease(span(p, 0.56 + (7 - i) * 0.018, 0.88 + (7 - i) * 0.012));
}

export function VideoRibbonHero() {
  const { t, locale } = useLocale();
  const navigate = useNavigate();
  const [reduced, setReduced] = useState(() =>
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const stageRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const titleRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const capRef = useRef<HTMLDivElement>(null);
  const cats = CATEGORIES.slice(0, 8);

  const shopNow = () => {
    const el = document.getElementById("home-products") || document.getElementById("home-store");
    if (el) el.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
    else navigate("/shop");
  };

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (reduced) return;
    const stage = stageRef.current;
    if (!stage) return;
    // Cached stage size — updated on resize only, never read per frame.
    let W = stage.clientWidth, H = stage.clientHeight;
    const ro = new ResizeObserver(() => { W = stage.clientWidth; H = stage.clientHeight; });
    ro.observe(stage);

    let raf = 0;
    // Start mid-travel (phase 0.10): cards already spread in frame and
    // visibly moving from the first second — never an empty stage.
    const start = performance.now() - CYCLE_MS * 0.10;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden) return; // hidden tab only; scroll never pauses
      const elapsed = now - start;
      const p = (elapsed % CYCLE_MS) / CYCLE_MS;
      const tSec = elapsed / 1000;
      const mobile = W < 760;
      // Grid geometry (first 6 cards land; mobile shows 2×3 of them,
      // cards 7–8 live in the ribbon flow only).
      const gridCols = mobile ? 2 : 3, gridRows = 3 - (mobile ? 0 : 1);
      const gw = Math.min(mobile ? W * 0.92 : W * 0.58, 820);
      const gap = Math.max(10, gw * 0.018);
      const cw = (gw - gap * (gridCols - 1)) / gridCols;
      const ch = cw * (mobile ? 0.54 : 0.62);
      const gh = ch * gridRows + gap * (gridRows - 1);
      const cx = W / 2, cy = H * (mobile ? 0.42 : 0.54);
      const gridTop = cy - gh / 2;
      const flow = Math.sin((elapsed / CYCLE_MS) * Math.PI * 2) * W * 0.035;

      for (let i = 0; i < cats.length; i++) {
        const el = cardRefs.current[i];
        if (!el) continue;
        const q = settleAt(p, i);
        // Ribbon pose: flowing sine band across the stage.
        const rx = cx + (i - 3.5) * cw * 0.94 + flow;
        const ry = cy + Math.sin(i * 0.95 + tSec * 0.45) * H * 0.075;
        const rRot = Math.sin(i * 1.3 + tSec * 0.35) * 7;
        const rScale = 0.94;
        let x: number, y: number, rot: number, scale: number, opacity = 1;
        if (i < 6) {
          const c = i % gridCols, r = Math.floor(i / gridCols);
          const gx = cx - gw / 2 + cw / 2 + c * (cw + gap);
          const gy = gridTop + ch / 2 + r * (ch + gap);
          // Alive bob, strongest during the complete-grid hold.
          const bob = Math.sin(tSec * 1.1 + i * 1.2) * 4 * q;
          x = mix(rx, gx, q); y = mix(ry, gy, q) + bob;
          rot = mix(rRot, 0, q); scale = mix(rScale, 1, q);
        } else {
          // Ribbon-only cards drift out to the sides as the grid settles.
          const side = i === 6 ? -1 : 1;
          x = mix(rx, cx + side * (W * 0.62), q);
          y = mix(ry, cy - H * 0.18, q);
          rot = mix(rRot, side * 14, q); scale = mix(rScale, 0.8, q);
          opacity = 1 - q * 0.92;
        }
        el.style.width = `${cw}px`;
        el.style.height = `${ch}px`;
        el.style.opacity = String(opacity);
        el.style.transform =
          `translate3d(${(x - cw / 2).toFixed(1)}px,${(y - ch / 2).toFixed(1)}px,0) rotate(${rot.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
        el.style.zIndex = String(q > 0.5 ? 3 : 2);
      }
      // Title: gentle counter-drift, always on screen, fades back as
      // the grid completes so cards take the stage, returns on glide.
      const titleEl = titleRef.current;
      if (titleEl) {
        const drift = Math.sin((elapsed / CYCLE_MS) * Math.PI * 2) * (mobile ? 8 : 26);
        const settleAvg = settleAt(p, 2);
        titleEl.style.transform = `translate3d(${drift.toFixed(1)}px,0,0)`;
        titleEl.style.opacity = String(1 - settleAvg * 0.55);
      }
      if (capRef.current) capRef.current.style.opacity = String(1 - settleAt(p, 2));
      const glowEl = glowRef.current;
      if (glowEl) {
        const gx = Math.sin(tSec * 0.22) * W * 0.08;
        glowEl.style.transform = `translate3d(${gx.toFixed(1)}px,0,0)`;
      }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced, locale]);

  if (reduced) {
    return (
      <section className="vrh-static container" aria-labelledby="vrh-static-title">
        <h1 id="vrh-static-title" className="vrh-static-title" dir="ltr">HARRAZ <span>STORE</span></h1>
        <p className="vrh-static-cap">{t("shop.ribbonCaption")}</p>
        <p className="text-muted">{t("shop.ribbonDesc")}</p>
        <div className="vrh-static-actions">
          <button type="button" className="btn btn-primary btn-lg vrh-skip" onClick={shopNow}>{t("shop.ribbonSkip")} <ArrowDown size={19} aria-hidden="true" /></button>
          <Link to="/wholesale" className="btn btn-secondary btn-lg">{t("shop.ribbonWholesale")}</Link>
        </div>
        <nav className="vrh-static-grid" aria-label={t("shop.categories")}>
          {CATEGORIES.map((c) => (
            <Link key={c.slug} to={`/category/${c.slug}`} className="vrh-static-card">
              <strong>{c.name[loc(locale)]}</strong>
              <span className="text-muted">{c.blurb[loc(locale)]}</span>
            </Link>
          ))}
        </nav>
      </section>
    );
  }

  return (
    <section className="vrh" aria-label="HARRAZ STORE">
      <div className="vrh-stage" ref={stageRef} dir="ltr">
        <div className="vrh-glow" ref={glowRef} aria-hidden="true" />
        <h1 className="vrh-title" ref={titleRef} aria-label="HARRAZ STORE">
          <span className="vrh-title-l1">HARRAZ</span>
          <span className="vrh-title-l2">STORE</span>
        </h1>
        <nav className="vrh-cards" aria-label={t("shop.categories")}>
          {cats.map((c, i) => {
            const Icon = CATEGORY_ICONS[c.slug];
            return (
              <Link
                key={c.slug}
                to={`/category/${c.slug}`}
                className={`vrh-card${i % 4 === 2 ? " vrh-card-feature" : ""}`}
                ref={(el) => { cardRefs.current[i] = el; }}
              >
                <span className="vrh-card-top">
                  <span className="vrh-card-brand">HARRAZ STORE</span>
                  <span className="vrh-card-num">0{i + 1}</span>
                </span>
                <span className="vrh-card-icon">{Icon ? <Icon size={44} strokeWidth={1.6} aria-hidden="true" /> : null}</span>
                <strong className="vrh-card-name" dir={locale === "ar" ? "rtl" : "ltr"}>{c.name[loc(locale)]}</strong>
                <span className="vrh-card-line" aria-hidden="true" />
              </Link>
            );
          })}
        </nav>
        <div className="vrh-cap" ref={capRef} dir={locale === "ar" ? "rtl" : "ltr"}>{t("shop.ribbonCaption")}</div>
        <div className="vrh-bot">
          <p dir={locale === "ar" ? "rtl" : "ltr"}>{t("shop.ribbonDesc")}</p>
          <div className="vrh-mid" dir={locale === "ar" ? "rtl" : "ltr"}>{t("shop.ribbonCats")}</div>
          <div className="vrh-actions">
            <button type="button" className="btn btn-primary btn-lg vrh-skip" onClick={shopNow}>
              {t("shop.ribbonSkip")} <ArrowDown size={19} aria-hidden="true" />
            </button>
            <Link to="/wholesale" className="btn btn-secondary btn-lg">{t("shop.ribbonWholesale")}</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
