import { test } from "node:test";
import assert from "node:assert/strict";
import { buildOrder, createOrderIdempotent, generateOrderRef, buildWhatsAppMessage, buildWhatsAppUrl, listOrders } from "../src/domain/orders/orders.ts";
import { depositSplit, depositConfig, shippingSplit, depositPreview, WHATSAPP_NUMBER } from "../src/config/checkout.config.ts";
import { getProduct, setCatalogData } from "../src/data/catalog.ts";
import { DEMO_PRODUCTS, DEMO_CATEGORIES } from "../src/data/fixtures/demoCatalog.ts";
// Phase 6B: the runtime catalog starts empty (production = real API);
// tests seed it explicitly from the labelled demo fixture.
setCatalogData(DEMO_PRODUCTS, DEMO_CATEGORIES, "demo");
import { formatEGP } from "../src/i18n/formatters.js";

const customer = { name: "Test Customer", phone: "01012345678", governorate: "Cairo", address: "1 Test Street", notes: "" };
let seed = 42;
const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const waOrder = (over = {}) => {
  const r = buildOrder({ lines: [{ slug: "gan-charger-25w", qty: 2, mode: "retail" }], customer, method: "whatsapp", random: rng, ...over });
  assert.equal(r.ok, true, JSON.stringify(r)); return r.order;
};

test("order references are unique and well-formed (2000 generated)", () => {
  const refs = new Set();
  for (let i = 0; i < 2000; i++) refs.add(generateOrderRef());
  assert.equal(refs.size, 2000);
  assert.match([...refs][0], /^HS-\d{8}-[0-9A-Z]{10}$/);
});

test("order re-prices from the catalog (cart input carries no prices)", () => {
  const p = getProduct("gan-charger-25w");
  const o = waOrder();
  assert.equal(o.lines[0].unitMinor, p.priceMinor);
  assert.equal(o.lines[0].totalMinor, p.priceMinor * 2);
  assert.equal(o.totalMinor, p.priceMinor * 2);
  assert.equal(o.status, "awaiting_deposit_verification"); // never "paid"/"confirmed"
});

test("order validation rejects bad phone, missing name, out-of-stock and over-stock", () => {
  const bad = buildOrder({ lines: [{ slug: "gan-charger-25w", qty: 1, mode: "retail" }], customer: { ...customer, phone: "123", name: " " }, method: "cod" });
  assert.equal(bad.ok, false); assert.ok(bad.errors.includes("phone_invalid")); assert.ok(bad.errors.includes("name_required"));
  const out = buildOrder({ lines: [{ slug: "dual-charger-40w", qty: 1, mode: "retail" }], customer, method: "cod" });
  assert.equal(out.ok, false); assert.ok(out.errors.includes("out_of_stock:dual-charger-40w"));
  const over = buildOrder({ lines: [{ slug: "leather-wallet-case", qty: 4, mode: "retail" }], customer, method: "cod" }); // stockCap 3
  assert.equal(over.ok, false); assert.ok(over.errors.includes("qty_exceeds_stock:leather-wallet-case"));
});

test("discounts come only from real compare-at data and totals stay exact", () => {
  const p = getProduct("tempered-glass-9h"); // price 9900, compareAt 12900
  const r = buildOrder({ lines: [{ slug: p.slug, qty: 1, mode: "retail" }], customer, method: "cod", random: rng });
  assert.equal(r.ok, true);
  assert.equal(r.order.subtotalMinor, 9900); // true subtotal (FE-21)
  assert.equal(r.order.compareTotalMinor, 12900);
  assert.equal(r.order.discountMinor, 3000);
  assert.equal(r.order.totalMinor, 9900);
  const noDisc = buildOrder({ lines: [{ slug: "gan-charger-25w", qty: 1, mode: "retail" }], customer, method: "cod", random: rng });
  assert.equal(noDisc.order.discountMinor, 0);
});

test("deposit is 50% with the documented piastre rounding rule", () => {
  assert.deepEqual(depositSplit(10000), { depositMinor: 5000, remainingMinor: 5000 });
  assert.deepEqual(depositSplit(101), { depositMinor: 51, remainingMinor: 50 });   // odd piastre rounds UP into deposit
  assert.deepEqual(depositSplit(9999), { depositMinor: 5000, remainingMinor: 4999 });
  for (const total of [1, 2, 3, 999999, 1234567]) {
    const s = depositSplit(total);
    assert.equal(s.depositMinor + s.remainingMinor, total); // always exact
    assert.ok(s.depositMinor >= s.remainingMinor);
  }
  const o = waOrder();
  assert.equal(o.depositMinor + o.remainingMinor, o.totalMinor);
  assert.equal(o.depositMinor, Math.ceil(o.totalMinor / 2));
});

