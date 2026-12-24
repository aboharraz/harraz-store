// Classification (Ahmed 2026-12-24): computed server-side from the
// supplier purchase cost vs per-category ranges, but customer
// wording is QUALITY only (correction 2026-12-24 22:24 — جودة
// متوسطة / جودة عالية, no price-segment/purchase-price language).
// Four internal classes; unknown = UNCLASSIFIED (never MID).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CUSTOMER_QUALITY_CLASSES, DEFAULT_PRICE_RANGES, PRICE_SEGMENT_FILTER_CLASSES,
  QUALITY_CLASSES, QUALITY_INFO,
  classifyPreview, matchesQuality, normalizeQuality, qualityExplain, qualityHeading, qualityLabel,
} from "../src/domain/quality/quality.ts";
import { mapApiProduct } from "../src/services/api/catalogApi.ts";
import {
  normalizeBulkPlan, normalizeClassificationAnalytics, normalizePriceRanges, rangesBySlug,
} from "../src/services/api/classificationApi.ts";
import { readFileSync } from "node:fs";

test("four classes, customer wording is quality only", () => {
  assert.deepEqual(QUALITY_CLASSES, ["MID", "HIGH", "BELOW_RANGE", "UNCLASSIFIED"]);
  assert.deepEqual(PRICE_SEGMENT_FILTER_CLASSES, ["MID", "HIGH", "BELOW_RANGE"]);
  // Product page + /quality show exactly the two quality levels.
  assert.deepEqual(CUSTOMER_QUALITY_CLASSES, ["MID", "HIGH"]);
  assert.equal(qualityLabel("MID", "ar"), "جودة متوسطة");
  assert.equal(qualityLabel("HIGH", "ar"), "جودة عالية");
  assert.equal(qualityLabel("BELOW_RANGE", "ar"), "أقل من النطاق");
  assert.equal(qualityLabel("UNCLASSIFIED", "ar"), "غير مصنف");
  assert.equal(qualityLabel("MID", "en"), "Mid Quality");
  assert.equal(qualityLabel("HIGH", "en"), "High Quality");
  assert.equal(qualityLabel("BELOW_RANGE", "en"), "Below Range");
  assert.equal(qualityLabel("UNCLASSIFIED", "en"), "Unclassified");
  assert.equal(qualityHeading("ar"), "تصنيف الجودة");
  assert.equal(qualityHeading("en"), "Quality classification");
  for (const c of QUALITY_CLASSES) {
    assert.ok(QUALITY_INFO[c].explain.ar.length > 10, c);
    assert.ok(QUALITY_INFO[c].explain.en.length > 10, c);
    // No purchase-price / supplier / price-segment language and no
    // "not a quality guarantee" disclaimers in customer text.
    for (const text of [QUALITY_INFO[c].label.ar, QUALITY_INFO[c].explain.ar])
      assert.doesNotMatch(text, /فئة سعرية|سعر شراء|المورد|ليس ضمانًا/, c);
    for (const text of [QUALITY_INFO[c].label.en, QUALITY_INFO[c].explain.en])
      assert.doesNotMatch(text, /Price Segment|purchase price|supplier|not a guarantee/i, c);
  }
});

test("unknown/legacy normalises to UNCLASSIFIED, never MID", () => {
  for (const bad of [undefined, null, "", "ECONOMICAL", "UNVERIFIED", "ORIGINAL", "HIGH_COPY", 42])
    assert.equal(normalizeQuality(bad), "UNCLASSIFIED", String(bad));
  assert.equal(normalizeQuality(" high "), "HIGH");
  assert.equal(normalizeQuality("below_range"), "BELOW_RANGE");
  assert.equal(normalizeQuality("UNCLASSIFIED"), "UNCLASSIFIED");
});

test("filter predicate works with all four classes", () => {
  assert.equal(matchesQuality("HIGH", ""), true);
  assert.equal(matchesQuality("HIGH", "HIGH"), true);
  assert.equal(matchesQuality("MID", "HIGH"), false);
  assert.equal(matchesQuality("BELOW_RANGE", "BELOW_RANGE"), true);
  assert.equal(matchesQuality(undefined, "UNCLASSIFIED"), true);
  assert.equal(matchesQuality("HIGH", "UNCLASSIFIED"), false);
  assert.equal(matchesQuality("HIGH", "FAKE"), false);
});

