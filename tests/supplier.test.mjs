// Supplier codes (Ahmed 2026-12-23): eight two-letter codes, blank = none.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SUPPLIER_CODES, normalizeSupplierCode } from "../src/domain/supplier/supplier.ts";
import { mapApiProduct } from "../src/services/api/catalogApi.ts";

test("exactly the eight approved codes", () => {
  assert.deepEqual([...SUPPLIER_CODES], ["FX","TP","ST","HI","NF","GS","AC","TM"]);
  for (const c of SUPPLIER_CODES) assert.equal(normalizeSupplierCode(c.toLowerCase()), c);
  for (const bad of [undefined, null, "", "XX", "FX1", 42]) assert.equal(normalizeSupplierCode(bad), null);
});
test("API mapping keeps code, blank stays null", () => {
  const base = { id:1,name:"Charger",name_ar:"شاحن",slug:"charger",sku:"HZ-1",category:1,category_slug:"chargers",brand:1,brand_name:"ANKER",description:"",base_price:"100.00",compare_at_price:null,min_wholesale_qty:30,status:"ACTIVE",is_featured:false,variants:[],images:[],specifications:[] };
  assert.equal(mapApiProduct({...base,supplier_code:"FX"}).supplierCode,"FX");
  assert.equal(mapApiProduct(base).supplierCode,null);
  assert.equal(mapApiProduct({...base,supplier_code:"ZZ"}).supplierCode,null);
});
test("home page shows offers only, no ordinary product sections", () => {
  const home = readFileSync(new URL("../src/pages/store/HomePage.tsx", import.meta.url), "utf8");
  assert.ok(home.includes("topOfferPerCategory"));
  assert.ok(!home.includes("home-products"));
  assert.ok(!home.includes("recentlyViewed"));
  assert.ok(!home.includes("spotlight"));
  assert.ok(!home.includes("featured.map"));
});
test("supplier code never on product cards", () => {
  const card = readFileSync(new URL("../src/components/commerce/ProductCard.tsx", import.meta.url), "utf8");
  assert.ok(!card.includes("supplierCode"));
});
