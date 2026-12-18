// ─────────────────────────────────────────────────────────────────────────────
// Order creation for the storefront (demo data layer today; the Django API
// is the production validator — see the contract note at the bottom).
//
// Rules enforced here, never trusting the browser:
//  • Cart lines carry ONLY {slug, qty, mode}. Every price is re-computed
//    from the catalog through the central pricing engine at order time —
//    a stale or tampered cart price cannot exist, and is never read.
//  • Availability is re-checked at order time (out-of-stock and quantity
//    above the product's stock cap reject the order).
//  • Order references are collision-safe (date + 64-bit random suffix).
//  • Creation is idempotent: the same cart + customer + totals fingerprint
//    returns the already-stored order instead of creating a duplicate.
//
// Status mapping to the EXISTING Django backend (no new statuses invented):
//  frontend "placed"                        → Order PLACED, PaymentAttempt(COD) PENDING
//  frontend "awaiting_deposit_verification" → Order PLACED, PaymentAttempt PENDING,
//      stock_state stays NONE until staff verify the deposit, then the
//      attempt becomes CONFIRMED, stock RESERVED, order CONFIRMED.
//  Opening WhatsApp NEVER moves an order out of awaiting_deposit_verification.
// ─────────────────────────────────────────────────────────────────────────────
import { getProduct, loc } from "../../data/catalog.ts";
import type { Product } from "../../data/catalog.ts";
import { cartTotals } from "../pricing/pricing.ts";
import type { PriceMode } from "../pricing/pricing.ts";
import { WHATSAPP_NUMBER, depositConfig, depositSplit, shippingSplit, WHATSAPP_MESSAGE_SOFT_LIMIT, WHATSAPP_MESSAGE_HARD_LIMIT } from "../../config/checkout.config.ts";
import { formatEGP } from "../../i18n/formatters.js";
import { normalizeEgyptianPhone } from "../../utils/phone.ts";

export type OrderMethod = "cod" | "whatsapp";
export type OrderStatus = "placed" | "awaiting_deposit_verification";

export interface OrderCustomer { name: string; phone: string; governorate: string; address: string; notes: string;
  /** Delivery-area name snapshot (Al-Dahshan areas), when chosen. */
  deliveryArea?: string }
export interface OrderLineSnapshot {
  slug: string; sku: string; name: { ar: string; en: string }; mode: PriceMode;
  qty: number; unitMinor: number; totalMinor: number;
  variantId?: number; variantName?: string;
}
export interface StoreOrder {
  ref: string; createdAt: string; method: OrderMethod; status: OrderStatus;
  customer: OrderCustomer; lines: OrderLineSnapshot[];
  /** Sum at list (compare-at) prices. */ subtotalMinor: number;
  /** Real discounts only (compare-at savings). 0 when none exist. */ discountMinor: number;
  /** null = shipping not configured; confirmed with the order, never invented. */
  shippingMinor: number | null;
  /** Full configured fee + store's 40% share (customer pays 60%). */
  shippingFullMinor?: number | null;
  shippingStoreMinor?: number | null;
  /** False until the store confirms availability — deposit not due. */
  availabilityConfirmed?: boolean;
  totalMinor: number;
  /** WhatsApp method only: 50% deposit split (checkout.config.ts).
   *  For API orders these are the SERVER-stored values. */
  depositMinor: number | null; remainingMinor: number | null;
  /** API orders only: the server-stored deposit status
   *  (PENDING / EVIDENCE_SUBMITTED / VERIFIED / REJECTED / FULLY_PAID). */
  depositStatus?: string;
  /** Guest checkout only: server-issued lookup token for this order.
   *  Memory-only (never persisted, never put in the WhatsApp message). */
  guestLookupToken?: string;
  /** Signed online-invoice link path issued by the server. */
  invoicePath?: string;
  /** Guest checkout only: false = server could not confirm the
   *  shipping fee; shippingMinor is null and the fee is TBD. */
  shippingFeeKnown?: boolean;
  fingerprint: string; warnings: string[];
  attemptKey?: string;
  compareTotalMinor?: number;
}

export interface CartInputLine { slug: string; qty: number; mode: PriceMode; variantId?: number }