test("default ranges match the brief exactly", () => {
  const expect = {
    "mobile-cases": [15, 45], "chargers": [35, 100], "car-chargers": [35, 100],
    "charging-cables": [15, 50], "audio-cables": [15, 50], "wired-earphones": [20, 75],
    "earbuds": [80, 250], "airpods-tws": [80, 250], "neckband-earphones": [60, 200],
    "smart-watches": [150, 450], "flash-drives": [50, 150], "memory-cards": [60, 180],
    "power-banks": [180, 450], "feature-phones": [200, 450], "screen-protectors": [0, 30],
    // Completion ranges (2026-12-24 22:20) — the 21 categories
    // that were still UNCLASSIFIED live.
    "speakers": [70, 250], "holders-tripods": [50, 180],
    "headphones": [100, 300], "photography-lighting": [40, 150],
    "watch-straps": [15, 50], "otg-adapters": [10, 35],
    "card-readers": [15, 50], "batteries": [10, 35],
    "phone-cooling": [80, 250], "audio-adapters-cables": [15, 60],
    "straps-phone-accessories": [15, 60], "selfie-sticks": [50, 180],
    "watch-accessories": [20, 80], "selfie-lights": [25, 90],
    "portable-fans": [50, 150], "led-lights": [25, 100],
    "phone-accessories": [15, 60], "adapters-accessories": [15, 60],
    "gaming-accessories": [50, 200], "charging-accessories": [15, 60],
    "neck-fans": [100, 300],
  };
  assert.deepEqual(Object.keys(DEFAULT_PRICE_RANGES).sort(), Object.keys(expect).sort());
  for (const [slug, [min, max]] of Object.entries(expect)) {
    assert.equal(DEFAULT_PRICE_RANGES[slug].midMin, min, slug);
    assert.equal(DEFAULT_PRICE_RANGES[slug].midMax, max, slug);
    assert.equal(DEFAULT_PRICE_RANGES[slug].highInclusive, slug === "screen-protectors", slug);
  }
});

test("classifyPreview boundaries per category", () => {
  // chargers 35-100: below / edges inclusive / above
  assert.equal(classifyPreview("chargers", 34.99), "BELOW_RANGE");
  assert.equal(classifyPreview("chargers", 35), "MID");
  assert.equal(classifyPreview("chargers", 100), "MID");
  assert.equal(classifyPreview("chargers", 100.01), "HIGH");
  assert.equal(classifyPreview("mobile-cases", 14), "BELOW_RANGE");
  assert.equal(classifyPreview("power-banks", 451), "HIGH");
  // screen protectors: <30 MID, >=30 HIGH, never BELOW_RANGE;
  // zero cost is not a purchase cost -> UNCLASSIFIED (backend rule)
  assert.equal(classifyPreview("screen-protectors", 0), "UNCLASSIFIED");
  assert.equal(classifyPreview("screen-protectors", 29.99), "MID");
  assert.equal(classifyPreview("screen-protectors", 30), "HIGH");
  assert.equal(classifyPreview("screen-protectors", 120), "HIGH");
  // string costs from form inputs
  assert.equal(classifyPreview("earbuds", "80"), "MID");
});

test("classifyPreview: missing/invalid cost or unknown category = UNCLASSIFIED", () => {
  for (const bad of [undefined, null, "", "abc", NaN, -5, 0, "0"])
    assert.equal(classifyPreview("chargers", bad), "UNCLASSIFIED", String(bad));
  assert.equal(classifyPreview("no-such-category", 50), "UNCLASSIFIED");
  assert.equal(classifyPreview("", 50), "UNCLASSIFIED");
  assert.equal(classifyPreview(undefined, 50), "UNCLASSIFIED");
});

test("classifyPreview honours owner-loaded ranges over defaults", () => {
  const custom = { chargers: { midMin: 10, midMax: 20, highInclusive: false } };
  assert.equal(classifyPreview("chargers", 15, custom), "MID");
  assert.equal(classifyPreview("chargers", 15), "BELOW_RANGE");
  assert.equal(classifyPreview("chargers", 21, custom), "HIGH");
});

