// Catalog cache (stale-while-revalidate, 2026-12-12): public fields
// only, wholesale stripped, empty/expired/tampered snapshots rejected.
import { test } from "node:test";
import assert from "node:assert/strict";
import { stripForCache, validateSnapshot, CATALOG_CACHE_VERSION, CATALOG_CACHE_MAX_AGE_MS } from "../src/services/api/catalogCache.ts";

const product = (over = {}) => ({
  slug: "hz-0001", category: "earbuds", brand: "oraimo", priceMinor: 10000,
  wholesalePriceMinor: 7000, moq: 30, stockStatus: "unknown", stockCap: null,
  compareAtMinor: 12000, featured: false, isNew: false, images: ["https://x/y.webp"],
  name: { ar: "سماعة", en: "Earbuds" }, description: { ar: "", en: "" }, specs: [],
  apiId: 1, sku: "HZ-0001", ...over,
});
const category = { slug: "earbuds", name: { ar: "سماعات", en: "Earbuds" }, image: "", blurb: { ar: "", en: "" } };
const snap = (over = {}) => ({ version: CATALOG_CACHE_VERSION, at: Date.now(), products: [product()], categories: [category], ...over });

test("stripForCache removes wholesale prices, keeps public fields", () => {
  const clean = stripForCache({ products: [product()], categories: [category] });
  assert.equal(clean.products[0].wholesalePriceMinor, null);
  assert.equal(clean.products[0].priceMinor, 10000);
  assert.equal(clean.categories.length, 1);
});

test("valid snapshot passes and wholesale is stripped on read", () => {
  const out = validateSnapshot(snap());
  assert.ok(out);
  assert.equal(out.products[0].wholesalePriceMinor, null);
});

test("empty catalog snapshot is rejected (never pin an empty store)", () => {
  assert.equal(validateSnapshot(snap({ products: [] })), null);
});

test("expired snapshot (>24h) is rejected", () => {
  assert.equal(validateSnapshot(snap({ at: Date.now() - CATALOG_CACHE_MAX_AGE_MS - 1 })), null);
});

test("future-dated and wrong-version snapshots are rejected", () => {
  assert.equal(validateSnapshot(snap({ at: Date.now() + 3600_000 })), null);
  assert.equal(validateSnapshot(snap({ version: 999 })), null);
});

test("tampered product shapes are rejected", () => {
  assert.equal(validateSnapshot(snap({ products: [{ slug: 42 }] })), null);
  assert.equal(validateSnapshot(null), null);
  assert.equal(validateSnapshot("junk"), null);
});
