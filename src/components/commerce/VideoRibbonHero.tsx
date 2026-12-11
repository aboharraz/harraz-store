import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { CATEGORIES, loc } from "../../data/catalog.ts";
import { ArrowDown } from "lucide-react";
import { CATEGORY_ICONS } from "../brand/categoryIcons.ts";
import type { Category } from "../../data/catalog.ts";
import "./VideoRibbonHero.css";

/* ── HARRAZ STORE ribbon hero — original first-version look & mechanics,
   rendered with DOM cards + CSS 3D transforms instead of WebGL.
   Why: the three.js canvas did not render on the owner's GPU/browser
   (title moved, cards invisible — proven repeatedly 2026-12-11), while
   DOM/CSS renders on every device. The path math, card art, title run,
   grid landing and palette are the original ones; only the renderer
   changed. One card per real store category: first six land in the
   3×2 grid, last two appear only in the ribbon.
   Driver: autoplay time loop (never scroll): forward through the full
   sequence → hold at the complete grid → glide back → repeat forever.
   Starts mid-sequence so title + cards are visible from the first
   second; the hero is never empty. Scroll goes straight to products. */

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);
const out = (t: number) => 1 - (1 - t) ** 3;
const span = (p: number, a: number, b: number) => clamp((p - a) / (b - a));

/* ── Ribbon path — verbatim geometry from the original reference build.
   Dense samples of the original parametric curve, arc-length indexed
   (the original fed these points through a Catmull-Rom spline; sampling
   the curve itself is visually identical). ── */
interface V3 { x: number; y: number; z: number }
const PATH: V3[] = [];
const CUM: number[] = [0];
let PATH_L = 1;
{
  const PH0 = -1.5, PH1 = Math.PI * 2 + 1.35, N = 2400;
  for (let i = 0; i <= N; i++) {
    const tt = i / N, ph = mix(PH0, PH1, tt), cs = Math.cos(ph), u = 2 * tt - 1;
    const depth = cs > 0 ? 7.6 + 16.4 * cs ** 0.9 : 7.6 + 2.2 * cs;
    const edge = 0.84 + 0.5 * span(0.14 - tt, 0, 0.14) + 0.8 * span(tt, 0.84, 1);
    PATH.push({
      x: edge * Math.sin(ph) * depth * 0.561,
      y: 0.5 * Math.sign(u) * Math.abs(u) ** 1.4 * depth * 0.63,
      z: -depth,
    });
    if (i > 0) {
      const a = PATH[i - 1], b = PATH[i];
      CUM.push(CUM[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
    }
  }
  PATH_L = CUM[N];
}
function at(s: number): { p: V3; t: V3 } {
  const target = clamp(s / PATH_L) * PATH_L;
  let lo = 0, hi = CUM.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (CUM[mid] < target) lo = mid + 1; else hi = mid; }
  const i = Math.max(1, lo);
  const seg = CUM[i] - CUM[i - 1] || 1;
  const k = clamp((target - CUM[i - 1]) / seg);
  const a = PATH[i - 1], b = PATH[i];
  const p = { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), z: mix(a.z, b.z, k) };
  const tl = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1;
  return { p, t: { x: (b.x - a.x) / tl, y: (b.y - a.y) / tl, z: (b.z - a.z) / tl } };
}

const CARD_W = 2.1, CARD_H = 1.32, STEP = CARD_W + 0.03;
const BASE_W = 320, BASE_H = Math.round(BASE_W * CARD_H / CARD_W); // DOM card px size, scaled by transform
const RIB_A = 0.14, RIB_B = 0.63;
const P_START = 0.28, P_END = 0.86; // visible-cards window of the original progress range

interface Pose { x: number; y: number; w: number; yaw: number; pitch: number; roll: number; opacity: number; z: number }

