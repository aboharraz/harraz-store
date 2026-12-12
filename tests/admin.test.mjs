// Admin rebuild (2026-12-12): pure helpers behind the admin console
// and storefront event tracking. NOTE: package.json's test script
// lists files explicitly — add tests/admin.test.mjs there to include
// this file in `npm test` (run directly: node --test tests/admin.test.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildQuery, normalizePage, numOrNull, pick } from "../src/services/api/adminApi.ts";
import { buildEventPayload, shouldTrackPath } from "../src/services/api/events.ts";

test("buildQuery skips empty values and encodes", () => {
  assert.equal(buildQuery({ q: "سماعة", status: "", page: 2, brand: null, wholesale: false }),
    "?q=%D8%B3%D9%85%D8%A7%D8%B9%D8%A9&page=2&wholesale=false");
  assert.equal(buildQuery({}), "");
  assert.equal(buildQuery(), "");
});

test("normalizePage handles envelope, bare array, and garbage", () => {
  assert.deepEqual(normalizePage({ count: 604, results: [{ id: 1 }] }), { count: 604, results: [{ id: 1 }] });
  assert.deepEqual(normalizePage([{ id: 1 }, { id: 2 }]), { count: 2, results: [{ id: 1 }, { id: 2 }] });
  assert.deepEqual(normalizePage(null), { count: 0, results: [] });
  assert.deepEqual(normalizePage({ results: "nope" }), { count: 0, results: [] });
  assert.deepEqual(normalizePage({ results: [{ id: 1 }] }), { count: 1, results: [{ id: 1 }] });
});

test("numOrNull / pick are defensive", () => {
  assert.equal(numOrNull("12.50"), 12.5);
  assert.equal(numOrNull(0), 0);
  assert.equal(numOrNull(""), null);
  assert.equal(numOrNull(undefined), null);
  assert.equal(numOrNull("abc"), null);
  assert.equal(pick({ a: "", b: "x" }, ["a", "b"]), "x");
  assert.equal(pick(null, ["a"]), undefined);
});

test("shouldTrackPath excludes the admin console", () => {
  assert.equal(shouldTrackPath("/"), true);
  assert.equal(shouldTrackPath("/product/hz-0001"), true);
  assert.equal(shouldTrackPath("/store-ops"), false);
  assert.equal(shouldTrackPath("/store-ops/orders"), false);
  assert.equal(shouldTrackPath("https://evil.example/"), false);
});

test("buildEventPayload carries only contract fields, sanitized", () => {
  const p = buildEventPayload("search", "/search?q=secret", "sess-1", {
    search_term: "  سماعة  ", results_count: 3.9, product_id: -1, category: "",
  });
  assert.deepEqual(p, {
    event_type: "search", session_key: "sess-1", path: "/search",
    search_term: "سماعة", results_count: 3,
  });
  assert.equal(buildEventPayload("page_view", "/store-ops/orders", "s"), null);
  const pv = buildEventPayload("product_view", "/product/x", "s", { product_id: 42, category: "earbuds" });
  assert.equal(pv.product_id, 42);
  assert.equal(pv.category_slug, "earbuds");
  // product_view/add_to_cart without a backend product id are skipped
  // (the ingest endpoint requires it and rejects unknown fields).
  assert.equal(buildEventPayload("product_view", "/product/x", "s", {}), null);
  assert.equal(buildEventPayload("add_to_cart", "/shop", "s", { category: "bad slug!" }), null);
});

import { dash, insightRows, waLink } from "../src/pages/admin/adminHelpers.ts";
import { readFileSync, readdirSync } from "node:fs";

// Regression 2026-12-13: adminShared.jsx used dash() (BarChart label +
// ProductStatus fallback) without importing it — the dashboard crashed
// to the error boundary as soon as real status rows rendered, while
// build/tests stayed green (undefined globals are runtime-only).
// Guard: every admin file must import/define each shared helper it calls.
test("admin files import every shared helper they call (no undefined dash)", () => {
  const dir = new URL("../src/pages/admin/", import.meta.url);
  const helpers = ["dash", "pick", "numOrNull", "waLink", "insightRows", "insightRow",
    "Money", "Num", "DateTime", "OrderStatus", "DepositStatus", "ProductStatus",
    "AdminTitle", "AdminState", "Pagination", "TableWrap", "BarChart", "Section"];
  for (const name of readdirSync(dir)) {
    if (!/\.(jsx|ts)$/.test(name)) continue;
    const src = readFileSync(new URL(name, dir), "utf8");
    const imported = new Set();
    for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from/g)) {
      for (const part of m[1].split(",")) {
        const id = part.trim().split(/\s+as\s+/).pop()?.trim();
        if (id) imported.add(id);
      }
    }
    const defined = new Set([...src.matchAll(/(?:function|const|let|class)\s+(\w+)/g)].map((m) => m[1]));
    for (const h of helpers) {
      if (new RegExp(`\\b${h}\\s*\\(`).test(src) || new RegExp(`<${h}[\\s/>]`).test(src)) {
        assert.ok(imported.has(h) || defined.has(h), `${name} uses ${h} without importing/defining it`);
      }
    }
  }
});

test("waLink normalizes Egyptian numbers, rejects garbage", () => {
  assert.equal(waLink("01012345678"), "https://wa.me/201012345678");
  assert.equal(waLink("+20 101 234 5678"), "https://wa.me/201012345678");
  assert.equal(waLink("00201012345678"), "https://wa.me/201012345678");
  assert.equal(waLink("12345"), null);
  assert.equal(waLink(null), null);
});

test("insightRows normalizes unknown item shapes, drops unusable", () => {
  const rows = insightRows([
    { name_ar: "سماعات", name: "Earbuds", count: 5 },
    { term: "شاحن", searches: "3" },
    ["القاهرة", 7],
    { name: "no value" },
    null,
  ], "ar");
  assert.deepEqual(rows, [
    { label: "سماعات", value: 5 },
    { label: "شاحن", value: 3 },
    { label: "القاهرة", value: 7 },
  ]);
  assert.deepEqual(insightRows(undefined, "ar"), []);
  assert.equal(dash(null), "—");
  assert.equal(dash(0), 0);
});

test("order completion section: nav, route, ✓/✗ page, checkout redirects to WhatsApp after save", () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  assert.match(read("../src/layouts/AdminLayout.jsx"), /order-completion/);
  assert.match(read("../src/routes/routes.jsx"), /AdminOrderCompletionPage/);
  const page = read("../src/pages/admin/AdminOrderCompletionPage.jsx");
  assert.match(page, /decide\(o, true\)/);
  assert.match(page, /decide\(o, false\)/);
  assert.match(page, /✓/); assert.match(page, /✗/);
  const checkout = read("../src/pages/store/CheckoutPage.tsx");
  // Save first (guest/registered API), then redirect to WhatsApp.
  assert.ok(checkout.indexOf("guestCheckoutApi") < checkout.indexOf("window.location.assign(url)"));
  assert.match(checkout, /buildWhatsAppUrl\(order, locale\)/);
});
