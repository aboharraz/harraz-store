// Price-segment classification (Ahmed 2026-12-24): computed from the
// supplier purchase cost vs per-category ranges. Four classes, honest
// labels (a purchase-price segment, never a quality guarantee),
// unknown = UNCLASSIFIED (never MID).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PRICE_RANGES, PRICE_SEGMENT_FILTER_CLASSES, QUALITY_CLASSES, QUALITY_INFO,
  classifyPreview, matchesQuality, normalizeQuality, qualityExplain, qualityHeading, qualityLabel,
} from "../src/domain/quality/quality.ts";
import { mapApiProduct } from "../src/services/api/catalogApi.ts";
import {
  normalizeClassificationAnalytics, normalizePriceRanges, rangesBySlug,
} from "../src/services/api/classificationApi.ts";

test("four classes with honest ar/en segment labels", () => {
  assert.deepEqual(QUALITY_CLASSES, ["MID", "HIGH", "BELOW_RANGE", "UNCLASSIFIED"]);
  assert.deepEqual(PRICE_SEGMENT_FILTER_CLASSES, ["MID", "HIGH", "BELOW_RANGE"]);
  assert.equal(qualityLabel("MID", "ar"), "فئة سعرية متوسطة");
  assert.equal(qualityLabel("HIGH", "ar"), "فئة سعرية عالية");
  assert.equal(qualityLabel("BELOW_RANGE", "ar"), "أقل من النطاق");
  assert.equal(qualityLabel("UNCLASSIFIED", "ar"), "غير مصنف");
  assert.equal(qualityLabel("MID", "en"), "Mid Price Segment");
  assert.equal(qualityLabel("HIGH", "en"), "High Price Segment");
  assert.equal(qualityLabel("BELOW_RANGE", "en"), "Below Range");
  assert.equal(qualityLabel("UNCLASSIFIED", "en"), "Unclassified");
  assert.equal(qualityHeading("ar"), "الفئة السعرية");
  assert.equal(qualityHeading("en"), "Price segment");
  for (const c of QUALITY_CLASSES) {
    assert.ok(QUALITY_INFO[c].explain.ar.length > 10, c);
    assert.ok(QUALITY_INFO[c].explain.en.length > 10, c);
  }
  // Explicit: segment by supplier purchase price, not a quality guarantee.
  assert.match(qualityExplain("HIGH", "ar"), /المورد/);
  assert.match(qualityExplain("HIGH", "ar"), /ليس ضمانًا لجودة/);
  assert.match(qualityExplain("MID", "en"), /not a guarantee/);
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
  // screen protectors: <30 MID, >=30 HIGH, never BELOW_RANGE
  assert.equal(classifyPreview("screen-protectors", 0), "MID");
  assert.equal(classifyPreview("screen-protectors", 29.99), "MID");
  assert.equal(classifyPreview("screen-protectors", 30), "HIGH");
  assert.equal(classifyPreview("screen-protectors", 120), "HIGH");
  // string costs from form inputs
  assert.equal(classifyPreview("earbuds", "80"), "MID");
});

test("classifyPreview: missing/invalid cost or unknown category = UNCLASSIFIED", () => {
  for (const bad of [undefined, null, "", "abc", NaN, -5])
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
    { category_slug: "chargers", category_name: "Chargers", name_ar: "شواحن", mid_min: "35.00", mid_max: 100, high_inclusive: false, updated_at: "2026-12-24T10:00:00Z" },
    { slug: "screen-protectors", midMin: 0, midMax: 30, highInclusive: true },
    { category_slug: "broken" },
    "junk",
  ]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { slug: "chargers", nameAr: "شواحن", nameEn: "Chargers", midMin: 35, midMax: 100, highInclusive: false, updatedAt: "2026-12-24T10:00:00Z" });
  assert.equal(rows[1].highInclusive, true);
  assert.equal(normalizePriceRanges({ results: rows.map((r) => ({ category_slug: r.slug, mid_min: r.midMin, mid_max: r.midMax })) }).length, 2);
  assert.deepEqual(normalizePriceRanges(null), []);
  assert.deepEqual(rangesBySlug(rows).chargers, { midMin: 35, midMax: 100, highInclusive: false });
});

test("analytics normalizer: counts, by-category, avg cost, recent changes", () => {
  const a = normalizeClassificationAnalytics({
    counts: { MID: 10, HIGH: 4, BELOW_RANGE: 2, UNCLASSIFIED: 1 },
    by_category: [
      { category_slug: "chargers", name_ar: "شواحن", counts: { MID: 6, HIGH: 2 } },
      { slug: "earbuds", mid_count: 4, high_count: 2, below_range_count: 2, unclassified_count: 1 },
    ],
    avg_cost_per_class: { MID: "55.50", HIGH: 180, BELOW_RANGE: null },
    recent_changes: [
      { product_name: "شاحن سريع", product_slug: "fast-charger", from_class: "MID", to_class: "HIGH", cost_price: "120.00", changed_at: "2026-12-24T09:00:00Z" },
    ],
  });
  assert.deepEqual(a.counts, { MID: 10, HIGH: 4, BELOW_RANGE: 2, UNCLASSIFIED: 1 });
  assert.equal(a.byCategory[0].nameAr, "شواحن");
  assert.deepEqual(a.byCategory[1].counts, { MID: 4, HIGH: 2, BELOW_RANGE: 2, UNCLASSIFIED: 1 });
  assert.equal(a.avgCost.MID, 55.5);
  assert.equal(a.avgCost.BELOW_RANGE, null);
  assert.equal(a.avgCost.UNCLASSIFIED, null);
  assert.deepEqual(a.recentChanges[0], {
    productName: "شاحن سريع", productSlug: "fast-charger",
    from: "MID", to: "HIGH", cost: 120, changedAt: "2026-12-24T09:00:00Z",
  });
  const empty = normalizeClassificationAnalytics(null);
  assert.deepEqual(empty.counts, { MID: 0, HIGH: 0, BELOW_RANGE: 0, UNCLASSIFIED: 0 });
  assert.deepEqual(empty.byCategory, []);
  assert.deepEqual(empty.recentChanges, []);
});