test("deposit channels are paired with their OWN numbers — never merged or swapped", () => {
  const byName = Object.fromEntries(depositConfig.channels.map((c) => [c.name, c.number]));
  assert.equal(byName["Vodafone Cash"], "01043374349");
  assert.equal(byName["InstaPay"], "01068454058");
  for (const loc of ["en", "ar"]) {
    const txt = depositConfig.channelInstructions[loc];
    assert.ok(txt.includes("01043374349") && txt.includes("01068454058"), loc);
  }
  assert.ok(depositConfig.channelInstructions.en.includes("Vodafone Cash to 01043374349"));
  assert.ok(depositConfig.channelInstructions.en.includes("InstaPay to 01068454058"));
  assert.ok(depositConfig.channelInstructions.ar.includes("فودافون كاش إلى 01043374349"));
  assert.ok(depositConfig.channelInstructions.ar.includes("إنستا باي إلى 01068454058"));
});

test("deposit applies to the wholesale total as well", () => {
  const p = getProduct("gan-charger-25w");
  const qty = Math.max(p.moq, 1);
  const r = buildOrder({ lines: [{ slug: p.slug, qty, mode: "wholesale" }], customer, method: "whatsapp", random: rng, isWholesaleAccount: true });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.order.totalMinor, p.wholesalePriceMinor * qty);
  assert.equal(r.order.depositMinor, Math.ceil(r.order.totalMinor / 2));
  assert.equal(r.order.depositMinor + r.order.remainingMinor, r.order.totalMinor);
});

test("deposit/checkout totals stay consistent when split lines of one product unlock wholesale", () => {
  const p = getProduct("tempered-glass-9h"); // moq 20, wholesale 7000
  // 12 retail + 8 wholesale lines of the SAME product = 20 = its own MOQ.
  const r = buildOrder({ lines: [{ slug: p.slug, qty: 12, mode: "retail" }, { slug: p.slug, qty: 8, mode: "wholesale" }], customer, method: "whatsapp", random: rng, isWholesaleAccount: true });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.order.totalMinor, p.wholesalePriceMinor * 20);
  assert.ok(r.order.lines.every((l) => l.unitMinor === p.wholesalePriceMinor));
  assert.equal(r.order.depositMinor, Math.ceil(r.order.totalMinor / 2));
  assert.equal(r.order.depositMinor + r.order.remainingMinor, r.order.totalMinor);
});
test("deposit includes shipping when a shipping amount is actually configured", () => {
  const r = buildOrder({ lines: [{ slug: "gan-charger-25w", qty: 1, mode: "retail" }], customer, method: "whatsapp", shippingMinor: 6001, random: rng });
  assert.equal(r.ok, true);
  const p = getProduct("gan-charger-25w");
  // Shipping shared 40/60: full 6001 -> customer 3601, store 2400.
  assert.equal(r.order.shippingMinor, 3601);
  assert.equal(r.order.shippingStoreMinor, 2400);
  assert.equal(r.order.totalMinor, p.priceMinor + 3601);
  assert.equal(r.order.depositMinor, Math.ceil((p.priceMinor + 3601) / 2));
  assert.equal(r.order.depositMinor + r.order.remainingMinor, r.order.totalMinor);
  const msg = buildWhatsAppMessage(r.order, "en");
  assert.ok(msg.includes(`Shipping: ${formatEGP(3601, "en")}`));
  assert.ok(msg.includes("you pay 60%, the store pays 40%"));
  assert.ok(msg.includes(`Deposit after availability confirmation (50%): ${formatEGP(r.order.depositMinor, "en")}`));
});