export function VideoRibbonHero() {
  const { t, locale } = useLocale();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"ribbon" | "static">(() =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "static" : "ribbon");
  const trackRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const l1Ref = useRef<HTMLDivElement>(null);
  const l2Ref = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const crossRef = useRef<HTMLDivElement>(null);
  const ruleRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const pagerRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLDivElement>(null);
  const botTextRef = useRef<HTMLParagraphElement>(null);
  const botMidRef = useRef<HTMLDivElement>(null);
  const hoverRef = useRef<Category | null>(null);

  const shopNow = () => {
    const el = document.getElementById("home-products") || document.getElementById("home-store");
    if (el) el.scrollIntoView({ behavior: mode === "static" ? "auto" : "smooth" });
    else navigate("/shop");
  };

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setMode(mq.matches ? "static" : "ribbon");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (mode !== "ribbon") return;
    const track = trackRef.current, stage = stageRef.current;
    if (!track || !stage) return;
    const cards = CATEGORIES.slice(0, 8);

    // Start from the window size so poses are sane before first measure.
    let W = Math.max(1, window.innerWidth || 1);
    let H = Math.max(1, window.innerHeight || 1);
    let asp = W / H, tanH = 0.3153;
    const validDim = (v: number) => Number.isFinite(v) && v > 0;
    const measure = () => {
      const header = document.querySelector(".site-header") as HTMLElement | null;
      track.style.setProperty("--vrh-top", `${header ? header.offsetHeight : 0}px`);
      // Validate dimensions (2026-12-11 repair): a zero/NaN/inflated
      // stage measurement must never poison card poses while the
      // vw/vh title keeps moving. Prefer the stage size; fall back to
      // the window; otherwise keep the last good measurement.
      const sw = stage.clientWidth, sh = stage.clientHeight;
      const w = validDim(sw) ? sw : validDim(window.innerWidth) ? window.innerWidth : W;
      const h = validDim(sh) ? sh : validDim(window.innerHeight) ? window.innerHeight : H;
      if (validDim(w) && validDim(h)) { W = w; H = h; asp = W / H; }
      // original camera: FOV 35, widened on portrait so the ribbon fits
      tanH = asp < 16 / 9 ? 0.561 / asp : Math.tan(35 * Math.PI / 360);
      if (!Number.isFinite(tanH) || tanH <= 0) tanH = 0.3153;
    };

    const project = (p: V3): { x: number; y: number; scale: number; depth: number } => {
      const depth = Math.max(1.2, -p.z);
      const scale = (H / 2) / (tanH * depth); // px per world unit at this depth
      return { x: W / 2 + p.x * scale, y: H / 2 - p.y * scale, scale, depth };
    };

    const ribbonPose = (s: number): Pose => {
      const { p, t } = at(s);
      const pr = project(p);
      const yaw = clamp(-Math.atan2(t.z, Math.abs(t.x) + 0.25) * 180 / Math.PI, -58, 58) * (t.x < 0 ? -1 : 1);
      const roll = clamp(Math.atan2(-t.y, Math.abs(t.x) + 0.3) * 180 / Math.PI, -30, 30) * (t.x < 0 ? -1 : 1);
      const pitch = clamp(t.y * 22, -18, 18);
      return {
        x: pr.x, y: pr.y, w: CARD_W * pr.scale, yaw, pitch, roll,
        opacity: span(s, CARD_W * 0.4, CARD_W * 1.6),
        z: Math.round(100 - pr.depth),
      };
    };

    const GZ = 8;
    const gridPose = (i: number, q: number): Pose => {
      const vh = 2 * GZ * tanH, vw = vh * asp;
      const c3 = asp >= 0.9, cN = c3 ? 3 : 2, rN = c3 ? 2 : 3;
      const gw = vw * (c3 ? 0.74 : 0.88), gap = gw * 0.017;
      const cw = (gw - gap * (cN - 1)) / cN;
      const ch = cw / (CARD_W / CARD_H);
      const gh = ch * rN + gap * 1.6 * (rN - 1);
      const c = i % cN, r = Math.floor(i / cN);
      const gx = -gw / 2 + cw / 2 + c * (cw + gap);
      const gy = gh / 2 - ch / 2 - r * (ch + gap * 1.6) + (c3 ? 0 : vh * 0.045);
      const scale = (H / 2) / (tanH * GZ);
      const dx = (c - (cN - 1) / 2) * 1.2, dy = r < rN / 2 ? 1 : -1;
      const ox = dx * vw * 0.30 * (1 - q);
      const oy = dy * vh * (c === 1 ? 0.42 : 0.20) * (1 - q);
      const tilt = (1 - q) * 0.22 * (c - 1 || 0.5) * dy * 180 / Math.PI;
      return {
        x: W / 2 + (gx + ox) * scale, y: H / 2 - (gy + oy) * scale,
        w: cw * scale, yaw: (1 - q) * (c - 1) * -14, pitch: (1 - q) * dy * 8,
        roll: tilt, opacity: 1, z: 60 + i,
      };
    };

    const blend = (a: Pose, b: Pose, q: number): Pose => ({
      x: mix(a.x, b.x, q), y: mix(a.y, b.y, q), w: mix(a.w, b.w, q),
      yaw: mix(a.yaw, b.yaw, q), pitch: mix(a.pitch, b.pitch, q),
      roll: mix(a.roll, b.roll, q), opacity: mix(a.opacity, b.opacity, q),
      z: q > 0.5 ? b.z : a.z,
    });

    const render = (pp: number) => {
      const rise = 1 - out(span(pp, 0, 0.12));
      const run = mix(-50, 76, span(pp, 0, 0.58));
      if (l1Ref.current) l1Ref.current.style.transform = `translate3d(${run}vw,${rise * 34}vh,0)`;
      if (l2Ref.current) l2Ref.current.style.transform = `translate3d(${-run}vw,${rise * 34}vh,0)`;
      const intro = String(1 - span(pp, P_START, P_START + 0.07));
      const botIn = String(span(pp, P_START, P_START + 0.07));
      if (botTextRef.current) botTextRef.current.style.opacity = botIn;
      if (botMidRef.current) botMidRef.current.style.opacity = botIn;
      for (const r of [hintRef, pagerRef, crossRef, glowRef])
        if (r.current) r.current.style.opacity = intro;
      if (ruleRef.current) ruleRef.current.style.transform = `scaleX(${ease(span(pp, 0.72, 0.86))})`;

      const pr = span(pp, RIB_A, RIB_B);
      const head = mix(0, PATH_L + cards.length * STEP, pr);
      const end = PATH_L - CARD_W;
      cards.forEach((cat, i) => {
        const el = cardRefs.current[i];
        if (!el) return;
        const s = head - i * STEP;
        let pose: Pose;
        if (s < end) {
          pose = ribbonPose(Math.max(s, 0));
        } else if (i < 6) {
          const startP = mix(RIB_A, RIB_B, (end + i * STEP) / (PATH_L + cards.length * STEP));
          const q = out(span(pp, startP, startP + 0.13));
          pose = blend(ribbonPose(end), gridPose(i, q), q);
        } else {
          const startP = mix(RIB_A, RIB_B, (end + i * STEP) / (PATH_L + cards.length * STEP));
          pose = ribbonPose(end);
          pose.opacity = 1 - span(pp, startP, startP + 0.06);
          pose.w *= 1 - 0.25 * span(pp, startP, startP + 0.06);
        }
        // Clamp poses to the stage (2026-12-11 repair): a bad
        // measurement can never push a card off-screen. Non-finite
        // poses leave the card at its CSS-centred default (visible).
        if (![pose.x, pose.y, pose.w, pose.yaw, pose.roll, pose.opacity].every(Number.isFinite) || pose.w <= 0) {
          el.style.transform = "";
          el.style.opacity = "";
          el.style.zIndex = String(60 + i);
          el.style.pointerEvents = "none";
          return;
        }
        pose.x = clamp(pose.x, 0, W);
        pose.y = clamp(pose.y, 0, H);
        const sc = clamp(pose.w / BASE_W, 0.05, 3);
        // Bulletproof 2D only (2026-12-11): no rotateX/rotateY/perspective/
        // backface tricks — yaw becomes a horizontal squeeze. Cards are
        // CSS-centred by default, so offsets are relative to stage centre
        // and cards are visible even before/without JS animation.
        const squeeze = Math.max(0.45, Math.cos(pose.yaw * Math.PI / 180));
        el.style.transform =
          `translate(-50%,-50%) translate(${(pose.x - W / 2).toFixed(1)}px,${(pose.y - H / 2).toFixed(1)}px)` +
          ` rotate(${pose.roll.toFixed(2)}deg) scale(${(sc * squeeze).toFixed(4)},${sc.toFixed(4)})`;
        // Never fade an in-frame card to invisible: floor at 0.92; only
        // the two ribbon-only cards fade out as the grid lands.
        el.style.opacity = String(i < 6 ? Math.max(0.92, clamp(pose.opacity)) : clamp(pose.opacity));
        el.style.zIndex = String(pose.z);
        el.style.pointerEvents = pp > 0.78 && i < 6 ? "auto" : "none";
        el.setAttribute("aria-hidden", pose.opacity < 0.05 ? "true" : "false");
        el.tabIndex = pp > 0.78 && i < 6 ? 0 : -1;
        void cat;
      });
    };

    /* time driver — slow complete loop, always playing, never scroll */
    const CYCLE = 44000, FWD = 20000, HOLD = 6000; // 20s forward, 6s hold, 18s glide back
    let t0 = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const t = (now - t0) % CYCLE;
      const pp = t < FWD ? mix(P_START, P_END, t / FWD)
        : t < FWD + HOLD ? P_END
        : mix(P_END, P_START, ease((t - FWD - HOLD) / (CYCLE - FWD - HOLD)));
      render(pp);
    };

    const onMove = (e: PointerEvent) => {
      const el = nameRef.current; if (!el) return;
      const rect = stage.getBoundingClientRect();
      const hit = hoverRef.current;
      el.style.opacity = hit ? "1" : "0";
      if (hit) {
        el.textContent = hit.name[loc(locale)];
        el.style.transform = `translate(${e.clientX - rect.left + 14}px,${e.clientY - rect.top + 16}px)`;
      }
    };
    stage.addEventListener("pointermove", onMove);
    const onResize = () => measure();
    window.addEventListener("resize", onResize);
    // Re-measure after layout/fonts settle: the first measurement can
    // run before the stage has its final size on slow devices.
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => measure()) : null;
    ro?.observe(stage);
    const settleTimers = [120, 400, 1000].map((ms) => window.setTimeout(measure, ms));
    document.fonts?.ready.then(() => measure()).catch(() => undefined);
    measure();
    requestAnimationFrame(() => requestAnimationFrame(measure));
    t0 = performance.now();
    render(P_START);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      settleTimers.forEach((id) => window.clearTimeout(id));
      ro?.disconnect();
      window.removeEventListener("resize", onResize);
      stage.removeEventListener("pointermove", onMove);
    };
  }, [mode, locale]);

  if (mode !== "ribbon") {
    // prefers-reduced-motion: calm static grid, no animation.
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
      <div className="vrh-track" ref={trackRef}>
        <div className="vrh-stage" ref={stageRef} dir="ltr">
          <h1 aria-label="HARRAZ STORE">
            <div className="vrh-hl vrh-l1" ref={l1Ref} aria-hidden="true"><span>HARRAZ</span></div>
            <div className="vrh-hl vrh-l2" ref={l2Ref} aria-hidden="true"><span>STORE</span></div>
          </h1>
          <div className="vrh-glow" ref={glowRef} aria-hidden="true" />
          <div className="vrh-cross" ref={crossRef} aria-hidden="true"><i>+</i></div>
          <div className="vrh-rule" ref={ruleRef} aria-hidden="true" />
          <div className="vrh-cards">
            {CATEGORIES.slice(0, 8).map((cat, i) => {
              const Icon = CATEGORY_ICONS[cat.slug];
              const feature = i % 4 === 2;
              return (
                <Link
                  key={cat.slug}
                  to={`/category/${cat.slug}`}
                  className={`vrh-card${feature ? " is-feature" : ""}`}
                  ref={(el) => { cardRefs.current[i] = el; }}
                  onMouseEnter={() => { hoverRef.current = cat; }}
                  onMouseLeave={() => { if (hoverRef.current === cat) hoverRef.current = null; }}
                  aria-label={cat.name[loc(locale)]}
                >
                  <span className="vrh-card-top">
                    <span className="vrh-card-brand">
                      <svg className="vrh-card-logo" viewBox="0 0 512 512" aria-hidden="true">
                        <rect x="32" y="32" width="448" height="448" rx="110" className="vrh-logo-tile" />
                        <rect x="150" y="140" width="64" height="232" rx="24" className="vrh-logo-pillar" />
                        <rect x="298" y="140" width="64" height="232" rx="24" className="vrh-logo-pillar" />
                        <polygon points="150,306 362,206 362,264 150,364" className="vrh-logo-diag" />
                      </svg>
                      HARRAZ STORE
                    </span>
                    <span className="vrh-card-num">0{i + 1}</span>
                  </span>
                  <span className="vrh-card-icon">
                    {Icon ? <Icon size={56} strokeWidth={1.7} aria-hidden="true" /> : null}
                  </span>
                  <span className="vrh-card-name" dir={locale === "ar" ? "rtl" : "ltr"}>
                    {cat.name[loc(locale)]}
                  </span>
                  <span className="vrh-card-line" aria-hidden="true" />
                </Link>
              );
            })}
          </div>
          <div className="vrh-hint" ref={hintRef}>
            <button type="button" onClick={shopNow}>{t("shop.ribbonHint")}</button>
          </div>
          <div className="vrh-pager" ref={pagerRef} aria-hidden="true"><span>←</span><span>→</span></div>
          <div className="vrh-bot">
            <p ref={botTextRef} dir={locale === "ar" ? "rtl" : "ltr"}>{t("shop.ribbonDesc")}</p>
            <div className="vrh-mid" ref={botMidRef} dir={locale === "ar" ? "rtl" : "ltr"}>{t("shop.ribbonCats")}</div>
            <div className="vrh-actions">
              <button type="button" className="btn btn-primary btn-lg vrh-skip" onClick={shopNow}>
                {t("shop.ribbonSkip")} <ArrowDown size={19} aria-hidden="true" />
              </button>
              <Link to="/wholesale" className="btn btn-secondary btn-lg">{t("shop.ribbonWholesale")}</Link>
            </div>
          </div>
          <div className="vrh-name" ref={nameRef} aria-hidden="true" />
          <nav className="vrh-sr-links" aria-label={t("shop.categories")}>
            {CATEGORIES.map((c) => (
              <Link key={c.slug} to={`/category/${c.slug}`}>{c.name[loc(locale)]}</Link>
            ))}
          </nav>
        </div>
      </div>
    </section>
  );
}
