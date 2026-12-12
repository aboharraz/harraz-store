// 2026-12-12 frontend repair: guest checkout contract, variants,
// SKU search, auth-unknown classification, localized status labels.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { guestCheckoutPayload, storeOrderFromApi } from "../src/services/api/ordersApi.ts";
import { mapApiProduct } from "../src/services/api/catalogApi.ts";
import { stripForCache } from "../src/services/api/catalogCache.ts";
import { searchProducts } from "../src/domain/search/search.ts";
import { sanitizeCart } from "../src/domain/cart/cartValidation.ts";
import { cartTotals } from "../src/domain/pricing/pricing.ts";
import { buildWhatsAppMessage } from "../src/domain/orders/orders.ts";
import { orderStatusLabelKey, depositStatusLabelKey } from "../src/domain/orders/statusLabels.ts";
import { authFailureStatus, protectedRouteDecision } from "../src/routes/authRedirect.ts";

test("guest checkout payload matches the backend contract exactly", () => {
  const payload = guestCheckoutPayload({
    idempotencyKey: "attempt-uuid-1",
    recipientName: "Guest Buyer",
    phone: "01012345678",
    governorateId: 4,
    address: "شارع الجمهورية",
    notes: "اتصل قبل الوصول",
    items: [
      { productId: 11, variantId: 7, quantity: 2 },
      { productId: 12, quantity: 1 },
      { productId: 13, variantId: null, quantity: 3 },
    ],
  });
  assert.deepEqual(payload, {
    idempotency_key: "attempt-uuid-1",
    recipient_name: "Guest Buyer",
    phone: "01012345678",
    governorate_id: 4,
    address: "شارع الجمهورية",
    notes: "اتصل قبل الوصول",
    items: [
      { product_id: 11, variant_id: 7, quantity: 2 },
      { product_id: 12, variant_id: null, quantity: 1 },
      { product_id: 13, variant_id: null, quantity: 3 },
    ],
  });
});

const guestApiOrder = (over = {}) => ({
  id: 21, number: "HS-GUEST-1", status: "PLACED", stock_state: "NONE", is_wholesale: false,
  items: [{ id: 1, product: 11, variant: 7, sku_snapshot: "HZ-0011-BLK", name_snapshot: "Charger", variant_name_snapshot: "أسود", quantity: 2, unit_price: "120.00", line_total: "240.00" }],
  delivery_method: "DELIVERY", recipient_name: "Guest Buyer", phone: "01012345678",
  governorate_name: "الدقهلية", street: "شارع الجمهورية",
  subtotal: "240.00", shipping_fee: "0.00", total: "240.00", customer_notes: "",
  created_at: "2026-12-12T00:00:00Z", deposit_amount: "120.00", remaining_amount: "120.00",
  deposit_status: "PENDING", guest_lookup_token: "lookup-token-abc", shipping_fee_known: false,
  ...over,
});

test("guest order: server totals, lookup token, unknown shipping = TBD not zero", () => {
  const order = storeOrderFromApi(guestApiOrder(), "whatsapp");
  assert.equal(order.ref, "HS-GUEST-1");
  assert.equal(order.totalMinor, 24000); // server total, verbatim
  assert.equal(order.depositMinor, 12000); // server deposit split
  assert.equal(order.guestLookupToken, "lookup-token-abc");
  assert.equal(order.shippingFeeKnown, false);
  assert.equal(order.shippingMinor, null); // never present 0 as final fee
  assert.equal(order.lines[0].variantId, 7);
  assert.equal(order.lines[0].variantName, "أسود");
  const msg = buildWhatsAppMessage(order, "ar");
  assert.ok(msg.includes("HS-GUEST-1"));
  assert.ok(msg.includes("أسود"), "variant name in WhatsApp message");
  assert.ok(msg.includes("رسوم الشحن تُؤكد على واتساب"), "shipping TBD in WhatsApp message");
  assert.ok(!msg.includes("lookup-token-abc"), "lookup token never sent to WhatsApp");
});

test("known shipping fee is carried through as a real amount", () => {
  const order = storeOrderFromApi(guestApiOrder({ shipping_fee: "60.00", total: "300.00", shipping_fee_known: true }), "whatsapp");
  assert.equal(order.shippingMinor, 6000);
  assert.equal(order.shippingFeeKnown, true);
});

const apiProduct = (over = {}) => ({
  id: 11, name: "Charger", name_ar: "شاحن", slug: "charger", sku: "HZ-0011",
  category: 1, category_slug: "chargers", brand: 1, brand_name: "Anker",
  description: "", base_price: "100.00", compare_at_price: null,
  min_wholesale_qty: 30, status: "ACTIVE", is_featured: false,
  variants: [
    { id: 7, sku: "HZ-0011-BLK", name: "Black", name_ar: "أسود", price: "120.00" },
    { id: 8, sku: "HZ-0011-WHT", name: "White", price: "110.00", wholesale_price: "90.00" },
    { id: "bad", sku: "X", name: "Broken", price: "1.00" },
  ],
  images: [], specifications: [{ key: "Power", value: "25W" }],
  ...over,
});