test("API mapping: quality_class / price_segment, absent = UNCLASSIFIED", () => {
  const base = { id:1,name:"Charger",name_ar:"شاحن",slug:"charger",sku:"HZ-0042",category:1,category_slug:"chargers",brand:1,brand_name:"ANKER",description:"",base_price:"629.00",compare_at_price:"720.00",min_wholesale_qty:30,status:"ACTIVE",is_featured:false,variants:[],images:[],specifications:[] };
  assert.equal(mapApiProduct({...base,quality_class:"HIGH"}).qualityClass,"HIGH");
  assert.equal(mapApiProduct({...base,quality_class:"BELOW_RANGE"}).qualityClass,"BELOW_RANGE");
  assert.equal(mapApiProduct({...base,price_segment:"MID"}).qualityClass,"MID");
  assert.equal(mapApiProduct(base).qualityClass,"UNCLASSIFIED");
  assert.equal(mapApiProduct({...base,quality_class:"ECONOMICAL"}).qualityClass,"UNCLASSIFIED");
});

test("price-ranges normalizer: contract shape + flexible aliases", () => {
  const rows = normalizePriceRanges([
    { category_slug: "chargers", category_name: "Chargers", name_ar: "شواحن", mid_min: "35.00", mid_max: 100, high_inclusive: false, updated_at: "2026-12-24T10:00:00Z", configured: true, product_count: 33, counts: { MID: 20, HIGH: 13, BELOW_RANGE: 0, UNCLASSIFIED: 0 } },
    { slug: "screen-protectors", midMin: 0, midMax: 30, highInclusive: true },
    // Unconfigured category: null bounds, kept and flagged.
    { category_slug: "speakers", category_name: "Speakers", configured: false, mid_min: null, mid_max: null, product_count: 70 },
    "junk",
  ]);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { slug: "chargers", nameAr: "شواحن", nameEn: "Chargers", midMin: 35, midMax: 100, highInclusive: false, updatedAt: "2026-12-24T10:00:00Z", configured: true, productCount: 33, counts: { MID: 20, HIGH: 13, BELOW_RANGE: 0, UNCLASSIFIED: 0 } });
  assert.equal(rows[2].configured, false);
  assert.equal(rows[2].productCount, 70);
  assert.equal(rows[1].highInclusive, true);
  assert.equal(normalizePriceRanges({ results: rows.map((r) => ({ category_slug: r.slug, mid_min: r.midMin, mid_max: r.midMax })) }).length, 3);
  assert.deepEqual(normalizePriceRanges(null), []);
  assert.deepEqual(rangesBySlug(rows).chargers, { midMin: 35, midMax: 100, highInclusive: false });
});

test("analytics normalizer: counts, by-category, avg cost, recent changes", () => {
  const a = normalizeClassificationAnalytics({
    total_products: 604,
    counts: { MID: 10, HIGH: 4, BELOW_RANGE: 2, UNCLASSIFIED: 1 },
    missing_cost_count: 3,
    by_category: [
      { category_slug: "chargers", name_ar: "شواحن", counts: { MID: 6, HIGH: 2 }, total: 8, missing_cost_count: 1 },
      { slug: "earbuds", mid_count: 4, high_count: 2, below_range_count: 2, unclassified_count: 1 },
    ],
    avg_cost_per_class: { MID: "55.50", HIGH: 180, BELOW_RANGE: null },
    recent_changes: [
      // Exact backend shape (old_value/new_value).
      { product_name: "شاحن سريع", sku: "HZ-1", category_slug: "chargers", category_name: "Chargers", category_name_ar: "شواحن", old_value: "MID", new_value: "HIGH", cost_price: "120.00", created_at: "2026-12-24T09:00:00Z" },
    ],
  });
  assert.equal(a.totalProducts, 604);
  assert.equal(a.missingCostCount, 3);
  assert.deepEqual(a.counts, { MID: 10, HIGH: 4, BELOW_RANGE: 2, UNCLASSIFIED: 1 });
  assert.equal(a.byCategory[0].nameAr, "شواحن");
  assert.equal(a.byCategory[0].total, 8);
  assert.equal(a.byCategory[0].missingCostCount, 1);
  assert.deepEqual(a.byCategory[1].counts, { MID: 4, HIGH: 2, BELOW_RANGE: 2, UNCLASSIFIED: 1 });
  assert.equal(a.avgCost.MID, 55.5);
  assert.equal(a.avgCost.BELOW_RANGE, null);
  assert.equal(a.avgCost.UNCLASSIFIED, null);
  assert.deepEqual(a.recentChanges[0], {
    productName: "شاحن سريع", productSlug: null, sku: "HZ-1",
    categorySlug: "chargers", categoryNameAr: "شواحن", categoryNameEn: "Chargers",
    from: "MID", to: "HIGH", cost: 120, changedAt: "2026-12-24T09:00:00Z",
  });
  const empty = normalizeClassificationAnalytics(null);
  assert.deepEqual(empty.counts, { MID: 0, HIGH: 0, BELOW_RANGE: 0, UNCLASSIFIED: 0 });
  assert.equal(empty.totalProducts, null);
  assert.equal(empty.missingCostCount, null);
  assert.deepEqual(empty.byCategory, []);
  assert.deepEqual(empty.recentChanges, []);
});

