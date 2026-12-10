# HARRAZ STORE — App

React + Vite + JavaScript + CSS. Built to **Specification v1.1** (`../HARRAZ_STORE_Final_Specification_v1.1.md`).

## Run

- `npm install`
- `npm run dev` — development server
- `npm run build` — production build
- `npm run preview` — preview the production build

## Status: v6 Dark Tech identity — SAMPLE for owner approval (2026-12-10)
- Owner palette: 60% Deep Navy `#121820`, 30% Slate Graphite `#252F3B`,
  10% Electric Cyan `#00C2E0` (buttons/prices, navy labels 8.32:1 AAA);
  text `#F5F7FA`, secondary `#AAB4C0`, borders `#35404D`, discount
  `#F97316` badges only, success `#22C55E` states only. Ambient cyan
  glow/depth/motion so the store feels alive; smoothness criteria
  (staggered texture redraw, idle render skip, DPR cap 2). Sample
  screenshots in `../darktech-sample/`; no packaging until approval.
  No business logic changed.

## Status: FINAL palette L (superseded by v6 sample) Black + Silver (2026-12-10, owner final choice)
- Black `#090909` background, surfaces `#171717`/`#1F1F1F`, text
  `#FAFAFA`, muted `#A3A3A3`, silver `#D4D4D4` accents/links,
  silver-white primary buttons with black labels (14.99:1 AAA).
  The owner approved the identity sample shape, rejected navy/blue and
  cream/ink/burnt-orange, and chose L after 12 dark directions.
  Alexandria (Arabic) + Inter Tight (Latin/logo/hero) typography.
  Tokens in `src/styles/tokens.css`; rules in `DESIGN_SYSTEM.md`;
  logo files in `../logo/`. No business logic changed.

## Status: Palette v5-cream Cream/Ink/Burnt Orange (REJECTED 2026-12-10 — history)
- Cream `#F3EEE3`, Ink `#111111`, Burnt Orange `#D9541E`. Rejected by
  the owner the same evening in favour of black + silver (above).

## Status: Identity v4 DARK navy/blue — homepage SAMPLE (2026-12-10 evening, SUPERSEDED — rejected by owner)
- Owner rejected v3 (icons/layout/no identity/fonts) and chose a fully
  dark site: bg `#071426`, surfaces `#0F2440`/`#122B4D`, white text,
  blue buttons `#1B66D6`; H logo mark + wordmark; Lucide icons everywhere
  (incl. hero cards); Alexandria (ar headings+body) + Inter Tight (Latin
  headline/logo), IBM Plex removed; prominent "Skip to products" pill in
  the hero; redesigned product card/grid (4/3/2). Sample screenshots in
  `../identity-sample/` — packaging waits for owner approval.
- No business logic changed.

## Status: White/grey/black palette + VideoRibbonHero (2026-12-10, SUPERSEDED)

- Palette v3 replaces v2 everywhere via `src/styles/tokens.css` only:
  white `#FFFFFF` 60% / grey 30% (surfaces `#ECECEC`, borders
  `#C9C9C9`/`#BFBFBF`, muted text `#595959`) / black `#0A0A0B` 10%
  (primary buttons black with white label). No other hues.
- Homepage hero is now `src/components/commerce/VideoRibbonHero.tsx`:
  900vh scroll ribbon of the 8 real categories (three@0.170.0 exact,
  dynamic-imported so other pages don't pay for it), HARRAZ/STORE
  counter-running headline, first six cards land in a clickable grid,
  always-visible black Shop-now button, reduced-motion + no-WebGL
  static fallback. Cards are animated monochrome CanvasTextures;
  real per-category videos can be dropped into `RIBBON_VIDEO_URLS`.
- No business logic changed (pricing/MOQ, 50% deposit, WhatsApp/payment
  numbers, checkout, admin untouched). Full evidence:
  `../RIBBON_HERO_REPORT.md`; deploy steps: `DEPLOY_AR.md`.

## Status: Complete storefront frontend (2026-12-07) — see `../FRONTEND_EXECUTION_REPORT.md`

- Palette v2 (2026-12-07, SUPERSEDED 2026-12-10 by white/grey/black 60/30/10 — see above).
- All storefront pages implemented (home + 3D category gateway, shop, categories, category, brand, product, search, wishlist, compare, cart, COD checkout, wholesale) on a synthetic DEMO catalog (`src/data/catalog.ts`, demoMode) — not real inventory.
- TypeScript adopted incrementally: all new code is .ts/.tsx, `npm run typecheck` passes strict with 0 errors; legacy .jsx/.js remains (see report §0).
- Service Worker image/static caching in `public/sw.js` (versioned, stale-while-revalidate for images, never caches checkout/admin/non-GET).
- Checks: `npm run build` ✅ · `npm run typecheck` ✅ 0 errors · `npm run lint` ✅ 0 errors · `npm test` ✅ 6/6.

## Status: Phase 1b — UI Kit (complete, awaiting approval for Phase 1c)

- Full UI kit in `src/components/ui/` (Button, Field/Input/Textarea/Select, Checkbox, Radio, QuantitySelector, Badge, Chip, Tabs, Accordion, Pagination, Breadcrumb, Modal, Drawer, BottomSheet, Skeleton, Spinner, Empty/Error/Success states, ImageGallery + zoom viewer), `src/components/feedback/Toast.jsx`, and layout primitives `SearchBar` + `MobileDrawer`.
- Every component is bilingual/RTL-aware (logical CSS properties, direction-aware keyboard handling) and implements disabled/loading/error states where applicable.
- Live showcase at `/ui-kit` (demo data only). Screenshots: `../phase-1b-screenshots/`.
- Phase 1b checkpoint: production build passes; colour audit clean (all values only in `tokens.css`); rendered-button contrast re-measured — white on `--color-primary-cta` #1B66D6 = 5.36:1 (AA pass), hover #1663C7 = 5.76:1; headless-Chrome keyboard walkthrough passed (logical focus order in ar/RTL and en/LTR; modal focus trap, Escape close, and focus return verified).
- Known issue: the approved border token #E2E6EB is 1.25:1 on white (below the 3:1 WCAG non-text guideline for component boundaries); mitigated by visible labels, hover border darkening, and the 2px focus outline. Token unchanged — it is the approved design-system value.

## Status: Phase 1a — Foundation (complete)

- Folder architecture per Spec Section 2 (pages / layouts / components / features / context / domain / services with mock + api split / data / utils).
- Design tokens and global CSS per Spec Section 4.1 (v1.1 contrast-verified colours). No colour outside the token set exists in `src`.
- i18n: Arabic (RTL) default + complete English (LTR); `LocaleContext` sets `lang`/`dir` on `<html>`; all shell UI strings live in `src/i18n/locales/`.
- Layouts: StoreLayout (header, desktop category nav, footer, floating frosted-glass mobile bottom nav with solid fallback), CheckoutLayout (distraction-free), AdminLayout (labelled demo gate — not security).
- Routing skeleton: every MVP storefront, checkout, and admin route renders a translated shell.
- Feature flags in `src/config/feature-flags.js`: demoMode on; backend, payments, and SMS **off** — nothing non-integrated is claimed as live.

## Phase 1a checkpoint results

- Production build: passes.
- Token audit: every hex/rgba value in `src` is a Spec Section 4.1 token or a Spec Section 4.3 shadow.
- Routes: all MVP routes registered; preview server returns the app with `lang="ar" dir="rtl"` by default.
- Frosted nav fallback: `@supports not (backdrop-filter)` rule present in the built CSS.

Next: Phase 1b — UI kit and design-system components (requires its own checkpoint per Spec Section 13).