test("WhatsApp message (en) has the full brief structure and correct amounts", () => {
  const o = waOrder();
  const msg = buildWhatsAppMessage(o, "en");
  const p = getProduct("gan-charger-25w");
  assert.ok(msg.includes("HARRAZ STORE — NEW ORDER"));
  assert.ok(msg.includes(`Order Reference: ${o.ref}`));
  assert.ok(msg.includes("Customer: Test"));
  assert.ok(!msg.includes("Test Customer"), "only the first name goes in the link");
  assert.ok(!msg.includes("01012345678"), "no customer phone in the link");
  assert.ok(msg.includes("SKU: GAN-CHARGER-25W"));
  assert.ok(msg.includes(`Unit Price: ${formatEGP(p.priceMinor, "en")}`));
  assert.ok(msg.includes(`Item Total: ${formatEGP(p.priceMinor * 2, "en")}`));
  assert.ok(msg.includes(`Total: ${formatEGP(o.totalMinor, "en")}`));
  // Shipping unknown in this fixture: deposit is labelled as being on
  // the known total before shipping (Al-Dahshan areas, 2026-12-13).
  assert.ok(msg.includes("Shipping fee to be confirmed on WhatsApp"));
  assert.ok(msg.includes(`Deposit after availability confirmation (50%) (on the known total, before shipping): ${formatEGP(o.depositMinor, "en")}`));
  assert.ok(msg.includes(`Remaining Balance: ${formatEGP(o.remainingMinor, "en")}`));
  assert.ok(msg.includes("Vodafone Cash to 01043374349"));
  assert.ok(msg.includes("InstaPay to 01068454058"));
  assert.ok(!msg.includes("Vodafone Cash to 01068454058")); // swapped pairing must never appear
  assert.ok(!msg.includes("InstaPay to 01043374349"));
  // Phase 2.1 §7: explicit status statements.
  assert.ok(msg.includes("waiting for the store to confirm availability"));
  assert.ok(msg.includes("Do NOT pay the deposit yet"));
  assert.ok(msg.includes("Please confirm the items are available first"));
});

test("WhatsApp message (ar) mirrors the structure in Arabic", () => {
  const o = waOrder();
  const msg = buildWhatsAppMessage(o, "ar");
  assert.ok(msg.includes("طلب جديد"));
  assert.ok(msg.includes(`رقم الطلب: ${o.ref}`));
  assert.ok(msg.includes("فودافون كاش إلى 01043374349"));
  assert.ok(msg.includes("إنستا باي إلى 01068454058"));
  assert.ok(msg.includes("في انتظار تأكيد المتجر لتوفر المنتجات"));
  assert.ok(msg.includes("متدفعش العربون دلوقتي"));
  assert.ok(msg.includes("العربون بعد تأكيد التوفر (50%)"));
});

test("wa.me URL targets the official number and round-trips the exact message", () => {
  const o = waOrder();
  const url = buildWhatsAppUrl(o, "en");
  assert.equal(WHATSAPP_NUMBER, "201043374349");
  assert.ok(url.startsWith("https://wa.me/201043374349?text="));
  assert.ok(!url.includes(" ")); // fully encoded
  const decoded = decodeURIComponent(url.split("?text=")[1]);
  assert.equal(decoded, buildWhatsAppMessage(o, "en"));
});

test("same checkout attempt returns the same order; new attempt is a new order (FE-18)", () => {
  const input = { lines: [{ slug: "braided-cable-usbc", qty: 1, mode: "retail" }], customer: { ...customer, phone: "01099999999" }, method: "whatsapp", random: rng };
  const before = listOrders().length;
  const a = createOrderIdempotent({ ...input, attemptKey: "test-attempt-1" });
  const b = createOrderIdempotent({ ...input, attemptKey: "test-attempt-1" });
  const c = createOrderIdempotent({ ...input, attemptKey: "test-attempt-2" });
  assert.equal(a.ok, true); assert.equal(b.ok, true); assert.equal(c.ok, true);
  assert.equal(a.duplicate, false); assert.equal(b.duplicate, true); assert.equal(c.duplicate, false);
  assert.equal(a.order.ref, b.order.ref);
  assert.notEqual(c.order.ref, a.order.ref);
  assert.equal(listOrders().length, before + 2);
});

test("very long messages are compacted and notes truncated — items/totals never lost", () => {
  const many = ["clear-shock-case", "tempered-glass-9h", "gan-charger-25w", "braided-cable-usbc", "powerbank-10000", "wired-earphones", "watch-strap-silicone", "car-holder-magnetic"]
    .map((slug) => ({ slug, qty: 2, mode: "retail" }));
  const r = buildOrder({ lines: many, customer: { ...customer, notes: "x".repeat(6000) }, method: "whatsapp", random: rng });
  assert.equal(r.ok, true);
  const msg = buildWhatsAppMessage(r.order, "en");
  assert.ok(msg.length <= 6000 + 200, `length ${msg.length}`);
  assert.ok(msg.includes(r.order.ref));
  assert.ok(msg.includes(`Total: ${formatEGP(r.order.totalMinor, "en")}`));
  assert.ok(msg.includes("GAN-CHARGER-25W"));
});

