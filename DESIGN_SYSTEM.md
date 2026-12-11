# HARRAZ STORE — Design System (summary)

Full tokens live in `src/styles/tokens.css`; this file records the rules
that must not drift.

## OFFICIAL BRAND COLOR SYSTEM — Dark Premium Tech (owner master prompt, 2026-12-11)
This is the official and approved HARRAZ STORE identity. It supersedes
the cream and navy/cyan palettes (history below). Do not reinterpret or
replace it without explicit owner approval.
- Strict 60/30/10, dark mode ONLY (no light theme):
  60% Obsidian Black `#0F1114` backgrounds/large surfaces;
  30% Graphite `#2A2F36` cards/nav/sidebar/dropdowns/panels/inputs;
  10% Electric Teal `#00D1B2` CTA/active/selected/highlights ONLY —
  never a dominant background (announcement bar is graphite with a
  teal rule, not a teal fill).
  Soft White `#F5F7FA` headings/body/labels/icons.
- Centralized tokens: `--color-obsidian-60`, `--color-graphite-30`,
  `--color-teal-10`, `--color-soft-white` in tokens.css; legacy names
  are aliases onto these. Derived tints/shades only (raised graphite
  `#343B44`, deep tile `#171A1F`, borders `#3A414B`, muted `#A8B0BA`).
  No unrelated colours: discount/success/warning/error states use
  teal/soft-white/graphite with text+icon cues.
- Contrast (computed 2026-12-11): soft white on obsidian 17.62:1 AAA,
  on graphite 12.56:1 AAA; muted 8.63:1 / 6.15:1; teal on obsidian
  9.69:1, on graphite 6.91:1; CTA labels are OBSIDIAN on teal
  (9.69:1 AAA; soft white on teal fails at 1.82:1).
- Premium, clean, professional; subtle borders/shadows; avoid
  excessive gradients/neon/decoration (glow alphas reduced).
- Applied consistently: homepage, header/nav, listings, product,
  categories, cart, checkout, account, wholesale, admin.
- Hero autoplay animation + tiny caption + title fix preserved.
- Logo: H mark, graphite tile, soft-white pillars, teal diagonal;
  HARRAZ soft white / STORE teal. theme-color obsidian.

## Identity v6 — Dark Tech (SUPERSEDED 2026-12-11 by Official Brand Color System — history only)
The owner said v5 black/silver felt "not alive / not right" and supplied
this palette himself. Sample only; packaging waits for his approval.
v5 below is history.
- Palette (tokens.css only): 60% Deep Navy `#121820` background, 30%
  Slate Graphite `#252F3B` cards/sections, 10% Electric Cyan `#00C2E0`
  buttons/confirmations/prices. Text `#F5F7FA` (16.62:1 AAA), secondary
  `#AAB4C0` (8.49:1 AAA), borders `#35404D`. Discounts `#F97316`
  (discount badges ONLY, navy label 6.36:1), success `#22C55E`
  (success/availability ONLY, 5.95:1 on slate). Primary buttons are
  cyan with DEEP NAVY labels (8.32:1 AAA; white on cyan is 2.14:1).
- Alive, not flat: faint cyan ambient glows, slate surface gradients,
  lit hairline borders, cyan icon halos, deep soft shadows — no loud
  neon, no random gradients. Scroll reveal (transform/opacity only),
  product-card hover lift + cyan glow, primary-button sheen sweep,
  all disabled under prefers-reduced-motion.
- Smoothness is an acceptance criterion: hero geometry at display
  refresh with smoothed p, card CanvasTextures redrawn ~100ms staggered
  (not every frame), WebGL render skipped when scroll settles, DPR cap
  2, off-screen pause, lazy three.js, lighter mobile blur/shadows.
- Logo: approved H mark recoloured — slate tile, white pillars, cyan
  diagonal; HARRAZ white / STORE cyan. Files in `../logo/`.
- Typography unchanged: Alexandria + Inter Tight big-store system.

## Identity v5-final (superseded by v6 sample — history) — L Black + Silver (owner FINAL choice, 2026-12-10)
The owner approved the v4 sample shape, then rejected BOTH the navy/blue
palette and the cream/ink/burnt-orange palette below, reviewed 12 dark
directions and chose L black + silver. This supersedes every palette
below (kept as history only); never transfer to other projects.
- Palette (tokens.css only): black `#090909` background, surfaces
  `#171717`/`#1F1F1F`, deep tile `#111111`, borders `#2E2E2E`, text
  `#FAFAFA` (19.08:1 AAA), muted `#A3A3A3` (7.89:1 AAA), silver
  `#D4D4D4` accents/links (13.43:1 AAA). Primary buttons silver-white
  `#E5E5E5` with black label (14.99:1 AAA); secondary dark with silver
  border. No blue, navy, cream or orange anywhere in the UI.
- Logo: approved geometric H mark recoloured — black tile, white
  pillars, silver diagonal; HARRAZ white / STORE silver. Files in
  `../logo/` (SVG + PNG 512/1024 + preview; rejected H+Z in `rejected/`).
