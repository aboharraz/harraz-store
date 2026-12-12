import { test } from "node:test";
import assert from "node:assert/strict";
import { priceLine, cartTotals, discountPercent, wholesaleEligible } from "../src/domain/pricing/pricing.ts";
import { searchProducts, normalize } from "../src/domain/search/search.ts";
import { PRODUCTS, CATEGORIES, getProduct, setCatalogData, visibleCategories } from "../src/data/catalog.ts";
import { DEMO_PRODUCTS, DEMO_CATEGORIES } from "../src/data/fixtures/demoCatalog.ts";
// Phase 6B: the runtime catalog starts empty (production = real API);
// tests seed it explicitly from the labelled demo fixture.
setCatalogData(DEMO_PRODUCTS, DEMO_CATEGORIES, "demo");

test("retail line prices at retail unit price", () => {
  const p = getProduct("gan-charger-25w");
  const r = priceLine(p, 2, "retail");
  assert.equal(r.ok, true); assert.equal(r.totalMinor, p.priceMinor * 2);
});
test("wholesale below MOQ is rejected and falls back to retail unit", () => {
  const p = getProduct("gan-charger-25w"); // moq 10
  const r = priceLine(p, 3, "wholesale", true);
  assert.equal(r.ok, false); assert.equal(r.reason, "below_moq"); assert.equal(r.unitMinor, p.priceMinor);
});
test("wholesale at MOQ applies wholesale price; MOQ aggregates across lines", () => {
  const p = getProduct("tempered-glass-9h"); // moq 20
  assert.equal(wholesaleEligible(p, 20), false); // no wholesale account
  assert.equal(wholesaleEligible(p, 20, true), true);
  const totals = cartTotals([
    { slug: p.slug, product: p, qty: 12, mode: "wholesale" },
    { slug: p.slug, product: p, qty: 8, mode: "wholesale" },
  ], true);
  assert.equal(totals.hasProblems, false);
  assert.equal(totals.subtotalMinor, p.wholesalePriceMinor * 20);
});
test("dual pricing: threshold is PER PRODUCT — 29 of A + 29 of B unlocks nothing", () => {
  // Thresholds come from each product's own data (here both are 30, the
  // owner's worked example — never a hardcoded constant in pricing code).
  const a = { ...getProduct("gan-charger-25w"), moq: 30 };
  const b = { ...getProduct("braided-cable-usbc"), moq: 30 };
  const totals = cartTotals([
    { slug: a.slug, product: a, qty: 29, mode: "retail" },
    { slug: b.slug, product: b, qty: 29, mode: "retail" },
  ]);
  // 58 pieces in the cart, but no single product reached ITS threshold:
  // quantities of different products never combine.
  assert.equal(totals.lines[0].appliedMode, "retail");
  assert.equal(totals.lines[1].appliedMode, "retail");
  assert.equal(totals.lines[0].wholesaleUnlocked, false);
  assert.equal(totals.lines[1].wholesaleUnlocked, false);
  assert.equal(totals.subtotalMinor, 29 * a.priceMinor + 29 * b.priceMinor);
});
test("dual pricing: same product reaching ITS OWN threshold unlocks its wholesale price", () => {
  const a = { ...getProduct("gan-charger-25w"), moq: 30 };
  const totals = cartTotals([{ slug: a.slug, product: a, qty: 30, mode: "retail" }], true);
  assert.equal(totals.lines[0].appliedMode, "wholesale");
  assert.equal(totals.lines[0].wholesaleUnlocked, true);
  assert.equal(totals.lines[0].unitMinor, a.wholesalePriceMinor);
  assert.equal(totals.subtotalMinor, a.wholesalePriceMinor * 30);
});
test("dual pricing: split lines of the SAME product aggregate toward its threshold", () => {
  // A product's separate lines (its variants / lines added at different
  // times, in either mode) count together toward that product's MOQ.
  const a = { ...getProduct("gan-charger-25w"), moq: 30 };
  const totals = cartTotals([
    { slug: a.slug, product: a, qty: 15, mode: "retail" },
    { slug: a.slug, product: a, qty: 15, mode: "wholesale" },
  ], true);
  assert.equal(totals.hasProblems, false);
  assert.ok(totals.lines.every((l) => l.appliedMode === "wholesale"));
  assert.equal(totals.subtotalMinor, a.wholesalePriceMinor * 30);
});
test("dual pricing: thresholds are read from each product's data — different products, different thresholds", () => {
  const low = getProduct("powerbank-10000");   // moq 5 in the catalog data
  const high = getProduct("tempered-glass-9h"); // moq 20 in the catalog data
  assert.notEqual(low.moq, high.moq);
  const totals = cartTotals([
    { slug: low.slug, product: low, qty: low.moq, mode: "retail" },
    { slug: high.slug, product: high, qty: low.moq, mode: "retail" },
  ], true);
  assert.equal(totals.lines[0].appliedMode, "wholesale"); // reached its own 5
  assert.equal(totals.lines[1].appliedMode, "retail");    // same qty, below its own 20
});
test("discount percent only when compareAt exceeds price", () => {
  assert.ok(discountPercent(getProduct("tempered-glass-9h")) > 0);
  assert.equal(discountPercent(getProduct("gan-charger-25w")), 0);
});
test("search matches Arabic, English, synonyms and typos", () => {
  assert.ok(searchProducts(PRODUCTS, CATEGORIES, "شاحن").length > 0);
  assert.ok(searchProducts(PRODUCTS, CATEGORIES, "charger").length > 0);
  assert.ok(searchProducts(PRODUCTS, CATEGORIES, "case").length > 0); // synonym -> جراب
  assert.ok(searchProducts(PRODUCTS, CATEGORIES, "chargerr").length > 0); // typo tolerance
  assert.equal(searchProducts(PRODUCTS, CATEGORIES, "zzzzzz").length, 0);
  assert.equal(normalize("إكسسوارات"), "اكسسوارات");
});
test("every category has at least one product; every product is in a real category", () => {
  for (const c of CATEGORIES) assert.ok(PRODUCTS.some((p) => p.category === c.slug), c.slug);
  for (const p of PRODUCTS) assert.ok(CATEGORIES.some((c) => c.slug === p.category), p.slug);
});

test("visibleCategories hides empty categories (frontend-defensive)", () => {
  const cats = [
    { slug: "chargers", name: { ar: "شواحن", en: "Chargers" }, image: "", blurb: { ar: "", en: "" } },
    { slug: "empty-cat", name: { ar: "فاضي", en: "Empty" }, image: "", blurb: { ar: "", en: "" } },
    { slug: "cables", name: { ar: "كابلات", en: "Cables" }, image: "", blurb: { ar: "", en: "" } },
  ];
  const prods = [{ category: "cables" }, { category: "chargers" }, { category: "chargers" }];
  assert.deepEqual(visibleCategories(cats, prods).map((c) => c.slug), ["chargers", "cables"]);
  assert.deepEqual(visibleCategories(cats, []), []); // nothing loaded -> nothing rendered
  assert.deepEqual(visibleCategories([], prods), []);
  // Live catalog: every rendered category has at least one product.
  for (const c of visibleCategories()) {
    assert.ok(PRODUCTS.some((p) => p.category === c.slug), c.slug);
  }
});
