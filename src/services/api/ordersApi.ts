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
import type { DeliveryAreaOption } from "../../domain/shipping/areas.ts";

export interface ApiGovernorate { id: number; name: string; name_ar: string; cities: { id: number; name: string; name_ar: string }[] }
export interface ApiOrderItem { id: number; product: number; variant: number | null; sku_snapshot: string; name_snapshot: string; quantity: number; unit_price: string; line_total: string; is_wholesale?: boolean; variant_name_snapshot?: string | null; variant_name?: string | null }
export interface ApiOrder {
  id: number; number: string; status: string; stock_state: string; is_wholesale: boolean;
  items: ApiOrderItem[]; delivery_method: string; recipient_name: string; phone: string;
  governorate_name: string; city_name?: string; street: string;
  subtotal: string; shipping_fee: string; shipping_store_share?: string;
  availability_confirmed?: boolean; deposit_due_now?: boolean;
  total: string; customer_notes: string; created_at: string;
  // Server-stored deposit snapshot (deposit persistence phase): the
  // server computes and stores these at checkout — the frontend must
  // present THESE values, never its own split, for API orders.
  deposit_amount?: string; remaining_amount?: string; deposit_status?: string;
  // Guest checkout (2026-12-12 contract): a lookup token for the
  // guest's own order, and whether the server could confirm the
  // shipping fee for the chosen governorate.
  guest_lookup_token?: string; shipping_fee_known?: boolean;
  // Delivery-area snapshot (Al-Dahshan areas): name copied by the
  // server at checkout; fee is shipping_fee above.
  delivery_area?: number | null; delivery_area_name?: string;
  // Online buyer invoice signed link path (2026-12-18).
  invoice_path?: string;
}

const minor = (d: string | number): number => minorFromDecimal(d) ?? 0;

// Auth (getMe/login/register/logout, ApiUser) lives in ./authApi.ts (Phase 6B).

export const getGovernorates = (): Promise<ApiGovernorate[]> => apiFetch<ApiGovernorate[]>("/shipping/governorates/");

/** Active delivery areas for a governorate (Al-Dahshan areas for
 *  Dakahlia). Empty list = no per-area pricing there; the governorate
 *  rate (or honest unknown) applies instead. Fee is for preview —
 *  the server recomputes from the area id at checkout. */
export async function getDeliveryAreas(governorateId: number): Promise<DeliveryAreaOption[]> {
  const raw = await apiFetch<unknown>(`/shipping/areas/?governorate=${encodeURIComponent(String(governorateId))}`);
  const list = Array.isArray(raw) ? raw : (raw as { results?: unknown[] })?.results;
  if (!Array.isArray(list)) return [];
  const areas: DeliveryAreaOption[] = [];
  for (const r of list) {
    const o = (r ?? {}) as Record<string, unknown>;
    const id = typeof o.id === "number" ? o.id : Number(o.id);
    const nameAr = typeof o.name_ar === "string" ? o.name_ar : "";
    const feeMinor = typeof o.fee === "string" || typeof o.fee === "number"
      ? minorFromDecimal(o.fee) : null;
    if (!Number.isInteger(id) || !nameAr || feeMinor == null) continue;
    areas.push({ id, nameAr, feeMinor,
      ...(typeof o.note === "string" && o.note ? { note: o.note } : {}) });
  }
  return areas;
}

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
export async function syncServerCart(lines: { apiId: number; qty: number; variantId?: number }[]): Promise<void> {
  const cart = await apiFetch<{ id: number; items: ServerCartItem[] }>("/cart/");
  for (const item of cart.items) {
    await apiFetch(`/cart/items/${encodeURIComponent(String(item.id))}/`, { method: "DELETE" });
  }
  // Aggregate duplicate lines (retail + wholesale intent) into one
  // server line per product+variant — variants stay distinct lines.
  const aggregated = new Map<string, { apiId: number; variantId?: number; qty: number }>();
  for (const l of lines) {
    const key = `${l.apiId}|${l.variantId ?? ""}`;
    const prev = aggregated.get(key);
    aggregated.set(key, { apiId: l.apiId, variantId: l.variantId, qty: (prev?.qty ?? 0) + l.qty });
  }
  for (const { apiId, variantId, qty } of aggregated.values()) {
    await apiFetch("/cart/items/", {
      method: "POST",
      body: JSON.stringify({
        product: apiId, quantity: qty,
        // Send the variant under both conventional field names; the
        // serializer reads the one it declares and ignores the other.
        ...(variantId != null ? { variant: variantId, variant_id: variantId } : {}),
      }),
    });
  }
}

/** Guest checkout (2026-12-12 contract): a guest order is a REAL
 *  persisted server order, created in one atomic call — never a
 *  local/demo fallback. The server re-prices, checks stock, computes
 *  shipping + deposit, and returns the authoritative order plus a
 *  guest_lookup_token and shipping_fee_known. Same idempotency key
 *  on retry returns the original order. */