- Typography (big-store system): Alexandria Arabic (headings 700/800,
  body 400/500, labels 500/600) + Inter Tight Latin/logo/hero (600,
  slight negative tracking on large Latin display only, never Arabic).
  Scale mobile→desktop: hero 32→44, h1 28→32, h2 22→26, h3 18,
  body 16, small 14, caption 12px; body line-height 1.6 (ar 1.65),
  headings 1.2–1.35. Prices/quantities tabular-nums, price 800 and
  prominent, small labels 500. Self-hosted @fontsource.
- Everything else from the approved sample stays: ribbon hero mechanics,
  Lucide icons, silver Skip-to-products pill, floating bottom nav with
  raised silver centre cart, After product card/search/filter chips,
  mobile product page with two purchase buttons, compact header.

## Identity v5-cream — Cream / Ink / Burnt Orange (REJECTED by owner 2026-12-10 — history only)
- Palette: Cream `#F3EEE3` background, Ink Black `#111111` typography
  (16.32:1 AAA) and ink footer, Burnt Orange `#D9541E` as the SINGLE
  accent: CTA fills, highlights, logo diagonal only — never flooded.
  Derived tints/shades only: raised cream `#FBF8F1`, deep cream
  `#E9E0CE`, muted `#5A554B` (6.40:1 AA+), hairline `#D8CDB8`, darker
  burnt `#B8430F` for small orange text (4.72:1 AA; exact orange on
  cream is 3.47:1, large/bold only). CTA labels are INK on orange
  (4.71:1 AA) — cream/white on orange fails (3.47/4.01:1). Tokens only.
- Logo: geometric H mark (ink pillars + rising burnt-orange diagonal
  in a rounded cream tile) + HARRAZ/STORE wordmark.
- Hero: cream ribbon cards, one in four burnt-orange with ink art,
  prominent burnt-orange "Skip to products" pill (ink label).
- Product card: cream-deep media area, ink price, wholesale+MOQ strip,
  burnt-orange add button (ink label); grid 4/3/2, equal heights.
- Announcement bar and footer are ink with cream text; orange appears
  there only as the footer top rule / hover accent.

## Identity v4 — DARK navy + blue (SUPERSEDED 2026-12-10 by v5 — history only)
The owner REJECTED v3 the same evening (ugly icons/layout, no logo/identity,
fonts must change completely) and chose: fully dark site + blue buttons +
new fonts + a clear Skip-to-products button. v4 supersedes v3 (kept below
as history).
- Palette: bg `#071426`, surfaces `#0F2440`/`#122B4D`, text `#F2F7FF`
  (17.17:1 AAA), muted `#A8BCD4` (9.51:1 AAA), blue buttons `#1B66D6`
  (white label 5.36:1 AA), bright blue accents/links `#5B9BFF` (6.66:1).
  Tokens only, as always.
- Logo: geometric H mark (white pillars + rising blue diagonal in a rounded
  navy tile) + HARRAZ/STORE wordmark — `src/components/brand/Logo.tsx`,
  favicon, header, footer, hero cards.
- Icons: Lucide only (`lucide-react`); category icons Smartphone /
  ShieldCheck / PlugZap / Cable / BatteryCharging / Headphones / Watch /
  Car, drawn from real Lucide path data on hero CanvasTextures too.
  Hand-drawn primitive icons are banned.
- Fonts: **Alexandria** 400–800 for Arabic headings AND body, **Inter
  Tight** 500–700 for the Latin hero headline/logo. IBM Plex removed.
- Hero (v4): dark navy cards (one in four blue), prominent blue
  "Skip to products ↓" pill visible from the first frame, landing on
  `#home-products`; wholesale stays secondary.
- Product card (v4): navy media area with Lucide category icon while imagery is
  demo, 2-line name, prominent retail price, wholesale+MOQ strip, blue add
  button; grid 4/3/2 columns, equal heights.
- Status: homepage SAMPLE for owner approval — no new packages until he
  approves.

## Palette v3 (SUPERSEDED/REJECTED 2026-12-10 evening — history only)
White / grey / black at 60/30/10. All values live ONLY in
`src/styles/tokens.css`; components (including the WebGL ribbon hero,
which reads the tokens at runtime) must not hard-code colours.
- White `#FFFFFF` — primary background (60%)
- Grey (30%) — surfaces `#ECECEC`, borders `#C9C9C9` / `#BFBFBF`,
  muted text `#595959` (≈7.0:1 on white, AA+)
- Black `#0A0A0B` — primary buttons (white label, ≈19.8:1 AAA), main
  typography, key interactive elements (10%)
- Secondary buttons: white/grey with grey borders.
- Forbidden: any other hue (blue, gold, purple, warm ivory/greige/taupe
  from palette v2, random gradients, red/green UI accents). Status is
  symbol + text, never hue alone. Demo SVG imagery is recoloured to the
  same three tones.
- History: palette v2 (Warm Ivory/Greige/Taupe/Charcoal, 2026-12-07)
  was replaced wholesale on 2026-12-10 together with the VideoRibbonHero
  homepage hero (see `../RIBBON_HERO_REPORT.md`). Legacy token names
  (`--color-ivory` etc.) remain as aliases mapped onto v3 values.

