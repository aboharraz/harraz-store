// Quality classification (2026-12-13): honest labels/explanations,
// unknown -> UNVERIFIED (never guess up), listing filter predicate,
// and API mapping of quality_class.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  QUALITY_CLASSES, QUALITY_INFO, normalizeQuality,
  qualityLabel, qualityExplain, matchesQuality,
} from "../src/domain/quality/quality.ts";
import { mapApiProduct } from "../src/services/api/catalogApi.ts";

test("all five classes have Arabic + English label and explanation", () => {
  assert.deepEqual(QUALITY_CLASSES,
    ["ORIGINAL", "OEM", "HIGH_COPY", "ECONOMICAL", "UNVERIFIED"]);
  assert.equal(qualityLabel("ORIGINAL", "ar"), "أصلي");
  assert.equal(qualityLabel("HIGH_COPY", "ar"), "هاي كوبي");
  assert.equal(qualityLabel("ECONOMICAL", "ar"), "اقتصادي");
  assert.equal(qualityLabel("UNVERIFIED", "ar"), "غير موثق");
  assert.equal(qualityLabel("ECONOMICAL", "en"), "Economical");
  for (const code of QUALITY_CLASSES) {
    assert.ok(QUALITY_INFO[code].explain.ar.length > 10, code);
    assert.ok(QUALITY_INFO[code].explain.en.length > 10, code);
  }
  assert.match(qualityExplain("UNVERIFIED", "ar"), /لا ندّعي/);
  assert.match(qualityExplain("HIGH_COPY", "ar"), /معلن صراحة/);
});

test("unknown/missing quality normalises to UNVERIFIED, never up", () => {
  for (const bad of [undefined, null, "", "ORIGINAL-ish", "genuine", 42]) {
    assert.equal(normalizeQuality(bad), "UNVERIFIED", String(bad));
  }
  assert.equal(normalizeQuality(" economical "), "ECONOMICAL");
  assert.equal(normalizeQuality("high_copy"), "HIGH_COPY");
});

test("listing filter predicate", () => {
  assert.equal(matchesQuality("ECONOMICAL", ""), true);
  assert.equal(matchesQuality("ECONOMICAL", "ECONOMICAL"), true);
  assert.equal(matchesQuality("UNVERIFIED", "ECONOMICAL"), false);
  assert.equal(matchesQuality(undefined, "UNVERIFIED"), true);
  assert.equal(matchesQuality("ECONOMICAL", "FAKE"), false);
});

test("API mapping carries quality_class, defaults UNVERIFIED", () => {
  const base = {
    id: 1, name: "Charger", name_ar: "شاحن", slug: "charger",
    sku: "HZ-0042", category: 1, category_slug: "chargers",
    brand: 1, brand_name: "ANKER", description: "",
    base_price: "629.00", compare_at_price: "720.00",
    min_wholesale_qty: 30, status: "ACTIVE", is_featured: false,
    variants: [], images: [], specifications: [],
  };
  assert.equal(mapApiProduct({ ...base, quality_class: "ECONOMICAL" }).qualityClass,
    "ECONOMICAL");
  assert.equal(mapApiProduct(base).qualityClass, "UNVERIFIED");
  assert.equal(mapApiProduct({ ...base, quality_class: "bogus" }).qualityClass,
    "UNVERIFIED");
  // Corrected HZ-0042 price maps to exact piastres.
  assert.equal(mapApiProduct(base).priceMinor, 62900);
  assert.equal(mapApiProduct(base).compareAtMinor, 72000);
});