test("variants are mapped (not dropped); wholesale stays null unless sent", () => {
  const p = mapApiProduct(apiProduct());
  assert.equal(p.variants.length, 2); // malformed variant skipped, not invented
  assert.deepEqual(p.variants[0], { id: 7, sku: "HZ-0011-BLK", name: "أسود", priceMinor: 12000, wholesalePriceMinor: null });
  assert.equal(p.variants[1].wholesalePriceMinor, 9000);
  assert.equal(p.wholesalePriceMinor, null);
});

test("catalog cache strips variant wholesale prices too", () => {
  const p = mapApiProduct(apiProduct({ wholesale_price: "80.00" }));
  const clean = stripForCache({ products: [p], categories: [] });
  assert.equal(clean.products[0].wholesalePriceMinor, null);
  assert.ok(clean.products[0].variants.every((v) => v.wholesalePriceMinor === null));
  assert.equal(clean.products[0].variants[0].priceMinor, 12000); // retail kept
});

test("search finds SKU (exact, hyphenless), variant name/SKU, and specs", () => {
  const p = mapApiProduct(apiProduct());
  const other = mapApiProduct(apiProduct({ id: 12, slug: "cable", sku: "HZ-0012", name: "Cable", name_ar: "كابل", variants: [], specifications: [] }));
  const cats = [{ slug: "chargers", name: { ar: "شواحن", en: "Chargers" }, image: "", blurb: { ar: "", en: "" } }];
  assert.equal(searchProducts([other, p], cats, "HZ-0011")[0].slug, "charger");
  assert.equal(searchProducts([other, p], cats, "hz0011")[0].slug, "charger");
  assert.ok(searchProducts([p], cats, "أسود").length > 0, "variant name");
  assert.ok(searchProducts([p], cats, "HZ-0011-BLK").length > 0, "variant SKU");
  assert.ok(searchProducts([p], cats, "25W").length > 0, "spec value");
});

test("cart lines keep variant identity; invalid variant ids are dropped", () => {
  const lines = sanitizeCart([
    { slug: "charger", qty: 1, mode: "retail", variantId: 7 },
    { slug: "charger", qty: 2, mode: "retail", variantId: 8 },
    { slug: "charger", qty: 1, mode: "retail", variantId: 7 },
    { slug: "charger", qty: 1, mode: "retail", variantId: "7" },
    { slug: "charger", qty: 1, mode: "retail", variantId: -3 },
  ], () => null);
  assert.equal(lines.length, 3);
  assert.equal(lines.find((l) => l.variantId === 7).qty, 2);
  assert.equal(lines.find((l) => l.variantId === 8).qty, 2);
  assert.equal(lines.find((l) => l.variantId === undefined).qty, 2);
});

test("cart totals price variant lines from the variant price", () => {
  const p = mapApiProduct(apiProduct());
  const totals = cartTotals([
    { slug: p.slug, product: p, qty: 2, mode: "retail", variantId: 7 },
    { slug: p.slug, product: p, qty: 1, mode: "retail" },
  ], false);
  assert.equal(totals.lines[0].unitMinor, 12000);
  assert.equal(totals.lines[0].variantName, "أسود");
  assert.equal(totals.subtotalMinor, 12000 * 2 + 10000);
});

test("getMe failure: only 401/403 is anonymous; network/5xx is unknown", () => {
  assert.equal(authFailureStatus(401), "anonymous");
  assert.equal(authFailureStatus(403), "anonymous");
  assert.equal(authFailureStatus(500), "unknown");
  assert.equal(authFailureStatus(429), "unknown");
  assert.equal(authFailureStatus(null), "unknown"); // network/timeout
  assert.equal(protectedRouteDecision("unknown"), "unknown"); // retry gate, not login bounce
});

test("status codes map to localized labels, never raw codes", () => {
  assert.equal(orderStatusLabelKey("PLACED"), "shop.orderStatusPlaced");
  assert.equal(orderStatusLabelKey("shipped"), "shop.orderStatusShipped");
  assert.equal(orderStatusLabelKey("SOMETHING_NEW"), "shop.orderStatusUnknown");
  assert.equal(depositStatusLabelKey("EVIDENCE_SUBMITTED"), "shop.depositStatusEvidenceSubmitted");
  assert.equal(depositStatusLabelKey(null), "shop.orderStatusUnknown");
  // Every label key exists in both locales, with Arabic actually Arabic.
  const ar = JSON.parse(readFileSync(new URL("../src/i18n/locales/ar.json", import.meta.url), "utf8"));
  const en = JSON.parse(readFileSync(new URL("../src/i18n/locales/en.json", import.meta.url), "utf8"));
  for (const key of ["orderStatusPlaced", "orderStatusUnknown", "depositStatusPending", "depositStatusEvidenceSubmitted", "authUnknown", "serverTotalDiffers", "orderNotSavedRetry", "demoOrderNote", "shippingFeeUnknown", "guestLookupToken", "variant"]) {
    assert.ok(ar.shop[key], `ar shop.${key}`);
    assert.ok(en.shop[key], `en shop.${key}`);
    assert.match(ar.shop[key], /[؀-ۿ]/, `ar shop.${key} is Arabic`);
  }
});