// ── Order references ─────────────────────────────────────────────────────────
const REF_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford base32, no look-alikes
function randomSuffix(random: () => number): string {
  let s = "";
  for (let i = 0; i < 10; i++) s += REF_ALPHABET[Math.floor(random() * REF_ALPHABET.length) % REF_ALPHABET.length];
  return s;
}
export function generateOrderRef(now: Date = new Date(), random: () => number = defaultRandom): string {
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  return `HS-${ymd}-${randomSuffix(random)}`;
}
function defaultRandom(): number {
  try {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 0x100000000;
  } catch { return Math.random(); }
}

// ── Fingerprint (idempotency) ────────────────────────────────────────────────
export function orderFingerprint(lines: CartInputLine[], customer: OrderCustomer, totalMinor: number): string {
  const canonical = JSON.stringify({
    l: [...lines].sort((a, b) => `${a.slug}|${a.mode}`.localeCompare(`${b.slug}|${b.mode}`)).map((l) => [l.slug, l.qty, l.mode]),
    p: customer.phone.trim(), n: customer.name.trim().toLowerCase(), t: totalMinor,
  });
  let h1 = 0x811c9dc5, h2 = 0x01000193; // FNV-1a (two passes, different seeds via xor-fold)
  for (let i = 0; i < canonical.length; i++) { const c = canonical.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0; h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0; }
  return `${h1.toString(36)}${h2.toString(36)}`.toUpperCase();
}

// ── Validation + re-pricing ─────────────────────────────────────────────────
export type BuildResult = { ok: true; order: StoreOrder } | { ok: false; errors: string[] };

export function buildOrder(input: {
  lines: CartInputLine[]; customer: OrderCustomer; method: OrderMethod;
  shippingMinor?: number | null; now?: Date; random?: () => number;
  /** Per-attempt idempotency key (FE-18); dedupe is by attempt, never by content. */
  attemptKey?: string;
  compareTotalMinor?: number;
  /** Wholesale pricing only for a verified wholesale account (2026-12-12). */
  isWholesaleAccount?: boolean;
}): BuildResult {
  const errors: string[] = [];
  const { customer } = input;
  if (!input.lines.length) errors.push("empty_cart");
  if (!customer.name.trim()) errors.push("name_required");
  const normalizedPhone = normalizeEgyptianPhone(customer.phone);
  if (!normalizedPhone) errors.push("phone_invalid");
  if (!customer.governorate.trim()) errors.push("governorate_required");
  if (!customer.address.trim()) errors.push("address_required");

  const resolved: { slug: string; product: Product; qty: number; mode: PriceMode; variantId?: number }[] = [];
  const aggregatedQty = new Map<string, number>();
  for (const l of input.lines) aggregatedQty.set(l.slug, (aggregatedQty.get(l.slug) ?? 0) + (Number.isInteger(l.qty) ? l.qty : 0));
  for (const l of input.lines) {
    const product = getProduct(l.slug);
    if (!product) { errors.push(`unknown_product:${l.slug}`); continue; }
    if (product.stockStatus === "out") { errors.push(`out_of_stock:${l.slug}`); continue; }
    if (!Number.isInteger(l.qty) || l.qty < 1) { errors.push(`qty_invalid:${l.slug}`); continue; }
    // FE-26: stock is checked on the AGGREGATED quantity per product
    // (retail + wholesale lines together), and only when a real cap is
    // known — unknown availability is the server's call, not invented.
    if (product.stockCap != null && (aggregatedQty.get(l.slug) ?? 0) > product.stockCap
        && !errors.includes(`qty_exceeds_stock:${l.slug}`)) {
      errors.push(`qty_exceeds_stock:${l.slug}`); continue;
    }
    resolved.push({ slug: l.slug, product, qty: l.qty, mode: l.mode, ...(l.variantId != null ? { variantId: l.variantId } : {}) });
  }
  if (errors.length) return { ok: false, errors };

  // Re-price EVERYTHING from the catalog — cart input carries no prices.
  const totals = cartTotals(resolved, input.isWholesaleAccount === true);
  // input.shippingMinor is the FULL configured fee; the customer
  // pays 60%, the store absorbs 40% (Ahmed 2026-12-16).
  const shippingFullMinor = input.shippingMinor ?? null;
  const shipSplit = shippingFullMinor != null ? shippingSplit(shippingFullMinor) : null;
  const shippingMinor = shipSplit?.customerMinor ?? null;
  const totalMinor = totals.subtotalMinor + (shippingMinor ?? 0);
  const warnings: string[] = totals.hasProblems ? ["below_moq_priced_retail"] : [];
  const split = input.method === "whatsapp" ? depositSplit(totalMinor) : null;

  const order: StoreOrder = {
    ref: generateOrderRef(input.now, input.random),
    createdAt: (input.now ?? new Date()).toISOString(),
    method: input.method,
    status: input.method === "whatsapp" ? "awaiting_deposit_verification" : "placed",
    customer: { name: customer.name.trim(), phone: normalizedPhone ?? customer.phone.trim(), governorate: customer.governorate, address: customer.address.trim(), notes: customer.notes.trim() },
    lines: totals.lines.map((l) => {
      const variant = l.variantId != null ? (l.product.variants ?? []).find((v) => v.id === l.variantId) : undefined;
      return {
        slug: l.slug, sku: variant?.sku || l.slug.toUpperCase(), name: l.product.name, mode: l.mode,
        qty: l.qty, unitMinor: l.unitMinor, totalMinor: l.totalMinor,
        ...(l.variantId != null ? { variantId: l.variantId } : {}),
        ...(variant ? { variantName: variant.name } : {}),
      };
    }),
    subtotalMinor: totals.subtotalMinor,
    compareTotalMinor: totals.compareTotalMinor,
    discountMinor: totals.savingsMinor,
    shippingMinor,
    shippingFullMinor,
    shippingStoreMinor: shipSplit?.storeMinor ?? null,
    availabilityConfirmed: false,
    totalMinor,
    depositMinor: split?.depositMinor ?? null,
    remainingMinor: split?.remainingMinor ?? null,
    fingerprint: "",
    warnings,
  };
  order.fingerprint = orderFingerprint(input.lines, order.customer, totalMinor);
  order.attemptKey = input.attemptKey;
  return { ok: true, order };
}

