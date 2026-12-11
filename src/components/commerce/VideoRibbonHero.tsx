import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { CATEGORIES, loc } from "../../data/catalog.ts";
import { ArrowDown } from "lucide-react";
import { drawLucideIcon } from "../brand/categoryIcons.ts";
import type { Category } from "../../data/catalog.ts";
import "./VideoRibbonHero.css";

/* ── Card media config ──────────────────────────────────────────────────────
   One card per real store category (catalog.ts order): the first six land in
   the grid, the last two appear only in the ribbon — exactly as the Vante
   reference. By default every card is a live Dark Tech CanvasTexture with a professional Lucide category icon (palette v6: slate + cyan). To use a real product video for a category later, put its URL here. Empty string = animated canvas card. */
const RIBBON_VIDEO_URLS: Record<string, string> = {
  "cases-covers": "",
  "screen-protectors": "",
  "chargers": "",
  "cables": "",
  "power-banks": "",
  "audio": "",
  "smartwatch": "",
  "car-accessories": "",
};

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);
const out = (t: number) => 1 - (1 - t) ** 3;
const span = (p: number, a: number, b: number) => clamp((p - a) / (b - a));

interface Palette { card: string; alt: string; feature: string; icon: string; accent: string; text: string; muted: string; deep: string; logoAccent: string; glow: string; glowFeature: string; glowEnd: string; ring: string; ringFeature: string; fill: string; fillFeature: string; border: string; borderFeature: string }
function readPalette(): Palette {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    card: v("--color-ribbon-card"), alt: v("--color-ribbon-card-alt"),
    feature: v("--color-ribbon-card-feature"), icon: v("--color-ribbon-icon"),
    accent: v("--color-ribbon-accent"), text: v("--color-text"),
    muted: v("--color-text-muted"), deep: v("--color-navy-deep"),
    logoAccent: v("--color-logo-feature"),
    glow: v("--color-ribbon-glow"), glowFeature: v("--color-ribbon-glow-feature"),
    glowEnd: v("--color-ribbon-glow-end"), ring: v("--color-ribbon-ring"),
    ringFeature: v("--color-ribbon-ring-feature"), fill: v("--color-ribbon-fill"),
    fillFeature: v("--color-ribbon-fill-feature"), border: v("--color-ribbon-border"),
    borderFeature: v("--color-ribbon-border-feature"),
  };
}

/* ── Animated Dark Tech card art: cyan Lucide icon in a glowing halo,
      logo mark, category name in Alexandria bold, thin cyan accent line.
      One card in four is the brighter feature card with stronger glow. ── */
const CW = 640, CH = 402; // card aspect 2.1 / 1.32 ≈ 1.59
function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function drawLogoMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, pal: Palette, onFeature: boolean) {
  // Exact approved mark geometry (512 grid): slate tile, white pillars,
  // rising cyan diagonal polygon cutting the H.
  const k = size / 512;
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  ctx.fillStyle = onFeature ? pal.alt : pal.deep;
  rr(ctx, 32, 32, 448, 448, 110); ctx.fill();
  ctx.fillStyle = pal.text;
  rr(ctx, 150, 140, 64, 232, 24); ctx.fill();
  rr(ctx, 298, 140, 64, 232, 24); ctx.fill();
  ctx.fillStyle = pal.logoAccent;
  ctx.beginPath();
  ctx.moveTo(150, 306); ctx.lineTo(362, 206); ctx.lineTo(362, 264); ctx.lineTo(150, 364);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}
