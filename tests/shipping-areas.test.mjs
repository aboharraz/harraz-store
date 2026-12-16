// Al-Dahshan delivery areas (2026-12-13): Arabic area search,
// checkout payload carries the area id only (never a fee), WhatsApp
// message carries area name + fee, unknown shipping is labelled
// «رسوم الشحن تُؤكد على واتساب» with deposit on the known total.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  normalizeArabicSearch, filterDeliveryAreas,
} from "../src/domain/shipping/areas.ts";
import { guestCheckoutPayload, storeOrderFromApi } from "../src/services/api/ordersApi.ts";
import { buildWhatsAppMessage } from "../src/domain/orders/orders.ts";
import { depositPreview } from "../src/config/checkout.config.ts";

const AREAS = [
  { id: 1, nameAr: "جديلة", feeMinor: 3000 },
  { id: 2, nameAr: "دكرنس", feeMinor: 18000 },
  { id: 3, nameAr: "نبروه", feeMinor: 1500, note: "سعر خاص" },
  { id: 4, nameAr: "القرى المجاورة لنبروه", feeMinor: 3000, note: "سعر خاص" },
  { id: 5, nameAr: "مساكن جديلة", feeMinor: 3000 },
];

test("Arabic search normalizes ة/ه, ى/ي, hamza and diacritics", () => {
  assert.equal(normalizeArabicSearch("جديلة"), normalizeArabicSearch("جديله"));
  assert.equal(normalizeArabicSearch("نبروه"), normalizeArabicSearch("نبروة"));
  assert.deepEqual(
    filterDeliveryAreas(AREAS, "جديله").map((a) => a.nameAr),
    ["جديلة", "مساكن جديلة"]); // prefix match ranks first
  assert.deepEqual(
    filterDeliveryAreas(AREAS, "نبروه").map((a) => a.nameAr),
    ["نبروه", "القرى المجاورة لنبروه"]);
  assert.equal(filterDeliveryAreas(AREAS, "").length, AREAS.length);
  assert.equal(filterDeliveryAreas(AREAS, "القاهرة").length, 0);
});

test("guest payload carries delivery_area_id only, never a fee", () => {
  const payload = guestCheckoutPayload({
    idempotencyKey: "k1", recipientName: "Buyer", phone: "01012345678",
    governorateId: 4, deliveryAreaId: 1, address: "شارع", notes: "",
    items: [{ productId: 11, variantId: null, quantity: 1 }],
  });
  assert.equal(payload.delivery_area_id, 1);
  assert.ok(!("shipping_fee" in payload) && !("fee" in payload)
    && !("total" in payload));
  const noArea = guestCheckoutPayload({
    idempotencyKey: "k2", recipientName: "Buyer", phone: "01012345678",
    governorateId: 1, address: "شارع", notes: "",
    items: [{ productId: 11, variantId: null, quantity: 1 }],
  });
  assert.ok(!("delivery_area_id" in noArea));
});

const apiOrder = (over = {}) => ({
  id: 31, number: "HZ-00000031", status: "PLACED", stock_state: "NONE",
  is_wholesale: false,
  items: [{ id: 1, product: 11, variant: null, sku_snapshot: "HZ-0011",
    name_snapshot: "Charger", quantity: 1, unit_price: "200.00",
    line_total: "200.00" }],
  delivery_method: "DELIVERY", recipient_name: "Buyer",
  phone: "01012345678", governorate_name: "Dakahlia", street: "شارع",
  subtotal: "200.00", shipping_fee: "30.00", total: "230.00",
  customer_notes: "", created_at: "2026-12-13T00:00:00Z",
  deposit_amount: "115.00", remaining_amount: "115.00",
  deposit_status: "PENDING", shipping_fee_known: true,
  delivery_area: 1, delivery_area_name: "جديلة",
  ...over,
});

test("جديلة order: WhatsApp carries area name + fee, deposit half of 230", () => {
  const order = storeOrderFromApi(apiOrder(), "whatsapp");
  assert.equal(order.customer.deliveryArea, "جديلة");
  assert.equal(order.shippingMinor, 3000);
  assert.equal(order.totalMinor, 23000);
  assert.equal(order.depositMinor, 11500);
  const msg = buildWhatsAppMessage(order, "ar");
  assert.ok(msg.includes("منطقة التوصيل: جديلة"), msg);
  assert.ok(msg.includes("الشحن (جديلة)"), msg);
});

test("نبروه special fee 15 flows through server figures", () => {
  const order = storeOrderFromApi(apiOrder({
    shipping_fee: "15.00", total: "215.00", deposit_amount: "107.50",
    remaining_amount: "107.50", delivery_area_name: "نبروه",
  }), "whatsapp");
  assert.equal(order.shippingMinor, 1500);
  assert.equal(order.depositMinor, 10750);
  const msg = buildWhatsAppMessage(order, "ar");
  assert.ok(msg.includes("منطقة التوصيل: نبروه"), msg);
});

test("other governorate: unknown label + deposit on known total", () => {
  const order = storeOrderFromApi(apiOrder({
    governorate_name: "Cairo", shipping_fee: "0.00", total: "200.00",
    deposit_amount: "100.00", remaining_amount: "100.00",
    shipping_fee_known: false, delivery_area: null,
    delivery_area_name: "",
  }), "whatsapp");
  assert.equal(order.shippingMinor, null);
  const msg = buildWhatsAppMessage(order, "ar");
  assert.ok(msg.includes("رسوم الشحن تُؤكد على واتساب"), msg);
  assert.ok(msg.includes("على الإجمالي المعروف قبل الشحن"), msg);
});

test("preview: area fee included in total + 50% deposit before confirm", () => {
  // Shipping shared 40/60: only the customer's 60% enters total.
  const gadila = depositPreview(20000, 3000);
  assert.equal(gadila.shippingMinor, 1800);
  assert.equal(gadila.shippingStoreMinor, 1200);
  assert.equal(gadila.totalMinor, 21800);
  assert.equal(gadila.depositMinor, 10900);
  const dekernes = depositPreview(20000, 18000);
  assert.equal(dekernes.totalMinor, 30800);
  assert.equal(dekernes.depositMinor, 15400);
  const unknown = depositPreview(20000, null);
  assert.equal(unknown.shippingMinor, null);
  assert.equal(unknown.depositMinor, 10000); // known total only
});

test("checkout + admin shipping wire the area selector/editor", () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const checkout = read("../src/pages/store/CheckoutPage.tsx");
  assert.ok(checkout.includes("getDeliveryAreas"));
  assert.ok(checkout.includes("filterDeliveryAreas"));
  assert.ok(checkout.includes("deliveryAreaId: selectedArea?.id"));
  assert.ok(checkout.includes("shop.shippingUnknownWhatsapp"));
  const admin = read("../src/pages/admin/AdminShippingPage.jsx");
  assert.ok(admin.includes("listDeliveryAreas"));
  assert.ok(admin.includes("patchDeliveryArea"));
  assert.ok(admin.includes("createDeliveryArea"));
  assert.ok(admin.includes("shop.specialPrice"));
  const ar = JSON.parse(read("../src/i18n/locales/ar.json"));
  const en = JSON.parse(read("../src/i18n/locales/en.json"));
  for (const key of ["deliveryArea", "deliveryAreaRequired",
    "shippingUnknownWhatsapp", "depositKnownTotal", "specialPrice"]) {
    assert.ok(ar.shop[key] && en.shop[key], `shop.${key} both locales`);
  }
  assert.equal(ar.shop.shippingUnknownWhatsapp,
    "رسوم الشحن تُؤكد على واتساب");
});