test("bulk plan normalizer: preview + apply shapes, junk = zeros", () => {
  const plan = normalizeBulkPlan({
    scope: { category_slug: "speakers", segment: "UNCLASSIFIED" },
    total_examined: 70, would_change: 68, unchanged: 2,
    missing_cost_count: 2,
    counts_before: { UNCLASSIFIED: 70 },
    counts_after: { MID: 50, HIGH: 18, UNCLASSIFIED: 2 },
    changes: [
      { product_id: 5, sku: "HZ-5", product_name: "Speaker", product_name_ar: "سبيكر", category_slug: "speakers", category_name: "Speakers", category_name_ar: "سبيكر", cost_price: "100.00", old_value: "UNCLASSIFIED", new_value: "MID" },
    ],
  });
  assert.equal(plan.categorySlug, "speakers");
  assert.equal(plan.segment, "UNCLASSIFIED");
  assert.equal(plan.totalExamined, 70);
  assert.equal(plan.wouldChange, 68);
  assert.equal(plan.missingCostCount, 2);
  assert.equal(plan.applied, null);
  assert.deepEqual(plan.changes[0], {
    productId: 5, sku: "HZ-5", productName: "Speaker", productNameAr: "سبيكر",
    categorySlug: "speakers", categoryNameAr: "سبيكر", categoryNameEn: "Speakers",
    cost: 100, from: "UNCLASSIFIED", to: "MID",
  });
  assert.equal(normalizeBulkPlan({ applied: 68 }).applied, 68);
  const junk = normalizeBulkPlan(null);
  assert.equal(junk.totalExamined, 0);
  assert.deepEqual(junk.changes, []);
});

test("classification boundaries for the 21 completion categories", () => {
  // speakers 70-250, neck-fans 100-300, otg 10-35, audio adapters 15-60
  assert.equal(classifyPreview("speakers", 69.99), "BELOW_RANGE");
  assert.equal(classifyPreview("speakers", 70), "MID");
  assert.equal(classifyPreview("speakers", 250), "MID");
  assert.equal(classifyPreview("speakers", 250.01), "HIGH");
  assert.equal(classifyPreview("neck-fans", 300), "MID");
  assert.equal(classifyPreview("neck-fans", 301), "HIGH");
  assert.equal(classifyPreview("otg-adapters", 10), "MID");
  assert.equal(classifyPreview("otg-adapters", 9.99), "BELOW_RANGE");
  // audio-adapters-cables (15-60) is not audio-cables (15-50)
  assert.equal(classifyPreview("audio-adapters-cables", 55), "MID");
  assert.equal(classifyPreview("audio-cables", 55), "HIGH");
});

test("ar/en locale key parity (incl. classification dashboard keys)", () => {
  const read = (name) => JSON.parse(readFileSync(
    new URL(`../src/i18n/locales/${name}.json`, import.meta.url), "utf8"));
  const flatten = (obj, prefix = "") => Object.entries(obj).flatMap(
    ([k, v]) => (v && typeof v === "object"
      ? flatten(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
  const ar = flatten(read("ar")).sort();
  const en = flatten(read("en")).sort();
  assert.deepEqual(ar, en);
  assert.ok(ar.includes("admin.classBulkTitle"));
  assert.ok(ar.includes("admin.classMissingCost"));
});
