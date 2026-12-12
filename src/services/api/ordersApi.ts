// Real order creation through the Django API (Phase 2).
// Flow (all server-validated — the backend is the trust boundary):
//   session (register → login, session cookie) → create address →
//   sync server cart → POST /checkout/ with an idempotency key.
// The server re-prices from its own catalog, re-checks stock and
// reserves it atomically, applies the owner-configured shipping rate
// for the address governorate (and REFUSES delivery checkout when no
// rate exists — that error is surfaced, never papered over), and
// returns the authoritative order (number, totals). Duplicate submits
// with the same idempotency key return the original order (200).
import { apiFetch, fetchAllPages } from "./client.ts";
import type { StoreOrder } from "../../domain/orders/orders.ts";
import { depositSplit } from "../../config/checkout.config.ts";
import { minorFromDecimal } from "./catalogApi.ts";

export interface ApiGovernorate { id: number; name: string; name_ar: string; cities: { id: number; name: string; name_ar: string }[] }
export interface ApiOrderItem { id: number; product: number; variant: number | null; sku_snapshot: string; name_snapshot: string; quantity: number; unit_price: string; line_total: string; is_wholesale?: boolean }
export interface ApiOrder {
  id: number; number: string; status: string; stock_state: string; is_wholesale: boolean;
  items: ApiOrderItem[]; delivery_method: string; recipient_name: string; phone: string;
  governorate_name: string; city_name?: string; street: string;
  subtotal: string; shipping_fee: string; total: string; customer_notes: string; created_at: string;
  // Server-stored deposit snapshot (deposit persistence phase): the
  // server computes and stores these at checkout — the frontend must
  // present THESE values, never its own split, for API orders.
  deposit_amount?: string; remaining_amount?: string; deposit_status?: string;
}

const minor = (d: string | number): number => minorFromDecimal(d) ?? 0;

// Auth (getMe/login/register/logout, ApiUser) lives in ./authApi.ts (Phase 6B).

export const getGovernorates = (): Promise<ApiGovernorate[]> => apiFetch<ApiGovernorate[]>("/shipping/governorates/");

/** Delivery address: governorate + detailed street ONLY — the city
 *  field was removed from checkout (2026-12-12); the backend accepts
 *  addresses without a city. cityId stays optional for legacy callers
 *  and is OMITTED from the payload when not provided. */
export async function createAddress(input: { recipientName: string; phone: string; governorateId: number; cityId?: number | null; street: string }): Promise<{ id: number }> {
  return apiFetch<{ id: number }>("/customers/addresses/", {
    method: "POST",
    body: JSON.stringify({
      recipient_name: input.recipientName, phone: input.phone,
      governorate: input.governorateId,
      ...(input.cityId != null ? { city: input.cityId } : {}),
      street: input.street, label: "Home",
    }),
  });
}

/** The signed-in customer's own orders (GET /orders/, all pages).
 *  Anonymous sessions get 401/403 from the backend — callers surface
 *  the login/register entry points, never fabricated orders. */
export const getMyOrders = (): Promise<ApiOrder[]> => fetchAllPages<ApiOrder>("/orders/");

interface ServerCartItem { id: number }
export async function syncServerCart(lines: { apiId: number; qty: number }[]): Promise<void> {
  const cart = await apiFetch<{ id: number; items: ServerCartItem[] }>("/cart/");
  for (const item of cart.items) {
    await apiFetch(`/cart/items/${encodeURIComponent(String(item.id))}/`, { method: "DELETE" });
  }
  // Aggregate duplicate product lines (retail + wholesale intent) into one
  // server line — quantity alone decides wholesale pricing server-side.
  const aggregated = new Map<number, number>();
  for (const l of lines) aggregated.set(l.apiId, (aggregated.get(l.apiId) ?? 0) + l.qty);
  for (const [apiId, qty] of aggregated) {
    await apiFetch("/cart/items/", { method: "POST", body: JSON.stringify({ product: apiId, quantity: qty }) });
  }
}

export type ApiPaymentMethod = "COD" | "WHATSAPP_DEPOSIT";
export const checkoutApi = (input: { idempotencyKey: string; addressId: number; notes: string; paymentMethod: ApiPaymentMethod }): Promise<ApiOrder> =>
  apiFetch<ApiOrder>("/checkout/", {
    method: "POST",
    body: JSON.stringify({ idempotency_key: input.idempotencyKey, delivery_method: "DELIVERY", address: input.addressId, customer_notes: input.notes, payment_method: input.paymentMethod }),
  });

