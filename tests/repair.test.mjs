// Frontend repair battery: idempotency attempts, phone normalization,
// cart validation, CSV formula escape, deposit incl. shipping.
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveAttempt, parseAttemptRecord } from "../src/domain/checkout/attempt.ts";
import { normalizeEgyptianPhone, normalizeDigits } from "../src/utils/phone.ts";
import { sanitizeCart, sanitizeSlugList, addableQty } from "../src/domain/cart/cartValidation.ts";
import { escapeCsvCell, toCsv, parseCsv } from "../src/features/admin/excel/csv.ts";
import { depositPreview, depositSplit } from "../src/config/checkout.config.ts";
import { createOrderIdempotent, listOrders, listOrderRefs } from "../src/domain/orders/orders.ts";
import { setCatalogData } from "../src/data/catalog.ts";
import { DEMO_PRODUCTS, DEMO_CATEGORIES } from "../src/data/fixtures/demoCatalog.ts";
// Phase 6B: the runtime catalog starts empty (production = real API);
// tests seed it explicitly from the labelled demo fixture.
setCatalogData(DEMO_PRODUCTS, DEMO_CATEGORIES, "demo");

const identity = (over = {}) => ({
  lines: [{ slug: "gan-charger-25w", qty: 2, mode: "retail" }],
  method: "whatsapp", name: "Test", phone: "01012345678",
  governorate: "Cairo", address: "1 Street", notes: "",
  ...over,
});
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

test("attempt: retry of same attempt reuses key; any identity change mints new", () => {
  const a = resolveAttempt(null, identity(), uuid);
  assert.equal(a.reused, false);
  const retry = resolveAttempt(a.record, identity(), uuid);
  assert.equal(retry.reused, true);
  assert.equal(retry.record.key, a.record.key);
  for (const change of [
    { method: "cod" }, { address: "2 Street" },
    { governorate: "Giza" }, { notes: "call first" }, { phone: "01112345678" },
    { lines: [{ slug: "gan-charger-25w", qty: 3, mode: "retail" }] },
  ]) {
    const next = resolveAttempt(a.record, identity(change), uuid);
    assert.equal(next.reused, false, JSON.stringify(change));
    assert.notEqual(next.record.key, a.record.key);
  }
  // After success the record is cleared → legitimate repeat gets a new key.
  const repeat = resolveAttempt(null, identity(), uuid);
  assert.notEqual(repeat.record.key, a.record.key);
  assert.equal(parseAttemptRecord("garbage"), null);
  assert.equal(parseAttemptRecord(JSON.stringify(a.record)).key, a.record.key);
});

test("demo order dedupe is by attempt key, not content fingerprint", () => {
  const customer = { name: "Repeat Buyer", phone: "01012345678", governorate: "Cairo", address: "1 St", notes: "" };
  const base = { lines: [{ slug: "braided-cable-usbc", qty: 1, mode: "retail" }], customer, method: "cod" };
  const before = listOrders().length;
  const a = createOrderIdempotent({ ...base, attemptKey: "attempt-A" });
  const retry = createOrderIdempotent({ ...base, attemptKey: "attempt-A" });
  const repeat = createOrderIdempotent({ ...base, attemptKey: "attempt-B" });
  assert.equal(a.ok && retry.ok && repeat.ok, true);
  assert.equal(retry.duplicate, true);
  assert.equal(retry.order.ref, a.order.ref);
  assert.equal(repeat.duplicate, false);
  assert.notEqual(repeat.order.ref, a.order.ref); // same content, new order
  assert.equal(listOrders().length, before + 2);
  // Persisted refs carry no PII fields.
  for (const ref of listOrderRefs()) {
    assert.deepEqual(Object.keys(ref).sort(), ["attemptKey", "method", "ref", "status"].filter((k) => k in ref).sort());
    assert.ok(!("customer" in ref) && !("phone" in ref) && !("address" in ref));
  }
});