test("WhatsApp message carries cart + governorate/address and NO city (2026-12-12)", async () => {
  const { storeOrderFromApi, createAddress } = await import("../src/services/api/ordersApi.ts");
  const p = getProduct("gan-charger-25w");
  const cust = { name: "Guest Buyer", phone: "01012345678", governorate: "الدقهلية", address: "شارع الجمهورية، عمارة 5، الدور الثاني", notes: "" };
  const r = buildOrder({ lines: [{ slug: p.slug, qty: 3, mode: "retail" }], customer: cust, method: "whatsapp", random: rng });
  assert.equal(r.ok, true, JSON.stringify(r));
  for (const loc of ["ar", "en"]) {
    const msg = buildWhatsAppMessage(r.order, loc);
    assert.ok(msg.includes(p.name[loc]), `${loc} product name`);
    assert.ok(msg.includes(p.slug.toUpperCase()), `${loc} SKU`);
    assert.ok(msg.includes(loc === "ar" ? "الكمية: 3" : "Quantity: 3"), `${loc} qty`);
    assert.ok(msg.includes(formatEGP(p.priceMinor, loc)), `${loc} unit price`);
    assert.ok(msg.includes(formatEGP(p.priceMinor * 3, loc)), `${loc} item total`);
    assert.ok(msg.includes(formatEGP(r.order.totalMinor, loc)), `${loc} total`);
    assert.ok(msg.includes(formatEGP(r.order.depositMinor, loc)), `${loc} deposit`);
    assert.ok(msg.includes("الدقهلية"), `${loc} governorate`);
    assert.ok(!msg.includes(cust.address), `${loc} street address stays out of the link (PII)`);
    assert.ok(!msg.includes(cust.phone), `${loc} phone stays out of the link (PII)`);
    assert.ok(!/city|المدينة|المركز/i.test(msg), `${loc} must not mention a city`);
  }
  // Server order without a city: address is the street only.
  const apiOrder = {
    id: 7, number: "HS-TEST-1", status: "PLACED", stock_state: "NONE", is_wholesale: false,
    items: [{ id: 1, product: 1, variant: null, sku_snapshot: "HZ-0001", name_snapshot: "Charger", quantity: 2, unit_price: "100.00", line_total: "200.00" }],
    delivery_method: "DELIVERY", recipient_name: "Guest Buyer", phone: "01012345678",
    governorate_name: "الدقهلية", street: cust.address,
    subtotal: "200.00", shipping_fee: "50.00", total: "250.00", customer_notes: "",
    created_at: "2026-12-12T00:00:00Z", deposit_amount: "125.00", remaining_amount: "125.00",
  };
  const fromApi = storeOrderFromApi(apiOrder, "whatsapp");
  assert.equal(fromApi.customer.governorate, "الدقهلية");
  assert.equal(fromApi.customer.address, cust.address); // street only, no city prefix
  const apiMsg = buildWhatsAppMessage(fromApi, "ar");
  assert.ok(apiMsg.includes("HZ-0001") && apiMsg.includes("Charger"));
  assert.ok(!/city|المدينة/i.test(apiMsg));
  // createAddress omits `city` from the payload entirely.
  const calls = [];
  globalThis.window = globalThis;
  globalThis.document = { cookie: "csrftoken=test-csrf-value" };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 201, headers: { get: () => null }, text: async () => JSON.stringify({ id: 9 }) };
  };
  try {
    await createAddress({ recipientName: "Guest Buyer", phone: "01012345678", governorateId: 4, street: cust.address });
  } finally {
    globalThis.fetch = originalFetch;
  }
  const body = JSON.parse(calls[0].init.body);
  assert.equal("city" in body, false);
  assert.equal(body.governorate, 4);
  assert.equal(body.street, cust.address);
});

test("shipping split 40/60 and preview include only customer share", () => {
  assert.deepEqual(shippingSplit(3000), { customerMinor: 1800, storeMinor: 1200 });
  const prev = depositPreview(20000, 3000);
  assert.equal(prev.shippingMinor, 1800);
  assert.equal(prev.shippingStoreMinor, 1200);
  assert.equal(prev.totalMinor, 21800);
  assert.equal(prev.depositMinor, 10900);
});
