// Two-tier quality (Ahmed 2026-12-13): only High/Mid.
import { test } from "node:test";
import assert from "node:assert/strict";
import { QUALITY_CLASSES, QUALITY_INFO, normalizeQuality, qualityLabel, qualityExplain, matchesQuality } from "../src/domain/quality/quality.ts";
import { mapApiProduct } from "../src/services/api/catalogApi.ts";

test("only High and Mid with ar/en labels", () => {
  assert.deepEqual(QUALITY_CLASSES, ["HIGH", "MID"]);
  assert.equal(qualityLabel("HIGH", "ar"), "جودة عالية");
  assert.equal(qualityLabel("MID", "ar"), "جودة متوسطة");
  assert.equal(qualityLabel("HIGH", "en"), "High Quality");
  assert.equal(qualityLabel("MID", "en"), "Mid Quality");
  for (const c of QUALITY_CLASSES) { assert.ok(QUALITY_INFO[c].explain.ar.length > 10); assert.ok(QUALITY_INFO[c].explain.en.length > 10); }
});
test("legacy/unknown normalises to MID, never up", () => {
  for (const bad of [undefined, null, "", "ECONOMICAL", "UNVERIFIED", "ORIGINAL", "HIGH_COPY", 42])
    assert.equal(normalizeQuality(bad), "MID", String(bad));
  assert.equal(normalizeQuality(" high "), "HIGH");
});
test("filter predicate", () => {
  assert.equal(matchesQuality("HIGH", ""), true);
  assert.equal(matchesQuality("HIGH", "HIGH"), true);
  assert.equal(matchesQuality("MID", "HIGH"), false);
  assert.equal(matchesQuality("HIGH", "FAKE"), false);
});
test("API mapping", () => {
  const base = { id:1,name:"Charger",name_ar:"شاحن",slug:"charger",sku:"HZ-0042",category:1,category_slug:"chargers",brand:1,brand_name:"ANKER",description:"",base_price:"629.00",compare_at_price:"720.00",min_wholesale_qty:30,status:"ACTIVE",is_featured:false,variants:[],images:[],specifications:[] };
  assert.equal(mapApiProduct({...base,quality_class:"HIGH"}).qualityClass,"HIGH");
  assert.equal(mapApiProduct(base).qualityClass,"MID");
  assert.equal(mapApiProduct({...base,quality_class:"ECONOMICAL"}).qualityClass,"MID");
});
