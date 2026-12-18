// Admin console API (2026-12-12 rebuild) — thin wrappers over the
// /admin/* contract, reusing apiFetch (cookies + CSRF + timeouts).
// Every response is treated defensively by the pages: missing/empty
// fields render as "—" or an empty state, never invented numbers.
import { apiFetch, API_BASE, ApiError } from "./client.ts";

export type QueryValue = string | number | boolean | null | undefined;

/** Build "?a=1&b=2" skipping empty values. Pure — unit-tested. */
export function buildQuery(params: Record<string, QueryValue> = {}): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === "") continue;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join("&")}` : "";
}

export interface AdminPage<T> { count: number; results: T[] }

/** Normalize a paginated envelope OR a bare array into {count, results}.
 *  Anything unusable becomes an honest empty page. Pure — unit-tested. */
export function normalizePage<T>(data: unknown): AdminPage<T> {
  if (Array.isArray(data)) return { count: data.length, results: data as T[] };
  if (data && typeof data === "object") {
    const d = data as Record<string, unknown>;
    const results = Array.isArray(d.results) ? (d.results as T[]) : [];
    const count = typeof d.count === "number" && Number.isFinite(d.count) ? d.count : results.length;
    return { count, results };
  }
  return { count: 0, results: [] };
}

/** Coerce an unknown API value to a finite number, or null. Pure. */
export function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** First present (non-empty) value among candidate keys. Pure. */
export function pick(row: unknown, keys: string[]): unknown {
  if (!row || typeof row !== "object") return undefined;
  const r = row as Record<string, unknown>;
  for (const k of keys) {
    const v = r[k];
    if (v !== null && v !== undefined && v !== "") return v;
  }
  return undefined;
}

// ── Dashboard ────────────────────────────────────────────────────────────────
export const getDashboard = () => apiFetch<Record<string, unknown>>("/admin/dashboard/");

// ── Products ─────────────────────────────────────────────────────────────────
export interface AdminProductParams {
  q?: string; status?: string; category?: string; brand?: string;
  sort?: string; page?: number; page_size?: number;
}
export const listAdminProducts = (params: AdminProductParams = {}) =>
  apiFetch<unknown>(`/admin/products/${buildQuery({ ...params })}`).then(normalizePage<Record<string, unknown>>);

export const patchAdminProductStatus = (id: string | number, status: string) =>
  apiFetch<unknown>(`/admin/products/${encodeURIComponent(String(id))}/status/`, {
    method: "PATCH", body: JSON.stringify({ status }),
  });

/** Download the products CSV export (same filters as the table).
 *  Plain fetch (not apiFetch) because the body is a file, not JSON;
 *  cookies still ride along so the staff session authorizes it. */
export async function downloadAdminProductsCsv(params: AdminProductParams = {}): Promise<void> {
  const res = await fetch(`${API_BASE}/admin/products/export/${buildQuery({ ...params, page: undefined, page_size: undefined })}`, {
    credentials: "include", headers: { Accept: "text/csv" },
  });
  if (!res.ok) throw new ApiError(res.status, null, "http");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "harraz-products.csv";
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ── Orders ───────────────────────────────────────────────────────────────────
export interface AdminOrderParams { status?: string; wholesale?: string; q?: string; page?: number; page_size?: number }
export const listAdminOrders = (params: AdminOrderParams = {}) =>
  apiFetch<unknown>(`/admin/orders/${buildQuery({ ...params })}`).then(normalizePage<Record<string, unknown>>);

/** «إتمام الطلبات» queue/history: GET /admin/order-completion/?state= */
export const listOrderCompletion = (state: "pending" | "history", params: AdminOrderParams = {}) =>
  apiFetch<unknown>(`/admin/order-completion/${buildQuery({ state, ...params })}`).then(normalizePage<Record<string, unknown>>);

/** Owner ✓/✗ decision: POST /admin/orders/<id>/completion/ {completed}. */
export const decideOrderCompletion = (id: string | number, completed: boolean) =>
  apiFetch<unknown>(`/admin/orders/${encodeURIComponent(String(id))}/completion/`, {
    method: "POST", body: JSON.stringify({ completed }),
  });

/** «المحصّل فعليًا»: POST /admin/orders/<id>/collected/ {collected_amount}. */
export const setOrderCollected = (id: string | number, collectedAmount: string) =>
  apiFetch<Record<string, unknown>>(`/admin/orders/${encodeURIComponent(String(id))}/collected/`, {
    method: "POST", body: JSON.stringify({ collected_amount: collectedAmount }),
  });

/** Status transition (allowed-transition matrix + stock effects
 *  server-side): POST /admin/orders/<id>/transition/ {status}. */
export const patchAdminOrderStatus = (id: string | number, status: string) =>
  apiFetch<unknown>(`/admin/orders/${encodeURIComponent(String(id))}/transition/`, {
    method: "POST", body: JSON.stringify({ status }),
  });

// ── Customers / catalog meta / shipping / audit / insights ──────────────────
export interface AdminCustomerParams { q?: string; role?: string; wholesale_status?: string; page?: number; page_size?: number }
export const listAdminCustomers = (params: AdminCustomerParams = {}) =>
  apiFetch<unknown>(`/admin/customers/${buildQuery({ ...params })}`).then(normalizePage<Record<string, unknown>>);

export const getCatalogMeta = () => apiFetch<Record<string, unknown>>("/admin/catalog-meta/");

export const getShippingFees = () =>
  apiFetch<unknown>("/admin/shipping-fees/").then((d) => {
    // Accept a bare list, a paginated envelope, or {results|fees|governorates:[…]}.
    if (Array.isArray(d)) return d as Record<string, unknown>[];
    if (d && typeof d === "object") {
      const o = d as Record<string, unknown>;
      for (const k of ["results", "fees", "governorates", "shipping_fees"]) {
        if (Array.isArray(o[k])) return o[k] as Record<string, unknown>[];
      }
    }
    return [] as Record<string, unknown>[];
  });

/** Edit one governorate fee: PATCH /admin/shipping-fees/<governorate_id>/
 *  {fee} (upsert server-side; unknown fields are rejected). */
export const patchShippingFee = (row: Record<string, unknown>, fee: string) => {
  const gov = row.governorate_id ?? row.id
    ?? (typeof row.governorate === "number" || typeof row.governorate === "string" ? row.governorate : undefined);
  return apiFetch<unknown>(`/admin/shipping-fees/${encodeURIComponent(String(gov))}/`, {
    method: "PATCH",
    body: JSON.stringify({ fee }),
  });
};

/** Delivery areas editor (Al-Dahshan areas): all areas incl.
 *  deactivated, one list; create/edit/deactivate with audit server-side. */
export const listDeliveryAreas = (params: { governorate?: number; q?: string } = {}) =>
  apiFetch<unknown>(`/admin/delivery-areas/${buildQuery({ ...params })}`).then(normalizePage<Record<string, unknown>>);

export const createDeliveryArea = (input: { governorateId: number; nameAr: string; fee: string; note?: string }) =>
  apiFetch<Record<string, unknown>>("/admin/delivery-areas/", {
    method: "POST",
    body: JSON.stringify({ governorate_id: input.governorateId, name_ar: input.nameAr, fee: input.fee,
      ...(input.note ? { note: input.note } : {}) }),
  });

export const patchDeliveryArea = (id: string | number, patch: { fee?: string; name_ar?: string; is_active?: boolean; note?: string }) =>
  apiFetch<Record<string, unknown>>(`/admin/delivery-areas/${encodeURIComponent(String(id))}/`, {
    method: "PATCH", body: JSON.stringify(patch),
  });

export const listAuditLog = (page = 1, pageSize = 25) =>
  apiFetch<unknown>(`/admin/audit-log/${buildQuery({ page, page_size: pageSize })}`)
    .then(normalizePage<Record<string, unknown>>);

export const getInsights = () => apiFetch<Record<string, unknown>>("/admin/insights/");

// ── Feedback / suggestions inbox ─────────────────────────────────────
export const listAdminFeedback = (params: { page?: number; page_size?: number; status?: string; kind?: string } = {}) =>
  apiFetch<unknown>(`/admin/feedback/${buildQuery({ ...params })}`).then(normalizePage<Record<string, unknown>>);
export const patchAdminFeedback = (id: string | number, status: string) =>
  apiFetch<unknown>(`/admin/feedback/${encodeURIComponent(String(id))}/`, {
    method: "PATCH", body: JSON.stringify({ status }),
  });
