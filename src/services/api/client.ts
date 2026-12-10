// ─────────────────────────────────────────────────────────────────────────────
// Django API client (Phase 2). The backend is session-authenticated and
// CORS is intentionally NOT enabled server-side (see backend settings:
// "the API is same-origin") — so this client is same-origin by design:
// VITE_API_BASE_URL points at the API path (e.g. "/api/v1") and the dev /
// preview server proxies it to Django (vite.config.js). Requests send
// cookies (credentials: "include") and the CSRF token cookie Django sets.
//
// API mode is ON only when VITE_API_BASE_URL is configured. Without it the
// storefront runs on the labelled demo catalog (see catalog.ts).
// ─────────────────────────────────────────────────────────────────────────────
export const API_BASE: string = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "";
export const apiEnabled: boolean = API_BASE.length > 0;
/** Demo catalog fallback inside API mode — explicit opt-in only. */
export const demoFallbackInApiMode: boolean = (import.meta.env.VITE_DEMO_CATALOG as string | undefined) === "true";

export class ApiError extends Error {
  status: number;
  body: unknown;
  constructor(status: number, body: unknown) {
    super(`API ${status}`);
    this.status = status;
    this.body = body;
  }
}

function csrfToken(): string {
  const m = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers: Record<string, string> = { Accept: "application/json", ...(init.headers as Record<string, string> | undefined) };
  if (init.body) headers["Content-Type"] = "application/json";
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) headers["X-CSRFToken"] = csrfToken();
  const res = await fetch(`${API_BASE}${path}`, { ...init, method, headers, credentials: "include" });
  const text = await res.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

/** DRF PageNumberPagination envelope. */
export interface Page<T> { count: number; next: string | null; results: T[] }

export async function fetchAllPages<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  let rel: string | null = path;
  while (rel) {
    const page: Page<T> = await apiFetch<Page<T>>(rel);
    out.push(...page.results);
    if (!page.next) { rel = null; break; }
    const u = new URL(page.next);
    // Stay strictly on our API base; convert the absolute next URL back
    // to a base-relative path (e.g. /api/v1/catalog/products/?page=2 → /catalog/products/?page=2).
    rel = u.pathname.startsWith(API_BASE) ? u.pathname.slice(API_BASE.length) + u.search : null;
  }
  return out;
}