export interface GuestCheckoutInput {
  idempotencyKey: string; recipientName: string; phone: string;
  governorateId: number; address: string; notes: string;
  // Delivery area id ONLY — never a fee; the server reads the fee
  // from the area row (tampered client fees cannot exist).
  deliveryAreaId?: number | null;
  items: { productId: number; variantId?: number | null; quantity: number }[];
}
export function guestCheckoutPayload(input: GuestCheckoutInput): Record<string, unknown> {
  return {
    idempotency_key: input.idempotencyKey,
    recipient_name: input.recipientName,
    phone: input.phone,
    governorate_id: input.governorateId,
    ...(input.deliveryAreaId != null
      ? { delivery_area_id: input.deliveryAreaId } : {}),
    address: input.address,
    notes: input.notes,
    items: input.items.map((i) => ({
      product_id: i.productId,
      variant_id: i.variantId ?? null,
      quantity: i.quantity,
    })),
  };
}
export const guestCheckoutApi = (input: GuestCheckoutInput): Promise<ApiOrder> =>
  apiFetch<ApiOrder>("/orders/guest-checkout/", {
    method: "POST",
    body: JSON.stringify(guestCheckoutPayload(input)),
  });

export type ApiPaymentMethod = "COD" | "WHATSAPP_DEPOSIT";
export const checkoutApi = (input: { idempotencyKey: string; addressId: number; notes: string; paymentMethod: ApiPaymentMethod; deliveryAreaId?: number | null }): Promise<ApiOrder> =>
  apiFetch<ApiOrder>("/checkout/", {
    method: "POST",
    body: JSON.stringify({ idempotency_key: input.idempotencyKey, delivery_method: "DELIVERY", address: input.addressId, customer_notes: input.notes, payment_method: input.paymentMethod,
      ...(input.deliveryAreaId != null ? { delivery_area_id: input.deliveryAreaId } : {}) }),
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
    customer: { name: o.recipient_name, phone: o.phone, governorate: o.governorate_name, address: o.city_name ? `${o.city_name} — ${o.street}` : o.street, notes: o.customer_notes,
      ...(o.delivery_area_name ? { deliveryArea: o.delivery_area_name } : {}) },
    lines: o.items.map((i) => ({
      slug: i.sku_snapshot.toLowerCase(), sku: i.sku_snapshot, name: { ar: i.name_snapshot, en: i.name_snapshot },
      mode: (i.is_wholesale ?? o.is_wholesale) ? "wholesale" : "retail", qty: i.quantity,
      unitMinor: minor(i.unit_price), totalMinor: minor(i.line_total),
      ...(i.variant != null ? { variantId: i.variant } : {}),
      ...((i.variant_name_snapshot || i.variant_name) ? { variantName: i.variant_name_snapshot || i.variant_name || undefined } : {}),
    })),
    subtotalMinor: minor(o.subtotal), // server subtotal (pre-shipping); total = subtotal + shipping_fee
    discountMinor: 0, // the public order contract carries no compare-at discount field
    // shipping_fee_known === false: the fee is NOT confirmed — show
    // TBD, never a possibly-zero fee as if it were final.
    shippingMinor: o.shipping_fee_known === false ? null : minor(o.shipping_fee),
    shippingStoreMinor: o.shipping_fee_known === false || o.shipping_store_share == null ? null : minor(o.shipping_store_share),
    shippingFullMinor: o.shipping_fee_known === false || o.shipping_store_share == null ? null : minor(o.shipping_fee) + minor(o.shipping_store_share),
    availabilityConfirmed: o.availability_confirmed === true,
    totalMinor,
    depositMinor: split?.depositMinor ?? null,
    remainingMinor: split?.remainingMinor ?? null,
    depositStatus: o.deposit_status,
    ...(o.guest_lookup_token ? { guestLookupToken: o.guest_lookup_token } : {}),
    ...(o.invoice_path ? { invoicePath: o.invoice_path } : {}),
    ...(typeof o.shipping_fee_known === "boolean" ? { shippingFeeKnown: o.shipping_fee_known } : {}),
    fingerprint: "",
    warnings: [],
  };
}

/** Online buyer invoice by signed link (no login — token in URL). */
export interface ApiInvoice extends ApiOrder {
  invoice_number: string; amount_paid: string; amount_due: string;
  collected_amount?: string; building?: string; apartment?: string;
  landmark?: string;
}
export const getInvoice = (orderNumber: string, token: string): Promise<ApiInvoice> =>
  apiFetch<ApiInvoice>(`/orders/invoice/${encodeURIComponent(orderNumber)}/${encodeURIComponent(token)}/`);