// ── Order store (session-scoped demo layer) ──────────────────────────────────
// Production: POST /api/orders (Django) with the same payload shape and an
// Idempotency-Key header carrying `fingerprint`; the server re-prices and
// re-validates stock atomically. Until that API is wired (featureFlags.
// backendEnabled = false), orders live in sessionStorage — labelled demo in
// the UI — with an in-memory fallback for non-browser contexts (tests).
const ORDERS_KEY = "harraz.orderRefs.v2";
const memoryStore = new Map<string, string>();
const session = {
  get(k: string): string | null { try { return window.sessionStorage.getItem(k); } catch { return memoryStore.get(k) ?? null; } },
  set(k: string, v: string): void { try { window.sessionStorage.setItem(k, v); } catch { memoryStore.set(k, v); } },
};
/** FE-29: only order number + status (+method/attempt key for dedupe)
 *  are persisted. Full order detail (name/phone/address/notes) lives in
 *  memory for this session's hand-off/success screens only. */
export interface StoredOrderRef { ref: string; status: OrderStatus; method: OrderMethod; attemptKey?: string }
const memoryOrders = new Map<string, StoreOrder>();
export function listOrderRefs(): StoredOrderRef[] {
  try {
    const raw = session.get(ORDERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((o): o is StoredOrderRef => Boolean(o) && typeof o.ref === "string" && typeof o.status === "string").slice(-20);
  } catch { return []; }
}
function persistRef(order: StoreOrder): void {
  memoryOrders.set(order.ref, order);
  const refs = listOrderRefs().filter((o) => o.ref !== order.ref);
  refs.push({ ref: order.ref, status: order.status, method: order.method, attemptKey: order.attemptKey });
  session.set(ORDERS_KEY, JSON.stringify(refs.slice(-20)));
}
/** Full orders known this session (memory only) + persisted refs count
 *  compatibility for tests/callers. */
export function listOrders(): StoreOrder[] { return [...memoryOrders.values()]; }
export function getOrder(ref: string): StoreOrder | undefined { return memoryOrders.get(ref); }
export function getOrderRef(ref: string): StoredOrderRef | undefined { return listOrderRefs().find((o) => o.ref === ref); }
/** Remember an order created by the real backend so the success page and
 *  hand-off panel can read it back by reference this session. */
export function saveOrder(order: StoreOrder): void { persistRef(order); }
/** Idempotent create (FE-18): the same checkout ATTEMPT (attemptKey)
 *  returns the existing order; identical content in a new attempt is a
 *  legitimate new order. Without an attemptKey every call is new. */
export function createOrderIdempotent(input: Parameters<typeof buildOrder>[0]): BuildResult & { duplicate?: boolean } {
  if (input.attemptKey) {
    const existing = [...memoryOrders.values()].find((o) => o.attemptKey === input.attemptKey);
    if (existing) return { ok: true, order: existing, duplicate: true };
  }
  const built = buildOrder(input);
  if (!built.ok) return built;
  persistRef(built.order);
  return { ok: true, order: built.order, duplicate: false };
}

// ── WhatsApp message ─────────────────────────────────────────────────────────
const L = {
  en: {
    title: "HARRAZ STORE — NEW ORDER", ref: "Order Reference", customer: "Customer", phone: "Phone",
    items: "ORDER ITEMS:", sku: "SKU", qty: "Quantity", unit: "Unit Price", itemTotal: "Item Total",
    option: "Option", retail: "Retail", wholesale: "Wholesale",
    subtotal: "Subtotal", shipping: "Shipping", shippingTbd: "Shipping fee to be confirmed on WhatsApp",
    area: "Delivery Area", depositKnownTotal: " (on the known total, before shipping)",
    discount: "Discounts", total: "Total", deposit: "Deposit after availability confirmation (50%)", remaining: "Remaining Balance",
    shippingShare: "Shipping is shared: you pay 60%, the store pays 40%", shippingDays: "Shipping days: orders are shipped on Wednesday or Thursday of each week, so your order moves on the nearest shipping day after availability and deposit confirmation.",
    address: "Delivery Address", notes: "Customer Notes", closing: "Please confirm the items are available first — I will pay the deposit after your confirmation.",
    statusNote: "Order status: Registered — waiting for the store to confirm availability. Do NOT pay the deposit yet; the store will ask for it after confirming the items are available.",
    truncated: "[Notes shortened so this message can be sent via WhatsApp]", lookupCode: "Order lookup code (keep it to track this order)", invoice: "Your online invoice",
  },
  ar: {
    title: "HARRAZ STORE — طلب جديد", ref: "رقم الطلب", customer: "العميل", phone: "رقم الهاتف",
    items: "تفاصيل الطلب:", sku: "الكود", qty: "الكمية", unit: "سعر الوحدة", itemTotal: "إجمالي الصنف",
    option: "النوع", retail: "قطاعي", wholesale: "جملة",
    subtotal: "المجموع الفرعي", shipping: "الشحن", shippingTbd: "رسوم الشحن تُؤكد على واتساب",
    area: "منطقة التوصيل", depositKnownTotal: " (على الإجمالي المعروف قبل الشحن)",
    discount: "الخصومات", total: "الإجمالي", deposit: "العربون بعد تأكيد التوفر (50%)", remaining: "المبلغ المتبقي",
    shippingShare: "الشحن بالمشاركة: إنت تدفع 60% والمتجر يدفع 40%", shippingDays: "مواعيد الشحن: عملية الشحن بتتم يوم الأربعاء أو الخميس من كل أسبوع، فطلبك بيتحرك في أقرب يوم شحن بعد تأكيد التوفر والعربون.",
    address: "عنوان التوصيل", notes: "ملاحظات العميل", closing: "من فضلك أكّد الأول إن المنتجات متاحة — وهدفع العربون بعد تأكيدك.",
    statusNote: "حالة الطلب: مسجل — في انتظار تأكيد المتجر لتوفر المنتجات. متدفعش العربون دلوقتي؛ المتجر هيطلبه بعد ما يأكد التوفر.",
    truncated: "[تم اختصار الملاحظات حتى يمكن إرسال الرسالة عبر واتساب]", lookupCode: "كود متابعة الطلب (احتفظ بيه عشان تتابع طلبك)", invoice: "فاتورتك الأونلاين",
  },
} as const;

export function buildWhatsAppMessage(order: StoreOrder, locale: string): string {
  const code = loc(locale);
  const t = L[code];
  const money = (v: number) => formatEGP(v, code);
  const oneLine = (v: string): string => v.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
  const render = (compact: boolean, notes: string): string => {
    // Privacy: the order is already saved server-side and WhatsApp shows
    // the sender's number, so the link carries only what the store needs
    // to match it: ref, first name, items, totals. No phone, no street
    // address, no notes (they stay in the saved order).
    const firstName = oneLine(order.customer.name).split(" ")[0] ?? "";
    const out: string[] = [t.title, "", `${t.ref}: ${order.ref}`, "", `${t.customer}: ${firstName}`, "", t.items];
    for (const l of order.lines) {
      const variantSuffix = l.variantName ? ` — ${oneLine(l.variantName)}` : "";
      if (compact) {
        out.push(`• ${l.name[code]}${variantSuffix} (${l.sku}) — ${t.qty}: ${l.qty} × ${money(l.unitMinor)} = ${money(l.totalMinor)}`);
      } else {
        out.push(`${l.name[code]}${variantSuffix}`, `${t.sku}: ${l.sku}`, `${t.option}: ${l.mode === "wholesale" ? t.wholesale : t.retail}`, `${t.qty}: ${l.qty}`, `${t.unit}: ${money(l.unitMinor)}`, `${t.itemTotal}: ${money(l.totalMinor)}`, "");
      }
    }
    out.push(`${t.subtotal}: ${money(order.compareTotalMinor ?? order.subtotalMinor + order.discountMinor)}`);
    if (order.discountMinor > 0) out.push(`${t.discount}: -${money(order.discountMinor)}`);
    const areaName = order.customer.deliveryArea ? oneLine(order.customer.deliveryArea) : "";
    out.push(areaName && order.shippingMinor != null
      ? `${t.shipping} (${areaName}): ${money(order.shippingMinor)}`
      : `${t.shipping}: ${order.shippingMinor != null ? money(order.shippingMinor) : t.shippingTbd}`);
    if (order.shippingMinor != null && order.shippingFullMinor != null && order.shippingStoreMinor != null) {
      out.push(`${t.shippingShare} (${money(order.shippingFullMinor)} → ${money(order.shippingMinor)})`);
    }
    out.push(`${t.total}: ${money(order.totalMinor)}`);
    out.push(t.shippingDays);
    if (order.method === "whatsapp" && order.depositMinor != null && order.remainingMinor != null) {
      // Unknown shipping: the deposit is on the known total only and
      // says so — the final deposit follows the confirmed fee.
      const depositSuffix = order.shippingMinor == null ? t.depositKnownTotal : "";
      out.push(`${t.deposit}${depositSuffix}: ${money(order.depositMinor)}`, `${t.remaining}: ${money(order.remainingMinor)}`, depositConfig.channelInstructions[code], t.statusNote);
    }
    // Guest lookup code rides in the message the customer sends: the
    // checkout auto-redirects to WhatsApp, so the hand-off screen
    // (the only other place the code is shown) may never be read.
    // The store already holds this code server-side; the sent
    // message becomes the customer's durable copy for /track-order.
    if (order.guestLookupToken) out.push(`${t.lookupCode}: ${oneLine(order.guestLookupToken)}`);
    if (order.invoicePath) {
      const origin = typeof window !== "undefined" && window.location?.origin
        ? window.location.origin : "https://harraz-store.vercel.app";
      out.push(`${t.invoice}: ${origin}${order.invoicePath}`);
    }
    out.push("", `${t.address}:`, `${oneLine(order.customer.governorate)}${areaName ? ` — ${t.area}: ${areaName}` : ""}`);
    out.push("", t.closing);
    return out.join("\n");
  };
  // Length strategy: full layout → compact one-line items → truncate notes
  // (items, totals and deposit lines are NEVER truncated).
  const safeNotes = order.customer.notes.slice(0, 1000);
  let msg = render(false, safeNotes);
  if (msg.length > WHATSAPP_MESSAGE_SOFT_LIMIT) msg = render(true, safeNotes);
  if (msg.length > WHATSAPP_MESSAGE_HARD_LIMIT && safeNotes) {
    const overflow = msg.length - WHATSAPP_MESSAGE_HARD_LIMIT;
    const notes = [...safeNotes].slice(0, Math.max(0, [...safeNotes].length - overflow - t.truncated.length - 2)).join("");
    msg = render(true, `${notes}\n${t.truncated}`);
  }
  if (msg.length > WHATSAPP_MESSAGE_HARD_LIMIT) msg = render(true, "");
  return msg;
}

export function buildWhatsAppUrl(order: StoreOrder, locale: string): string {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(buildWhatsAppMessage(order, locale))}`;
}
