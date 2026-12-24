// Phase 1c — pricing battery completion.
// Covers the §3 cases not already in domain.test.mjs: above-MOQ,
// stock clamping / zero stock / negative quantity (via buildOrder),
// large quantities, rounding, fractional discounts, integer-money
// invariants, and the discount precedence AS IMPLEMENTED (compareAt
// markdown is the only promotion-like mechanism that exists; there is
// no promotions engine on either side — see PHASE1C report).
import { test } from "node:test";
import assert from "node:assert/strict";
import { priceLine, cartTotals, discountPercent, topOfferPerCategory, profitPreview } from "../src/domain/pricing/pricing.ts";
import { buildOrder } from "../src/domain/orders/orders.ts";
import { PRODUCTS, getProduct, setCatalogData } from "../src/data/catalog.ts";
import { DEMO_PRODUCTS, DEMO_CATEGORIES } from "../src/data/fixtures/demoCatalog.ts";
// Phase 6B: the runtime catalog starts empty (production = real API);
// tests seed it explicitly from the labelled demo fixture.
setCatalogData(DEMO_PRODUCTS, DEMO_CATEGORIES, "demo");

const customer = { name: "Test User", phone: "01012345678", governorate: "Cairo", address: "1 Test St", notes: "" };
const order = (lines) => buildOrder({ lines, customer, method: "cod" });

test("catalog expansion: 60–80 demo SKUs, unique slugs and DEMO- SKUs", () => {
  assert.ok(PRODUCTS.length >= 60 && PRODUCTS.length <= 80, `count=${PRODUCTS.length}`);
  assert.equal(new Set(PRODUCTS.map((p) => p.slug)).size, PRODUCTS.length);
  assert.equal(new Set(PRODUCTS.map((p) => p.sku)).size, PRODUCTS.length);
  for (const p of PRODUCTS) {
    assert.ok(p.sku.startsWith("DEMO-"), p.slug);
    assert.ok(Number.isInteger(p.priceMinor) && p.priceMinor > 0, p.slug);
    assert.ok(Number.isInteger(p.wholesalePriceMinor) && p.wholesalePriceMinor < p.priceMinor, p.slug);
    assert.ok(Number.isInteger(p.moq) && p.moq >= 1, p.slug);
  }
});

test("wholesale account ABOVE MOQ prices wholesale; guest/retail at MOQ stays retail (2026-12-12)", () => {
  const p = getProduct("tempered-glass-9h"); // moq 20
  const guest = priceLine(p, 25, "wholesale");
  assert.equal(guest.ok, false); assert.equal(guest.unitMinor, p.priceMinor);
  const r = priceLine(p, 25, "wholesale", true);
  assert.equal(r.ok, true); assert.equal(r.unitMinor, p.wholesalePriceMinor);
  assert.equal(r.totalMinor, p.wholesalePriceMinor * 25);
  const t = cartTotals([{ slug: p.slug, product: p, qty: 21, mode: "retail" }], true);
  assert.equal(t.lines[0].appliedMode, "wholesale");
  const retail = cartTotals([{ slug: p.slug, product: p, qty: 21, mode: "retail" }]);
  assert.equal(retail.lines[0].appliedMode, "retail");
});

test("stock clamping & exhaustion: over-stock and zero-stock are rejected at order build", () => {
  const low = getProduct("leather-wallet-case"); // stockCap 3
  const over = order([{ slug: low.slug, qty: 4, mode: "retail" }]);
  assert.equal(over.ok, false); assert.ok(over.errors.includes(`qty_exceeds_stock:${low.slug}`));
  const out = getProduct("dual-charger-40w"); // out of stock, cap 0
  const zero = order([{ slug: out.slug, qty: 1, mode: "retail" }]);
  assert.equal(zero.ok, false); assert.ok(zero.errors.includes(`out_of_stock:${out.slug}`));
});

test("negative and fractional quantities are rejected", () => {
  const p = getProduct("gan-charger-25w");
  for (const qty of [0, -1, -100, 1.5]) {
    const r = order([{ slug: p.slug, qty, mode: "retail" }]);
    assert.equal(r.ok, false, `qty=${qty}`);
    assert.ok(r.errors.includes(`qty_invalid:${p.slug}`), `qty=${qty}`);
  }
});

test("large quantities: exact integer arithmetic, no float drift", () => {
  const p = getProduct("braided-cable-usbc");
  const r = priceLine(p, 1_000_000, "retail");
  assert.equal(r.totalMinor, p.priceMinor * 1_000_000);
  assert.ok(Number.isSafeInteger(r.totalMinor));
});

test("integer-money invariant across a mixed cart", () => {
  const lines = PRODUCTS.slice(0, 12).map((p, i) => ({ slug: p.slug, product: p, qty: (i % 7) + 1, mode: i % 3 === 0 ? "wholesale" : "retail" }));
  const t = cartTotals(lines);
  for (const l of t.lines) {
    assert.ok(Number.isInteger(l.unitMinor) && Number.isInteger(l.totalMinor), l.slug);
    assert.equal(l.totalMinor, l.unitMinor * l.qty, l.slug);
  }
  assert.ok(Number.isInteger(t.subtotalMinor));
  assert.equal(t.subtotalMinor, t.lines.reduce((s, l) => s + l.totalMinor, 0));
  assert.equal(t.savingsMinor, Math.max(0, t.compareTotalMinor - t.subtotalMinor));
});