/** Shipping rates for the pre-submit estimate (CT-06). Defensive shape:
 *  bare array or paginated envelope; fee/governorate field names vary. */
export interface ShippingRate { governorateId: number | null; feeMinor: number | null }
export async function getShippingRates(): Promise<ShippingRate[]> {
  const raw = await apiFetch<unknown>("/shipping/rates/");
  const list = Array.isArray(raw) ? raw : (raw as { results?: unknown[] })?.results;
  if (!Array.isArray(list)) return [];
  return list.map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const gov = o.governorate ?? o.governorate_id ?? (o.governorate_detail as Record<string, unknown> | undefined)?.id;
    const fee = o.fee ?? o.amount ?? o.shipping_fee ?? o.price ?? o.cost;
    return {
      governorateId: typeof gov === "number" ? gov : Number(gov) || null,
      feeMinor: typeof fee === "string" || typeof fee === "number" ? minorFromDecimal(fee) : null,
    };
  }).filter((r) => r.governorateId != null && r.feeMinor != null);
}

/** Guest order tracking (coordinated contract): POST /orders/track/
 *  {order_number, phone}. Response is sanitized to display fields only. */
export interface TrackedOrder {
  number: string; status: string; totalMinor: number | null;
  depositStatus: string | null; createdAt: string | null;
}
export async function trackOrder(orderNumber: string, phone: string): Promise<TrackedOrder> {
  const raw = await apiFetch<Record<string, unknown>>("/orders/track/", {
    method: "POST",
    body: JSON.stringify({ order_number: orderNumber.trim(), phone }),
  });
  const o = (raw?.order && typeof raw.order === "object" ? raw.order : raw) as Record<string, unknown>;
  const total = o.total ?? o.total_amount;
  return {
    number: String(o.number ?? o.order_number ?? orderNumber.trim()),
    status: String(o.status ?? ""),
    totalMinor: typeof total === "string" || typeof total === "number" ? minorFromDecimal(total) : null,
    depositStatus: typeof o.deposit_status === "string" ? o.deposit_status : null,
    createdAt: typeof o.created_at === "string" ? o.created_at : null,
  };
}

/** Convert the authoritative server order into the storefront order
 *  shape so the WhatsApp message is built from SERVER numbers
 *  (real shipping fee included) — never from browser arithmetic. */
export function storeOrderFromApi(o: ApiOrder, method: "cod" | "whatsapp"): StoreOrder {
  const totalMinor = minor(o.total);
  // Prefer the SERVER-stored deposit split (authoritative since the
  // deposit-persistence phase). depositSplit is only a fallback for
  // talking to a pre-migration backend, and for demo/local mode.
  const serverSplit = o.deposit_amount != null && o.remaining_amount != null
    ? { depositMinor: minor(o.deposit_amount), remainingMinor: minor(o.remaining_amount) }
    : null;
  const split = method === "whatsapp" ? (serverSplit ?? depositSplit(totalMinor)) : null;
  return {
    ref: o.number,
    createdAt: o.created_at,
    method,
    status: method === "whatsapp" ? "awaiting_deposit_verification" : "placed",
    customer: { name: o.recipient_name, phone: o.phone, governorate: o.governorate_name, address: o.city_name ? `${o.city_name} — ${o.street}` : o.street, notes: o.customer_notes },
    lines: o.items.map((i) => ({
      slug: i.sku_snapshot.toLowerCase(), sku: i.sku_snapshot, name: { ar: i.name_snapshot, en: i.name_snapshot },
      mode: (i.is_wholesale ?? o.is_wholesale) ? "wholesale" : "retail", qty: i.quantity,
      unitMinor: minor(i.unit_price), totalMinor: minor(i.line_total),
    })),
    subtotalMinor: minor(o.subtotal), // server subtotal (pre-shipping); total = subtotal + shipping_fee
    discountMinor: 0, // the public order contract carries no compare-at discount field
    shippingMinor: minor(o.shipping_fee),
    totalMinor,
    depositMinor: split?.depositMinor ?? null,
    remainingMinor: split?.remainingMinor ?? null,
    depositStatus: o.deposit_status,
    fingerprint: "",
    warnings: [],
  };
}