function drawCard(ctx: CanvasRenderingContext2D, cat: Category, i: number, name: string, pal: Palette, t: number) {
  const feature = i % 4 === 2;               // one in four: lighter feature card
  const grad = ctx.createLinearGradient(0, 0, CW, CH);
  grad.addColorStop(0, feature ? pal.feature : pal.alt);
  grad.addColorStop(1, feature ? pal.alt : pal.card);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, CW, CH);
  const cx = CW * 0.5, cy = 166;
  const glow = ctx.createRadialGradient(cx, cy, 10, cx, cy, 240);
  glow.addColorStop(0, feature ? pal.glowFeature : pal.glow);
  glow.addColorStop(1, pal.glowEnd);
  ctx.fillStyle = glow; ctx.fillRect(0, 0, CW, CH);
  ctx.strokeStyle = feature ? pal.borderFeature : pal.border;
  ctx.lineWidth = 2; rr(ctx, 14, 14, CW - 28, CH - 28, 26); ctx.stroke();
  drawLogoMark(ctx, 36, 34, 38, pal, feature);
  ctx.fillStyle = pal.text; ctx.direction = "ltr"; ctx.textAlign = "left";
  ctx.font = "700 20px 'Inter Tight','Alexandria',sans-serif";
  ctx.fillText("HARRAZ STORE", 88, 60);
  ctx.fillStyle = feature ? pal.text : pal.muted; ctx.textAlign = "right";
  ctx.font = "600 20px 'Alexandria',sans-serif";
  ctx.fillText(`0${i + 1}`, CW - 40, 60);
  const pulse = 96 + Math.sin(t * 1.8 + i * 1.3) * 5;
  ctx.strokeStyle = feature ? pal.ringFeature : pal.ring;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, pulse, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = feature ? pal.fillFeature : pal.fill;
  ctx.beginPath(); ctx.arc(cx, cy, 86, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = feature ? pal.ringFeature : pal.ring;
  ctx.beginPath(); ctx.arc(cx, cy, 86, 0, Math.PI * 2); ctx.stroke();
  drawLucideIcon(ctx, cat.slug, cx, cy, 112, feature ? pal.text : pal.icon);
  let size = 47;
  ctx.font = `700 ${size}px 'Alexandria',sans-serif`;
  while (ctx.measureText(name).width > CW - 110 && size > 26) {
    size -= 2; ctx.font = `700 ${size}px 'Alexandria',sans-serif`;
  }
  ctx.fillStyle = pal.text; ctx.textAlign = "center";
  ctx.direction = /[؀-ۿ]/.test(name) ? "rtl" : "ltr";
  ctx.fillText(name, cx, CH - 58);
  const slide = Math.sin(t * 1.4 + i) * 14;
  ctx.fillStyle = feature ? pal.text : pal.accent;
  rr(ctx, cx - 42 + slide, CH - 40, 84, 5, 3); ctx.fill();
}