test("phone normalization: Arabic-Indic, +20, 0020, spaces; prefixes enforced", () => {
  assert.equal(normalizeEgyptianPhone("01012345678"), "01012345678");
  assert.equal(normalizeEgyptianPhone("٠١٠١٢٣٤٥٦٧٨"), "01012345678");
  assert.equal(normalizeEgyptianPhone("۰۱۱۱۲۳۴۵۶۷۸"), "01112345678");
  assert.equal(normalizeEgyptianPhone("+20 101 234 5678"), "01012345678");
  assert.equal(normalizeEgyptianPhone("00201012345678"), "01012345678");
  assert.equal(normalizeEgyptianPhone("001012345678"), "01012345678"); // 00 + local (Ahmed 2026-12-13)
  assert.equal(normalizeEgyptianPhone("+20 (0)1012345678"), "01012345678");
  assert.equal(normalizeEgyptianPhone("201512345678"), "01512345678");
  assert.equal(normalizeEgyptianPhone("010-1234-5678"), "01012345678");
  assert.equal(normalizeEgyptianPhone("01312345678"), null); // non-existent prefix
  assert.equal(normalizeEgyptianPhone("0101234567"), null);
  assert.equal(normalizeEgyptianPhone(""), null);
  assert.equal(normalizeDigits("٥"), "5");
});

test("cart validation: shape, merge duplicates, aggregated cap clamp", () => {
  const capFor = (slug) => (slug === "a" ? 5 : slug === "b" ? null : undefined);
  assert.deepEqual(sanitizeCart("nope", capFor), []);
  assert.deepEqual(sanitizeCart([{ slug: "a", qty: "2", mode: "retail" }], capFor), [{ slug: "a", qty: 2, mode: "retail" }]);
  assert.deepEqual(sanitizeCart([
    { slug: "a", qty: 4, mode: "retail" }, { slug: "a", qty: 4, mode: "wholesale" },
  ], capFor), [{ slug: "a", qty: 4, mode: "retail" }, { slug: "a", qty: 1, mode: "wholesale" }]); // aggregated cap 5
  assert.deepEqual(sanitizeCart([
    { slug: "a", qty: -1, mode: "retail" }, { slug: "a", qty: 1.9, mode: "bogus" },
    { slug: "", qty: 1, mode: "retail" }, null, { slug: "b", qty: 3, mode: "retail" },
  ], capFor), [{ slug: "b", qty: 3, mode: "retail" }]);
  assert.deepEqual(sanitizeSlugList(["x", "x", 3, "y"]), ["x", "y"]);
  assert.equal(addableQty([{ slug: "a", qty: 5, mode: "retail" }], "a", 1, 5), 0);
  assert.equal(addableQty([{ slug: "a", qty: 3, mode: "retail" }, { slug: "a", qty: 1, mode: "wholesale" }], "a", 4, 5), 1);
  assert.equal(addableQty([], "a", 2, null), 2); // unknown availability: no invented cap
});

test("CSV formula injection escape + BOM round-trip", () => {
  assert.equal(escapeCsvCell("=SUM(A1:A9)"), "'=SUM(A1:A9)");
  assert.equal(escapeCsvCell("+2+2"), "'+2+2");
  assert.equal(escapeCsvCell("-2+2"), "'-2+2");
  assert.equal(escapeCsvCell("@cmd"), "'@cmd");
  assert.equal(escapeCsvCell("  =cmd"), "'  =cmd");
  assert.equal(escapeCsvCell(-5), "-5"); // real numbers stay numeric
  assert.equal(escapeCsvCell("Charger"), "Charger");
  const csv = toCsv(["sku", "name"], [["X1", "=evil"], ["X2", "شاحن"]]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.deepEqual(parseCsv(csv), [["sku", "name"], ["X1", "'=evil"], ["X2", "شاحن"]]);
});

test("deposit preview includes shipping estimate; labelled when unknown", () => {
  const withShip = depositPreview(160000, 5000); // 1600 + 60% of 50 shipping
  assert.equal(withShip.totalMinor, 163000);
  assert.equal(withShip.depositMinor, 81500);
  assert.equal(withShip.remainingMinor, 81500);
  assert.equal(withShip.includesShipping, true);
  const noShip = depositPreview(160000, null);
  assert.equal(noShip.includesShipping, false);
  assert.equal(noShip.shippingMinor, null);
  assert.equal(noShip.depositMinor, depositSplit(160000).depositMinor);
  const odd = depositPreview(101, 50);
  assert.equal(odd.depositMinor + odd.remainingMinor, 131); // 101 + 60% of 50
});