test("fractional discount percent rounds to nearest integer", () => {
  const p = getProduct("tempered-glass-9h"); // 9900 vs 12900 → 23.2558…%
  assert.equal(discountPercent(p), 23);
  const half = { ...p, priceMinor: 10000, compareAtMinor: 30000 }; // 66.66…%
  assert.equal(discountPercent(half), 67);
});

test("discount precedence as implemented: compareAt counts ONLY when it exceeds the live price", () => {
  const p = getProduct("gan-charger-25w");
  const fake = { ...p, compareAtMinor: p.priceMinor - 100 }; // compareAt below price → no discount
  assert.equal(discountPercent(fake), 0);
  const t = cartTotals([{ slug: fake.slug, product: fake, qty: 2, mode: "retail" }]);
  assert.equal(t.compareTotalMinor, fake.priceMinor * 2); // baseline falls back to live price
  assert.equal(t.savingsMinor, 0);
});

test("wholesale savings are measured against the compareAt baseline (documented precedence)", () => {
  const p = getProduct("powerbank-10000"); // compareAt 99900, price 89900, wholesale 68000, moq 5
  const t = cartTotals([{ slug: p.slug, product: p, qty: 5, mode: "wholesale" }], true);
  assert.equal(t.lines[0].appliedMode, "wholesale");
  assert.equal(t.subtotalMinor, 68000 * 5);
  assert.equal(t.compareTotalMinor, 99900 * 5);
  assert.equal(t.savingsMinor, (99900 - 68000) * 5);
});

test("a wholesale-intent line below its product MOQ is flagged, priced retail", () => {
  const p = getProduct("gan-charger-25w");
  const t = cartTotals([{ slug: p.slug, product: p, qty: 2, mode: "wholesale" }], true);
  assert.equal(t.hasProblems, true);
  assert.equal(t.lines[0].ok, false);
  assert.equal(t.lines[0].appliedMode, "retail");
  assert.equal(t.lines[0].unitMinor, p.priceMinor);
});

test("topOfferPerCategory: highest discount per category, grouped + ordered", () => {
  const mk = (slug, category, priceMinor, compareAtMinor) => ({
    slug, category, brand: "B", priceMinor, compareAtMinor,
    wholesalePriceMinor: null, moq: 30, stockStatus: "in_stock", stockCap: null,
    featured: false, isNew: false, images: [], name: { ar: slug, en: slug },
    description: { ar: "", en: "" }, specs: [],
  });
  const products = [
    mk("chg-10", "chargers", 9000, 10000),    // 10%
    mk("chg-40", "chargers", 6000, 10000),    // 40% <- chargers top
    mk("chg-35", "chargers", 6500, 10000),    // 35% (crowded out in flat top-N)
    mk("cab-20", "cables", 8000, 10000),      // 20% <- cables top
    mk("cab-none", "cables", 5000, null),     // no discount
    mk("aud-50", "audio", 5000, 10000),       // 50% <- audio top
    mk("case-none", "cases-covers", 5000, 5000), // category with no offer
  ];
  const groups = topOfferPerCategory(products);
  assert.deepEqual(groups.map((g) => [g.categorySlug, g.product.slug, g.discountPercent]), [
    ["audio", "aud-50", 50],
    ["chargers", "chg-40", 40],
    ["cables", "cab-20", 20],
  ]);
  // Restricted to the given (non-empty/visible) categories only.
  assert.deepEqual(
    topOfferPerCategory(products, ["cables", "cases-covers"]).map((g) => g.categorySlug),
    ["cables"],
  );
  assert.deepEqual(topOfferPerCategory([]), []);
  // Live demo catalog: at most one offer per category, all real discounts.
  const live = topOfferPerCategory(PRODUCTS);
  assert.equal(new Set(live.map((g) => g.categorySlug)).size, live.length);
  for (const g of live) {
    assert.ok(g.discountPercent > 0);
    const bestInCat = Math.max(...PRODUCTS.filter((p) => p.category === g.categorySlug).map(discountPercent));
    assert.equal(g.discountPercent, bestInCat, g.categorySlug);
  }
});

test("profitPreview: profit = sale - cost, margin = profit/sale*100, zero/empty safe", () => {
  assert.deepEqual(profitPreview(200, 120), { profit: 80, marginPct: 40 });
  assert.deepEqual(profitPreview("150", "150"), { profit: 0, marginPct: 0 });
  assert.equal(profitPreview(100, 130).profit, -30); // selling under cost stays honest
  assert.deepEqual(profitPreview(0, 50), { profit: -50, marginPct: null }); // no /0
  for (const [sale, cost] of [["", 50], [100, ""], [null, 50], [100, undefined], ["abc", 50], [-1, 50], [100, -5]])
    assert.deepEqual(profitPreview(sale, cost), { profit: null, marginPct: null }, `${sale}/${cost}`);
});