export function VideoRibbonHero() {
  const { t, locale } = useLocale();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"ribbon" | "static" | "fallback">(() =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "static" : "ribbon");
  const trackRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const l1Ref = useRef<HTMLDivElement>(null);
  const l2Ref = useRef<HTMLDivElement>(null);
  const capRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const crossRef = useRef<HTMLDivElement>(null);
  const ruleRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const pagerRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLDivElement>(null);
  const botTextRef = useRef<HTMLParagraphElement>(null);
  const botMidRef = useRef<HTMLDivElement>(null);
  // Autoplay-only (owner rule 2026-12-11): hero plays by itself in a loop;
  // scroll never drives/stops it and goes straight to the products.
  // The timeline starts at progress 0.28 (see autoProgress): title on
  // screen, ribbon cards already in frame — the hero is NEVER blank.
  // (Ahmed's video 2026-12-11: starting near p=0.14 put the title off
  // both edges and the cards off-frame/deep for seconds = empty black.)
  const stateRef = useRef({ p: 0, target: 0, scrollTarget: 0, auto: true, autoMs: 0, lastNow: 0, startNow: 0, tx: 0, ty: 0, px: 0, py: 0 });
  // DOM fallback layer (title + category grid) is rendered immediately
  // and stays visible until WebGL proves a non-blank first frame; it
  // returns if the GL context is lost. Hero can never be empty black.
  const [glReady, setGlReady] = useState(false);
  const hitRef = useRef<Category | null>(null);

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
    const track = trackRef.current, stage = stageRef.current, canvas = canvasRef.current;
    if (!track || !stage || !canvas) return;
    setGlReady(false); // fallback visible until this run proves a frame
    let disposed = false;
    let cleanup: (() => void) | null = null;

    (async () => {
      try {
        const THREE = await import("three");
        if (disposed) return;
        const pal = readPalette();
        // powerPreference "default": "high-performance" can make context
        // creation fail outright on some integrated-GPU/driver combos —
        // a blank hero. The ribbon is light; default is plenty.
        // Retry creation a few times: GPU process/driver init races can
        // fail the first attempt even on healthy machines (verified
        // headless: manual context OK after load, THREE creation at
        // mount failed). The DOM fallback covers the wait.
        let rendererOrNull: InstanceType<typeof THREE.WebGLRenderer> | null = null;
        for (let attempt = 0; attempt < 12 && !rendererOrNull; attempt++) {
          try {
            rendererOrNull = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: "default" });
          } catch {
            if (attempt === 11) throw new Error("WebGL unavailable");
            await new Promise((r) => setTimeout(r, 500));
            if (disposed) return;
          }
        }
        if (!rendererOrNull) throw new Error("WebGL unavailable");
        const renderer = rendererOrNull;
        renderer.setClearColor(0, 0);
        renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
        const scene = new THREE.Scene();
        const FOV = 35;
        const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);

        /* ribbon path — verbatim geometry from the reference */
        const SAMPLES = 1200;
        const pathP: InstanceType<typeof THREE.Vector3>[] = [];
        const pathT: InstanceType<typeof THREE.Vector3>[] = [];
        let PATH_L = 1;
        {
          const PH0 = -1.5, PH1 = Math.PI * 2 + 1.35, pts = [];
          for (let i = 0; i <= 160; i++) {
            const tt = i / 160, ph = mix(PH0, PH1, tt), cs = Math.cos(ph), u = 2 * tt - 1;
            const depth = cs > 0 ? 7.6 + 16.4 * cs ** 0.9 : 7.6 + 2.2 * cs;
            const edge = 0.84 + 0.5 * span(0.14 - tt, 0, 0.14) + 0.8 * span(tt, 0.84, 1);
            pts.push(new THREE.Vector3(
              edge * Math.sin(ph) * depth * 0.561,
              0.5 * Math.sign(u) * Math.abs(u) ** 1.4 * depth * 0.63, -depth));
          }
          const path = new THREE.CatmullRomCurve3(pts, false, "centripetal");
          path.arcLengthDivisions = 1500;
          PATH_L = path.getLength();
          for (let i = 0; i <= SAMPLES; i++) {
            const u = i / SAMPLES;
            pathP.push(path.getPointAt(u)); pathT.push(path.getTangentAt(u));
          }
        }
        const at = (s: number, op: InstanceType<typeof THREE.Vector3>, ot: InstanceType<typeof THREE.Vector3>) => {
          const f = clamp(s / PATH_L) * SAMPLES;
          const i = Math.min(SAMPLES - 1, Math.floor(f)), k = f - i;
          op.lerpVectors(pathP[i], pathP[i + 1], k);
          ot.lerpVectors(pathT[i], pathT[i + 1], k).normalize();
        };

        /* cards */
        const CARD_W = 2.1, CARD_H = 1.32, GAP = 0.03, STEP = CARD_W + GAP, NX = 16, NY = 2; // fewer segments: bend stays smooth, vertex rewrite/upload per frame halved (lag fix)
        const vs = "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}";
        const fs = `uniform sampler2D map;uniform vec2 cover;uniform float aspect,ready,radius,gray;varying vec2 vUv;
void main(){
  vec2 q=(abs(vUv-.5)-.5)*vec2(aspect,1.)+radius;
  float d=length(max(q,0.))+min(max(q.x,q.y),0.)-radius;
  float px=fwidth(d),a=1.-smoothstep(-px,px,d);
  if(a<.01)discard;
  vec2 uv=vUv;if(!gl_FrontFacing)uv.x=1.-uv.x;
  vec3 c=mix(vec3(.09),texture2D(map,(uv-.5)*cover+.5).rgb,ready);
  c=mix(c,vec3(dot(c,vec3(.299,.587,.114))),gray);
  float edge=smoothstep(-.012-px,-.012,d);
  gl_FragColor=vec4(mix(c,vec3(.83),edge*.35),a);
}`;
        interface Card {
          i: number; cat: Category; geo: InstanceType<typeof THREE.PlaneGeometry>;
          mat: InstanceType<typeof THREE.ShaderMaterial>; mesh: InstanceType<typeof THREE.Mesh>;
          tex: InstanceType<typeof THREE.Texture>; video: HTMLVideoElement | null;
          draw: ((t: number) => void) | null; rect: ReturnType<typeof grid> | null; lastDraw: number; settled: boolean;
        }
        const cards: Card[] = CATEGORIES.slice(0, 8).map((cat, i) => {
          const url = RIBBON_VIDEO_URLS[cat.slug] || "";
          let tex: InstanceType<typeof THREE.Texture>;
          let video: HTMLVideoElement | null = null;
          let draw: Card["draw"] = null;
          const geo = new THREE.PlaneGeometry(1, 1, NX, NY);
          const mat = new THREE.ShaderMaterial({
            vertexShader: vs, fragmentShader: fs, transparent: true, side: THREE.DoubleSide,
            uniforms: {
              map: { value: null }, cover: { value: new THREE.Vector2(1, 1) },
              aspect: { value: CARD_W / CARD_H }, ready: { value: 0 },
              radius: { value: 0.018 }, gray: { value: 0 },
            },
          });
          if (url) {
            video = document.createElement("video");
            Object.assign(video, { crossOrigin: "anonymous", muted: true, loop: true, playsInline: true, preload: "auto", src: url });
            video.setAttribute("playsinline", "");
            tex = new THREE.VideoTexture(video);
            video.addEventListener("loadeddata", () => {
              if (!video) return;
              const va = video.videoWidth / video.videoHeight, ca = CARD_W / CARD_H;
              mat.uniforms.cover.value.set(va > ca ? ca / va : 1, va > ca ? 1 : va / ca);
              mat.uniforms.ready.value = 1;
            });
          } else {
            const c2 = document.createElement("canvas"); c2.width = CW; c2.height = CH;
            const ctx = c2.getContext("2d")!;
            const name = cat.name[loc(locale)];
            draw = (tt: number) => { drawCard(ctx, cat, i, name, pal, tt); tex.needsUpdate = true; };
            tex = new THREE.CanvasTexture(c2);
            draw(0);
            mat.uniforms.ready.value = 1;
          }
          tex.colorSpace = THREE.NoColorSpace;
          tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = false;
          mat.uniforms.map.value = tex;
          const mesh = new THREE.Mesh(geo, mat);
          mesh.frustumCulled = false; scene.add(mesh);
          return { i, cat, geo, mat, mesh, tex, video, draw, rect: null, lastDraw: 0, settled: false };
        });

        /* layout */
        const GZ = 8;
        let W = 1, H = 1, asp = 1, cols = 3, rows = 2, tanH = 0.3153, headerH = 0;
        const measureHeader = () => {
          const h = document.querySelector(".site-header") as HTMLElement | null;
          headerH = h ? h.offsetHeight : 0;
          track.style.setProperty("--vrh-top", `${headerH}px`);
        };
        function resize() {
          measureHeader();
          W = stage!.clientWidth; H = stage!.clientHeight; asp = W / H;
          // DPR cap for smoothness: full 2× on large screens quadruples
          // fragment cost for no visible gain on soft card art.
          renderer.setPixelRatio(Math.min(devicePixelRatio, 1.15)); // lag fix: card art is soft; 1.5x DPR = 2.25x fragment fill on integrated GPUs for no visible gain
          renderer.setSize(W, H, false);
          camera.aspect = asp;
          camera.fov = asp < 16 / 9 ? Math.atan(0.561 / asp) * 360 / Math.PI : FOV;
          camera.updateProjectionMatrix();
          tanH = Math.tan(camera.fov * Math.PI / 360);
        }
        function grid(i: number) {
          const vh = 2 * GZ * tanH, vw = vh * asp;
          const c3 = asp >= 0.9, cN = c3 ? 3 : 2, rN = c3 ? 2 : 3;
          const gw = vw * (c3 ? 0.62 : 0.86), gap = gw * 0.017;
          const cw = (gw - gap * (cN - 1)) / cN, ch = cw / (CARD_W / CARD_H);
          const gh = ch * rN + gap * 1.6 * (rN - 1);
          const c = i % cN, r = Math.floor(i / cN);
          return {
            x: -gw / 2 + cw / 2 + c * (cw + gap),
            // portrait: lift the grid a touch so the always-visible shop
            // buttons + frosted bottom nav never cover the last row
            // lift slightly so the bottom action bar never covers the
            // last grid row on short desktop viewports (1366×768)
            y: gh / 2 - ch / 2 - r * (ch + gap * 1.6) + vh * (c3 ? 0.06 : 0.045),
            w: cw, h: ch, vw, vh, c, r, cols: cN, rows: rN,
          };
        }

        /* Autoplay only (owner rule 2026-12-11): the hero moves by itself
           in a continuous loop — scroll never drives or stops it, and the
           hero is one screen tall so scrolling goes straight to products. */
        const st = stateRef.current;
        /* Autoplay timeline (owner fix 2026-12-11): the COMPLETE clip,
           playing by itself, smooth, slow 46s loop reaching progress
           1.0 (full grid settled), alive pause (cards bob, never
           frozen), glides back through ribbon, loops seamlessly.
           NEVER-BLANK RULE (Ahmed's video: empty black hero): the
           cycle lives entirely in p ∈ [0.28, 1]. Below ~0.25 the
           title is translated off both edges and the ribbon cards
           are off-frame/deep — seconds of empty stage at load and
           at every wrap. Starting/ending the cycle at p=0.28 keeps
           title + cards in frame at every instant:
             0–18s   p 0.28 → 0.85 title + ribbon travel + grid settle
             18–23s  p 0.85 → 1.0  final settle into the complete grid
             23–27s  p = 1         complete grid, gentle bob (alive)
             27–46s  p 1 → 0.28    glide back (grid → ribbon reverse)
           Segments blend linear+smoothstep so velocity never
           collapses mid-phase; ribbon travel spans the forward
           phase (RIB_A/B). Scroll never affects it. */
        const seg = (t: number, a: number, b: number, from: number, to: number) => {
          const x = clamp((t - a) / (b - a));
          return mix(from, to, x * 0.55 + ease(x) * 0.45);
        };
        const autoProgress = (ms: number) => {
          const t = ms % 46000;
          if (t < 18000) return seg(t, 0, 18000, 0.28, 0.85);
          if (t < 23000) return seg(t, 18000, 23000, 0.85, 1);
          if (t < 27000) return 1;
          return seg(t, 27000, 46000, 1, 0.28);
        };

        const op = new THREE.Vector3(), ot = new THREE.Vector3(), up = new THREE.Vector3();
        const Y = new THREE.Vector3(0, 1, 0), vp = new THREE.Vector3();
        function poseRibbon(c: Card, head: number) {
          const pos = c.geo.attributes.position, centre = head - c.i * STEP;
          for (let iy = 0; iy <= NY; iy++) for (let ix = 0; ix <= NX; ix++) {
            const k = iy * (NX + 1) + ix, lu = ix / NX - 0.5, lv = 0.5 - iy / NY;
            at(centre + lu * CARD_W, op, ot);
            up.copy(Y).addScaledVector(ot, -Y.dot(ot)).normalize();
            vp.copy(op).addScaledVector(up, lv * CARD_H);
            pos.setXYZ(k, vp.x, vp.y, vp.z);
          }
          pos.needsUpdate = true;
        }
        function poseGrid(c: Card, q: number, now = 0) {
          const g = grid(c.i), pos = c.geo.attributes.position;
          // Lag fix: once settled, geometry is static — bob via mesh
          // offset only, no per-frame vertex rewrite + buffer upload.
          if (q >= 1 && c.settled) {
            c.mesh.position.y = Math.sin(now / 1100 + c.i * 1.1) * g.vh * 0.009;
            return;
          }
          c.settled = q >= 1;
          c.mesh.position.y = 0;
          const bob = 0;
          cols = g.cols; rows = g.rows;
          const dx = (g.c - (cols - 1) / 2) * 1.2, dy = g.r < rows / 2 ? 1 : -1;
          const ox = dx * g.vw * 0.62 * (1 - q);
          const oy = dy * g.vh * (g.c === 1 ? 0.95 : 0.34) * (1 - q);
          const tilt = (1 - q) * 0.22 * (g.c - 1 || 0.5) * dy;
          const cs = Math.cos(tilt), sn = Math.sin(tilt);
          for (let iy = 0; iy <= NY; iy++) for (let ix = 0; ix <= NX; ix++) {
            const k = iy * (NX + 1) + ix;
            const x = (ix / NX - 0.5) * g.w, y = (0.5 - iy / NY) * g.h;
            pos.setXYZ(k, g.x + ox + x * cs - y * sn, g.y + oy + bob + x * sn + y * cs,
              -GZ - (1 - q) * 0.6 * Math.sin(ix / NX * Math.PI));
          }
          pos.needsUpdate = true;
          c.rect = g;
        }

        const RIB_A = 0.02, RIB_B = 0.80;
        function render(now: number) {
          const pp = st.p;
          const rise = 1 - out(span(pp, 0, 0.12));
          // Mobile: start fully on-screen (owner screenshot showed HARRAZ /
          // STORE cut off at the edges); desktop keeps the dramatic run.
          // The run is delayed so the title holds, readable, while the
          // ribbon comes alive behind it, then exits.
          const run = mix(W < 760 ? -16 : -28, 76, span(pp, 0.10, 0.72));
          if (l1Ref.current) l1Ref.current.style.transform = `translate3d(${run.toFixed(2)}vw,${(rise * 34).toFixed(2)}vh,0)`;
          if (l2Ref.current) l2Ref.current.style.transform = `translate3d(${(-run).toFixed(2)}vw,${(rise * 34).toFixed(2)}vh,0)`;
          if (capRef.current) {
            capRef.current.style.opacity = String(1 - span(pp, 0.52, 0.57));
          }
          const intro = String(1 - span(pp, 0, 0.05));
          const botIn = String(span(pp, 0.05, 0.12));
          if (botTextRef.current) botTextRef.current.style.opacity = botIn;
          if (botMidRef.current) botMidRef.current.style.opacity = botIn;
          for (const r of [hintRef, pagerRef, crossRef, glowRef])
            if (r.current) r.current.style.opacity = intro;
          if (ruleRef.current) ruleRef.current.style.transform = `scaleX(${ease(span(pp, 0.72, 0.86))})`;
          const pr = span(pp, RIB_A, RIB_B);
          const head = mix(0, PATH_L + cards.length * STEP, pr);
          const gridCards = asp < 0.9 ? 6 : 6; // first six land in the grid (3×2 or 2×3)
          for (const c of cards) {
            const s = head - c.i * STEP, end = PATH_L - CARD_W;
            if (s < end) {
              c.mesh.visible = s > CARD_W; c.rect = null; c.settled = false; c.mesh.position.y = 0;
              if (c.mesh.visible) poseRibbon(c, head);
            } else if (c.i < gridCards) {
              const startP = mix(RIB_A, RIB_B, (end + c.i * STEP) / (PATH_L + cards.length * STEP));
              const q = out(span(pp, startP, startP + 0.13));
              c.mesh.visible = q > 0.001;
              if (c.mesh.visible) poseGrid(c, q, now);
            } else { c.mesh.visible = false; c.rect = null; }
            /* Smoothness (owner: "مقطّعة"): card textures are pre-rendered
               ONCE at creation. The old loop redrew each 640×402 canvas
               every ~160–300ms and re-uploaded ~1MB to the GPU per card,
               staggered so an upload landed almost every frame — that was
               the stutter. Card art is static now; life comes from the
               ribbon travel + grid bob, which cost no uploads. */
            if (c.video) {
              if (c.mesh.visible && c.video.paused) c.video.play().catch(() => {});
              else if (!c.mesh.visible && !c.video.paused) c.video.pause();
            }
          }
          renderer.render(scene, camera);
        }

        /* hover pill + click-to-category once the grid has settled */
        const pick = (e: PointerEvent): Category | null => {
          if (st.p <= 0.86) return null;
          const rect = stage!.getBoundingClientRect();
          const nx = (e.clientX - rect.left) / W - 0.5;
          const ny = 0.5 - (e.clientY - rect.top) / H;
          for (const c of cards) {
            const g = c.rect; if (!g) continue;
            const x = nx * g.vw, y = ny * g.vh;
            if (Math.abs(x - g.x) < g.w / 2 && Math.abs(y - g.y) < g.h / 2) return c.cat;
          }
          return null;
        };
        /* Cursor response: pointer gently parallaxes canvas + glow.
           No drag/scroll takeover — autoplay-only. */
        const onMove = (e: PointerEvent) => {
          const rect = stage!.getBoundingClientRect();
          st.tx = clamp(((e.clientX - rect.left) / Math.max(1, W)) * 2 - 1, -1, 1);
          st.ty = clamp(((e.clientY - rect.top) / Math.max(1, H)) * 2 - 1, -1, 1);
          const hit = pick(e); hitRef.current = hit;
          const el = nameRef.current; if (!el) return;
          el.style.opacity = hit ? "1" : "0";
          canvas!.style.cursor = hit ? "pointer" : "";
          if (hit) {
            el.textContent = hit.name[loc(locale)];
            el.style.transform = `translate(${e.clientX - rect.left + 14}px,${e.clientY - rect.top + 16}px)`;
          }
        };
        const onClick = (e: PointerEvent) => {
          const hit = pick(e);
          if (hit) navigate(`/category/${hit.slug}`);
        };
        stage.addEventListener("pointermove", onMove);
        canvas.addEventListener("click", onClick);

        let raf = 0, renderedOnce = false, glProven = false;
        /* Owner rule: animation plays ALL the time, zero interaction,
           and keeps looping even while he scrolls down the page — when
           he scrolls back up it is mid-loop, never frozen at a phase.
           So: no off-screen pause. Only a hidden tab pauses (browser
           rAF behaviour); on return the loop resumes from where the
           timeline would be via accumulated dt. */
        const loop = (now: number) => {
          raf = requestAnimationFrame(loop);
          const dt = st.lastNow ? Math.min(100, now - st.lastNow) : 16;
          if (!st.startNow) st.startNow = now;
          st.lastNow = now;
          if (document.hidden) return;
          /* Wall-clock timeline (Ahmed: "مش بيتعاد"): accumulating
             capped dt made the loop run slower than real time on any
             device below ~10fps, so a 46s cycle could take minutes
             and look like it never repeats. Elapsed real time modulo
             cycle length always wraps, forever. */
          st.autoMs = now - st.startNow;
          st.target = autoProgress(st.autoMs);
          // Delta-time based smoothing (frame-rate independent — the old
          // fixed per-frame factors juddered whenever frame times varied).
          const kPar = 1 - Math.exp(-dt / 180);
          st.px += (st.tx - st.px) * kPar;
          st.py += (st.ty - st.py) * kPar;
          // Only write transforms while parallax is actually moving —
          // idle style writes force layer repaints every frame.
          if (Math.abs(st.tx - st.px) > 0.001 || Math.abs(st.ty - st.py) > 0.001 || !renderedOnce) {
            canvas!.style.transform = `translate3d(${st.px * -10}px,${st.py * -7}px,0) scale(1.03)`;
            if (glowRef.current) glowRef.current.style.transform = `translate3d(${st.px * 26}px,${st.py * 14}px,0)`;
          }
          const before = st.p;
          // Timeline itself is smooth; follow it directly (no lag filter).
          st.p = st.target;
          // Render while progress moves, and during the complete-grid
          // pause (p>0.86) so the card bob stays alive.
          if (!renderedOnce || st.p !== before || st.p > 0.86) { render(now); renderedOnce = true; }
          // Never-blank gate: the DOM fallback layer only fades out
          // after WebGL proves a non-blank frame (sampled alpha right
          // after render, same task). A shader/driver failure that
          // draws nothing keeps the fallback title+grid on screen.
          if (!glProven) {
            const gl = renderer.getContext();
            const px = new Uint8Array(4);
            let seen = false;
            for (let gy = 1; gy < 8 && !seen; gy++)
              for (let gx = 1; gx < 12 && !seen; gx++) {
                gl.readPixels(Math.floor(gl.drawingBufferWidth * gx / 12),
                  Math.floor(gl.drawingBufferHeight * gy / 8), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
                if (px[3] > 10) seen = true;
              }
            if (seen) { glProven = true; if (!disposed) setGlReady(true); }
          }
        };
        // Context loss (GPU reset/driver): bring the DOM fallback back
        // instead of leaving an empty black stage.
        const onContextLost = () => { glProven = false; cancelAnimationFrame(raf); if (!disposed) setGlReady(false); };
        canvas.addEventListener("webglcontextlost", onContextLost);
        const onResize = () => { resize(); };
        window.addEventListener("resize", onResize);
        resize();
        // autoplay starts alive, mid-intro
        st.p = autoProgress(st.autoMs);
        st.target = st.p;
        raf = requestAnimationFrame(loop);

        cleanup = () => {
          cancelAnimationFrame(raf);
          canvas.removeEventListener("webglcontextlost", onContextLost);
          window.removeEventListener("resize", onResize);
          stage.removeEventListener("pointermove", onMove);
          canvas.removeEventListener("click", onClick);
          for (const c of cards) {
            c.geo.dispose(); c.mat.dispose(); c.tex.dispose();
            if (c.video) { c.video.pause(); c.video.removeAttribute("src"); c.video.load(); }
          }
          renderer.dispose();
          renderer.forceContextLoss();
        };
        if (disposed) cleanup();
      } catch {
        if (!disposed) setMode("fallback");
      }
    })();

    return () => { disposed = true; cleanup?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, locale]);

  if (mode !== "ribbon") {
    // prefers-reduced-motion / no-WebGL: calm static grid, no scroll-jacking.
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
        <div className={`vrh-stage${glReady ? " vrh-gl-ready" : ""}`} ref={stageRef} dir="ltr">
          {/* Never-blank fallback: real DOM title + category grid,
              visible instantly and whenever WebGL is slow, fails, or
              loses its context. Fades out only after a proven frame. */}
          <div className="vrh-fallback" aria-hidden={glReady}>
            <div className="vrh-fallback-title" dir="ltr">HARRAZ <span>STORE</span></div>
            <nav className="vrh-fallback-grid" aria-label={t("shop.categories")}>
              {CATEGORIES.slice(0, 6).map((c) => (
                <Link key={c.slug} to={`/category/${c.slug}`} className="vrh-fallback-card" tabIndex={glReady ? -1 : 0}>
                  <strong>{c.name[loc(locale)]}</strong>
                  <span>{c.blurb[loc(locale)]}</span>
                </Link>
              ))}
            </nav>
          </div>
          <h1 aria-label="HARRAZ STORE">
            <div className="vrh-hl vrh-l1" ref={l1Ref} aria-hidden="true"><span>HARRAZ</span></div>
            <div className="vrh-hl vrh-l2" ref={l2Ref} aria-hidden="true"><span>STORE</span></div>
          </h1>
          <div className="vrh-cap" ref={capRef} dir={locale === "ar" ? "rtl" : "ltr"}>
            {t("shop.ribbonCaption")}
          </div>
          <div className="vrh-glow" ref={glowRef} aria-hidden="true" />
          <div className="vrh-cross" ref={crossRef} aria-hidden="true"><i>+</i></div>
          <div className="vrh-rule" ref={ruleRef} aria-hidden="true" />
          <canvas className="vrh-gl" ref={canvasRef} aria-hidden="true" />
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
