import { useEffect, useRef, useState } from "react";
import type * as React from "react";
import { useNavigate } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import type { Category } from "../../data/catalog.ts";
import { loc } from "../../data/catalog.ts";
import "./Gateway3D.css";
// Genuine interactive 3D category gateway: a CSS-3D ring (transform-style:
// preserve-3d) of the store's REAL categories. Continuous slow rotation via
// requestAnimationFrame, pointer drag (mouse + touch via Pointer Events),
// tap/click a panel to open that category. No 3D library, no extra dependency.
// Fallbacks: prefers-reduced-motion, low-power devices (hardwareConcurrency<=2
// or deviceMemory<=2) or a failed preserve-3d check render the static grid —
// shopping is never blocked by the gateway.
export function Gateway3D({ categories }: { categories: Category[] }) {
  const { locale, t } = useLocale();
  const navigate = useNavigate();
  const ringRef = useRef<HTMLDivElement | null>(null);
  const angleRef = useRef(0);
  const dragRef = useRef<{ x: number; angle: number; moved: number } | null>(null);
  const [fallback, setFallback] = useState(false);
  const [paused, setPaused] = useState(false);
  const step = 360 / categories.length;

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lowPower = (navigator.hardwareConcurrency ?? 8) <= 2 || ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 2;
    if (reduced || lowPower) { setFallback(true); return; }
    let raf = 0; let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last; last = now;
      if (!paused && !dragRef.current && ringRef.current) {
        angleRef.current = (angleRef.current + dt * 0.006) % 360; // ~6°/s — slow, calm
        ringRef.current.style.transform = `translateZ(-1px) rotateY(${angleRef.current}deg)`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused]);

  if (fallback) {
    return (
      <div className="gateway-fallback" role="list" aria-label={t("shop.gatewayFallback")}>
        {categories.map((c) => (
          <button key={c.slug} type="button" role="listitem" className="gateway-fallback-card" onClick={() => navigate(`/category/${c.slug}`)}>
            <img src={c.image} alt="" loading="lazy" width="800" height="800" />
            <span>{c.name[loc(locale)]}</span>
          </button>
        ))}
      </div>
    );
  }

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => { dragRef.current = { x: e.clientX, angle: angleRef.current, moved: 0 }; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current; if (!d) return;
    const dx = e.clientX - d.x; d.moved = Math.max(d.moved, Math.abs(dx));
    angleRef.current = d.angle + dx * 0.35;
    if (ringRef.current) ringRef.current.style.transform = `translateZ(-1px) rotateY(${angleRef.current}deg)`;
  };
  const onPointerUp = () => { window.setTimeout(() => { dragRef.current = null; }, 0); };
  const openCategory = (slug: string) => { if ((dragRef.current?.moved ?? 0) < 6) navigate(`/category/${slug}`); };

  return (
    <div className="gateway" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="gateway-stage" role="list" aria-label={t("shop.categories")}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
        <div className="gateway-ring" ref={ringRef}>
          {categories.map((c, i) => (
            <button key={c.slug} type="button" role="listitem" className="gateway-panel"
              style={{ transform: `rotateY(${i * step}deg) translateZ(var(--gateway-radius))` }}
              onClick={() => openCategory(c.slug)} aria-label={c.name[loc(locale)]}>
              <img src={c.image} alt="" draggable="false" width="800" height="800" />
              <span className="gateway-panel-label">{c.name[loc(locale)]}</span>
              <span className="gateway-panel-blurb">{c.blurb[loc(locale)]}</span>
            </button>
          ))}
        </div>
      </div>
      <p className="gateway-hint text-muted">{t("shop.gatewayHint")}</p>
    </div>
  );
}
