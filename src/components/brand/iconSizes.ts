// Shared icon size scale (Ahmed, 2026-12-12: noticeably smaller,
// proportional, consistent site-wide — no oversized circles).
// Mirror of the --icon-* tokens in src/styles/tokens.css: CSS uses the
// tokens, Lucide `size` props use these numbers. Keep both in sync.
export const ICON = {
  xs: 14,
  sm: 16,
  md: 18,
  lg: 20,
  xl: 24,
  /** Category card glyphs (home + categories). */
  category: 26,
  /** Hero orbit card glyphs. */
  hero: 26,
  /** Bottom-nav glyphs; centre cart slightly larger. */
  nav: 19,
  navCentre: 21,
  /** Header action glyphs. */
  header: 18,
} as const;
