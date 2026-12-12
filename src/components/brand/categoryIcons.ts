import {
  Smartphone, ShieldCheck, PlugZap, Cable, BatteryCharging, Headphones, Watch, Car,
  Plug, AudioLines, Battery, CarFront, MemoryStick, Earbuds, Speaker, Fan, Lightbulb,
  Zap, Snowflake, Camera, Video, Usb, Radio, Sun, Wind, WandSparkles,
  Package, Layers, Aperture, Focus, Music,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

/* Professional Lucide line icons for EVERY store category (all 31 live
   slugs + hero aliases) — no empty circles anywhere (Ahmed 2026-12-12). */
export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  // hero aliases
  "cases-covers": Smartphone, "cables": Cable, "power-banks": BatteryCharging,
  "audio": Headphones, "smartwatch": Watch, "car-accessories": Car,
  // all 31 live categories
  "adapters-accessories": Plug,
  "audio-adapters-cables": AudioLines,
  "audio-cables": Music,
  "batteries": Battery,
  "car-chargers": CarFront,
  "card-readers": MemoryStick,
  "chargers": PlugZap,
  "charging-accessories": Zap,
  "charging-cables": Cable,
  "earbud-cases": Package,
  "earbuds": Earbuds,
  "headphones": Headphones,
  "holders-tripods": Focus,
  "led-lights": Lightbulb,
  "laser-pointer": WandSparkles,
  "neck-fans": Wind,
  "neckband-earphones": Radio,
  "otg-adapters": Usb,
  "phone-accessories": Smartphone,
  "phone-cooling": Snowflake,
  "photography-lighting": Aperture,
  "portable-fans": Fan,
  "screen-protectors": ShieldCheck,
  "selfie-lights": Sun,
  "selfie-sticks": Camera,
  "speakers": Speaker,
  "straps-phone-accessories": Layers,
  "video-kits": Video,
  "watch-accessories": Watch,
  "watch-straps": Watch,
  "wired-earphones": Headphones,
};

/* Muted, eye-comfortable category colours (Ahmed 2026-12-12: coloured
   icons, clean and desaturated — never garish/neon). Harmonious dusty
   tones on Obsidian/Graphite beside silver + dark brown. */
const PALETTE = ["#8FA8C3", "#93B29A", "#C9A86A", "#7FA8A0", "#C08A6E", "#B08FA8", "#A3A8C3", "#A8A88A"];
export const CATEGORY_COLORS: Record<string, string> = Object.fromEntries(
  Object.keys(CATEGORY_ICONS).map((slug, i) => [slug, PALETTE[i % PALETTE.length]]),
);
CATEGORY_COLORS["screen-protectors"] = "#93B29A";
CATEGORY_COLORS["chargers"] = "#C9A86A";
CATEGORY_COLORS["charging-cables"] = "#7FA8A0";
CATEGORY_COLORS["speakers"] = "#B08FA8";

type IconNode = [string, Record<string, string>][];
export const CATEGORY_ICON_NODES: Record<string, IconNode> = {
  "cases-covers": [["rect", { x: "6", y: "2", width: "12", height: "20", rx: "2", ry: "2" }], ["path", { d: "M12 18h.01" }]],
  "screen-protectors": [["path", { d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" }], ["path", { d: "m9 12 2 2 4-4" }]],
  "chargers": [["path", { d: "M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z" }], ["path", { d: "m2 22 3-3" }], ["path", { d: "M7.5 13.5 10 11" }], ["path", { d: "M10.5 16.5 13 14" }], ["path", { d: "m18 3-4 4h6l-4 4" }]],
  "cables": [["path", { d: "M17 19a1 1 0 0 1-1-1v-2a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a1 1 0 0 1-1 1z" }], ["path", { d: "M17 21v-2" }], ["path", { d: "M19 14V6.5a1 1 0 0 0-7 0v11a1 1 0 0 1-7 0V10" }], ["path", { d: "M21 21v-2" }], ["path", { d: "M3 5V3" }], ["path", { d: "M4 10a2 2 0 0 1-2-2V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2a2 2 0 0 1-2 2z" }], ["path", { d: "M7 5V3" }]],
  "power-banks": [["path", { d: "m11 7-3 5h4l-3 5" }], ["path", { d: "M14.856 6H16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.935" }], ["path", { d: "M22 14v-4" }], ["path", { d: "M5.14 18H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2.936" }]],
  "audio": [["path", { d: "M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3" }]],
  "smartwatch": [["path", { d: "M12 10v2.2l1.6 1" }], ["path", { d: "m16.13 7.66-.81-4.05a2 2 0 0 0-2-1.61h-2.68a2 2 0 0 0-2 1.61l-.78 4.05" }], ["path", { d: "m7.88 16.36.8 4a2 2 0 0 0 2 1.61h2.72a2 2 0 0 0 2-1.61l.81-4.05" }], ["circle", { cx: "12", cy: "12", r: "6" }]],
  "car-accessories": [["path", { d: "M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" }], ["circle", { cx: "7", cy: "17", r: "2" }], ["path", { d: "M9 17h6" }], ["circle", { cx: "17", cy: "17", r: "2" }]],
};

/* Stroke one Lucide icon (24×24 viewBox) onto a 2d canvas, centred at
   (cx, cy) with the given pixel size — same geometry/weight language as
   the DOM icons (strokeWidth 2 in icon units, round caps/joins). */
export function drawLucideIcon(
  ctx: CanvasRenderingContext2D, slug: string,
  cx: number, cy: number, size: number, color: string,
) {
  const node = CATEGORY_ICON_NODES[slug];
  if (!node) return;
  const k = size / 24;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(k, k);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.7;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.fillStyle = "none";
  for (const [tag, a] of node) {
    if (tag === "path") {
      ctx.stroke(new Path2D(a.d));
    } else if (tag === "rect") {
      ctx.beginPath();
      ctx.roundRect(+a.x, +a.y, +a.width, +a.height, +(a.rx || 0));
      ctx.stroke();
    } else if (tag === "circle") {
      ctx.beginPath();
      ctx.arc(+a.cx, +a.cy, +a.r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (tag === "line") {
      ctx.beginPath(); ctx.moveTo(+a.x1, +a.y1); ctx.lineTo(+a.x2, +a.y2); ctx.stroke();
    }
  }
  ctx.restore();
}
