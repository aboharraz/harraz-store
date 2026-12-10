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
import { apiFetch } from "./client.ts";
import type { StoreOrder } from "../../domain/orders/orders.ts";
import { depositSplit } from "../../config/checkout.config.ts";

export interface ApiUser { id: number; email: string; first_name: string; last_name: string; role: string; is_wholesale_approved: boolean }
export interface ApiGovernorate { id: number; name: string; name_ar: string; cities: { id: number; name: string; name_ar: string }[] }
export interface ApiOrderItem { id: number; product: number; variant: number | null; sku_snapshot: string; name_snapshot: string; quantity: number; unit_price: string; line_total: string }
export interface ApiOrder {
  id: number; number: string; status: string; stock_state: string; is_wholesale: boolean;
  items: ApiOrderItem[]; delivery_method: string; recipient_name: string; phone: string;
  governorate_name: string; city_name: string; street: string;
  subtotal: string; shipping_fee: string; total: string; customer_notes: string; created_at: string;
  // Server-stored deposit snapshot (deposit persistence phase): the
  // server computes and stores these at checkout — the frontend must
  // present THESE values, never its own split, for API orders.
  deposit_amount?: string; remaining_amount?: string; deposit_status?: string;
}

const minor = (d: string): number => Math.round(Number(d) * 100);

export const getMe = (): Promise<ApiUser> => apiFetch<ApiUser>("/auth/me/");
export const login = (email: string, password: string): Promise<ApiUser> =>
  apiFetch<ApiUser>("/auth/login/", { method: "POST", body: JSON.stringify({ email, password }) });
export const register = (email: string, password: string, firstName: string): Promise<ApiUser> =>
  apiFetch<ApiUser>("/auth/register/", { method: "POST", body: JSON.stringify({ email, password, first_name: firstName, last_name: "" }) });
export const logout = (): Promise<null> => apiFetch<null>("/auth/logout/", { method: "POST" });

export const getGovernorates = (): Promise<ApiGovernorate[]> => apiFetch<ApiGovernorate[]>("/shipping/governorates/");

export async function createAddress(input: { recipientName: string; phone: string; governorateId: number; cityId: number; street: string }): Promise<{ id: number }> {
  return apiFetch<{ id: number }>("/customers/addresses/", {
    method: "POST",
    body: JSON.stringify({ recipient_name: input.recipientName, phone: input.phone, governorate: input.governorateId, city: input.cityId, street: input.street, label: "Home" }),
  });
}

interface ServerCartItem { id: number }
export async function syncServerCart(lines: { apiId: number; qty: number }[]): Promise<void> {
  const cart = await apiFetch<{ id: number; items: ServerCartItem[] }>("/cart/");
  for (const item of cart.items) {
    await apiFetch(`/cart/items/${item.id}/`, { method: "DELETE" });
  }
  for (const l of lines) {
    await apiFetch("/cart/items/", { method: "POST", body: JSON.stringify({ product: l.apiId, quantity: l.qty }) });
  }
}

export const checkoutApi = (input: { idempotencyKey: string; addressId: number; notes: string }): Promise<ApiOrder> =>
  apiFetch<ApiOrder>("/checkout/", {
    method: "POST",
    body: JSON.stringify({ idempotency_key: input.idempotencyKey, delivery_method: "DELIVERY", address: input.addressId, customer_notes: input.notes }),
  });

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
    customer: { name: o.recipient_name, phone: o.phone, governorate: o.governorate_name, address: [o.city_name, o.street].filter(Boolean).join(" — "), notes: o.customer_notes },
    lines: o.items.map((i) => ({
      slug: i.sku_snapshot.toLowerCase(), sku: i.sku_snapshot, name: { ar: i.name_snapshot, en: i.name_snapshot },
      mode: o.is_wholesale ? "wholesale" : "retail", qty: i.quantity,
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