## Homepage hero — VideoRibbonHero (2026-12-10)
Scroll-driven ribbon (900vh track, sticky stage below the site header)
tailored from the Vante reference: HARRAZ / STORE headline lines run in
opposite directions, a ribbon of the 8 real categories spirals in 3D
(three@0.170.0, lazy-loaded), the first six cards land in a 3×2 grid
(2×3 under aspect 0.9) and are clickable to their category. Cards are
live monochrome CanvasTextures; `RIBBON_VIDEO_URLS` at the top of
`src/components/commerce/VideoRibbonHero.tsx` accepts a real video URL
per category later (shader forces grayscale). Black "Shop now" +
grey "Wholesale" buttons are always visible; `prefers-reduced-motion`
and WebGL failure get a static category grid. Gateway3D remains in the
project but is no longer on the homepage.

## Typography (fixed 2026-12-07 — fonts are ACTUALLY loaded)
- Families: **IBM Plex Sans Arabic** (`--font-ar`, primary) and
  **IBM Plex Sans** (`--font-en`, Latin/digits) — one design language
  across both scripts.
- Loading: SELF-HOSTED via `@fontsource/ibm-plex-sans-arabic` and
  `@fontsource/ibm-plex-sans` (weights 400/500/600/700 only), imported
  in `src/main.jsx` before the stylesheets. Bundled into `dist/assets`
  as woff2/woff with `font-display: swap` and unicode-range subsets —
  NO runtime Google Fonts (or any external) font requests. System fonts
  (`"Segoe UI", system-ui`) remain only as last-resort fallback.
- Weights: body 400, medium 500, `strong`/h3 600, h1/h2 700 (tokens
  `--font-weight-*` in `tokens.css`).
- Numbers: `font-variant-numeric: tabular-nums` applies to every
  price/total/amount/deposit/balance/subtotal class (base.css) and the
  `.num` utility — EGP figures align in columns everywhere.
- History: tokens previously named "Cairo"/"Inter" which were never
  loaded anywhere, so the whole store silently rendered in system
  fallback. That failure mode is why this section exists: never name a
  font in tokens without a bundled @font-face behind it. Verified via
  `document.fonts` in headless Chrome (see TYPOGRAPHY_FIX_REPORT.md).

## Motion system (2026-12-07)
Tokens (`tokens.css`): `--motion-micro: 180ms` (press/hover/chips),
`--motion-standard: 300ms` (modals, drawers, route fade),
`--motion-fly: 700ms` (fly-to-cart), `--ease-standard:
cubic-bezier(0.2, 0, 0, 1)`, `--ease-out: cubic-bezier(0, 0, 0.2, 1)`.
`--transition` composes micro + standard easing and is the default for
interactive elements.

Rules:
- Animate `transform` and `opacity` ONLY. No layout-property animation,
  no box-shadow animation. `will-change` only on the fly-to-cart clone,
  removed with the clone.
- Fly-to-cart (`src/utils/flyToCart.ts`, WAAPI, no library): triggered by
  card quick-add and both product-page Add buttons; cart state updates
  FIRST (flight is feedback, never a blocker); badge pulses on arrival.
  Targets: `[data-cart-target]` (header cart desktop, frosted-nav cart
  mobile, purchase-bar cart chip on product pages).
- Route transitions: `.route-enter` fade + 8px rise, 300ms, keyed by
  pathname; page containers use `overflow-x: clip` so transitions can
  never create horizontal scrollbars.
- Press feedback: `scale(0.97)` on `:active` for buttons/chips/nav items.
  Wishlist heart: `heart-pop` keyframe. Gallery: opacity crossfade via
  the shared transition. Skeletons: transform-based shimmer.
- `prefers-reduced-motion: reduce`: the global kill-switch in
  `base.css` neutralizes transitions/animations, and `flyToCart`
  checks the media query explicitly — no clone, badge pulse only,
  state changes are instant. Verified in headless Chrome with CDP
  media emulation (see PRODUCTION_MISSION_REPORT.md).

## Layout signatures (from Ahmed's reference "After" screens, adapted)
- Product card: soft greige image area in a rounded card, heart
  top-inline-end, charcoal discount badge top-inline-start (real
  discounts only), circular "+" quick-add overlapping the image's
  bottom corner, sentence-case name, bold price + strikethrough
  compare-at. No rating line, no sold count, no add bar.
- Listing filter bar: single horizontally scrollable pill-chip row —
  sliders toggle, Sort, Category, Brand, Price, Availability. NO Size
  chip (accessories have no sizes); Color only if real variant data
  ever supports it.
- Search header: white pill (back arrow, soft filled input, clear ×).
  No SEARCH button, no camera icon (no visual-search function exists).
- Product page: gallery in a rounded card with floating circular frosted
  back + wishlist buttons; sticky mobile purchase bar (cart chip,
  price, charcoal Add) replaces the frosted bottom nav on `/product/*`
  so the two never overlap. No size selector.
- Bottom nav: our 5 destinations (Home/Categories/Search/Wishlist/Cart),
  frosted glass.
