// Fly-to-cart (Motion & Smoothness system, 2026-12-07).
// When a product is added, a thumbnail of its image arcs smoothly to the
// cart destination — the floating bottom-nav cart icon on mobile, the
// header cart icon on desktop (both carry [data-cart-target]) — and the
// cart badge pulses on arrival.
//
// Rules (hard constraints):
//  • Native Web Animations API + CSS transforms ONLY — no animation
//    library, no layout properties animated, will-change is applied to
//    the flying clone only and dies with it.
//  • The cart state update happens FIRST and independently in the
//    caller — this is pure visual feedback, never a blocker or delay.
//  • prefers-reduced-motion → no flight at all (instant state change).
//  • The clone is position:fixed + pointer-events:none inside a
//    viewport-clipped layer, so it can never cause page overflow.
export function cartTargets(): HTMLElement[] {
  // Visibility by geometry + computed style (offsetParent is null for
  // position:fixed elements in some engines, so it cannot be trusted).
  return [...document.querySelectorAll<HTMLElement>("[data-cart-target]")]
    .filter((el) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0;
    });
}

export function flyToCart(sourceImage: HTMLImageElement | null, fallbackFrom?: HTMLElement | null): void {
  if (!sourceImage && !fallbackFrom) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { pulseCartBadge(); return; }
  const target = cartTargets()[0];
  const fromEl = sourceImage ?? fallbackFrom!;
  const from = fromEl.getBoundingClientRect();
  if (!target || from.width === 0) { pulseCartBadge(); return; }
  const to = target.getBoundingClientRect();
  const size = Math.min(96, Math.max(44, from.width * 0.35));
  const clone = document.createElement("img");
  if (sourceImage) clone.src = sourceImage.currentSrc || sourceImage.src;
  clone.alt = "";
  clone.setAttribute("aria-hidden", "true");
  clone.className = "fly-to-cart-clone";
  Object.assign(clone.style, {
    position: "fixed", left: `${from.left + from.width / 2 - size / 2}px`, top: `${from.top + from.height / 2 - size / 2}px`,
    width: `${size}px`, height: `${size}px`, objectFit: "cover", borderRadius: "16px",
    zIndex: "9999", pointerEvents: "none", willChange: "transform, opacity", margin: "0",
  });
  document.body.appendChild(clone);
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const lift = Math.min(-90, dy * 0.25 - 40); // arc peak above the straight line
  const anim = clone.animate([
    { transform: "translate(0px, 0px) scale(1)", opacity: 1 },
    { transform: `translate(${dx * 0.5}px, ${dy * 0.5 + lift}px) scale(0.55)`, opacity: 0.95, offset: 0.55 },
    { transform: `translate(${dx}px, ${dy}px) scale(0.12)`, opacity: 0.55 },
  ], { duration: 700, easing: "cubic-bezier(0.2, 0, 0, 1)" });
  anim.onfinish = () => { clone.remove(); pulseCartBadge(); };
  anim.oncancel = () => clone.remove();
  // Safety: never leave a clone behind if finish events are missed.
  window.setTimeout(() => { if (clone.isConnected) { clone.remove(); pulseCartBadge(); } }, 1000);
}

export function pulseCartBadge(): void {
  for (const el of document.querySelectorAll<HTMLElement>("[data-cart-badge]")) {
    el.animate(
      [{ transform: "scale(1)" }, { transform: "scale(1.35)" }, { transform: "scale(1)" }],
      { duration: 300, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    );
  }
}
