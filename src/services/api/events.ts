// Storefront event tracking (2026-12-12) — fire-and-forget POSTs to
// /events/ feeding the admin "فهم الزبون" insights. Privacy rules:
// only the event type, pathname (never the query string), a random
// per-tab session id, and — for search/product events — the search
// term / product id / category slug. Never names, phones, emails,
// addresses, cart contents or prices. Tracking must NEVER break or
// slow the storefront: every failure is swallowed.
import { API_BASE, apiEnabled } from "./client.ts";

export type EventType = "page_view" | "product_view" | "search" | "add_to_cart" | "checkout_start";

export interface EventExtra {
  product_id?: number | null;
  category?: string | null;
  search_term?: string | null;
  results_count?: number | null;
}

const SESSION_KEY = "harraz.sessionId";

/** Admin console and auth flows are never tracked. Pure — unit-tested. */
export function shouldTrackPath(path: string): boolean {
  return typeof path === "string" && path.startsWith("/") && !path.startsWith("/store-ops");
}

/** Build the exact payload sent to POST /events/. Pure — unit-tested.
 *  Unknown/sensitive fields cannot slip through: only the contract
 *  fields are copied, strings are trimmed + capped, numbers checked. */
export function buildEventPayload(
  eventType: EventType,
  path: string,
  sessionId: string,
  extra: EventExtra = {},
): Record<string, unknown> | null {
  if (!shouldTrackPath(path)) return null;
  const payload: Record<string, unknown> = {
    event_type: eventType,
    session_key: sessionId,
    path: path.split("?")[0].slice(0, 200),
  };
  if (typeof extra.product_id === "number" && Number.isInteger(extra.product_id) && extra.product_id > 0) {
    payload.product_id = extra.product_id;
  }
  // The ingest endpoint requires product_id for these two types and
  // rejects unknown fields — skip rather than send a doomed event
  // (e.g. demo products without a backend id).
  if ((eventType === "product_view" || eventType === "add_to_cart") && payload.product_id === undefined) {
    return null;
  }
  if (typeof extra.category === "string" && /^[-a-zA-Z0-9_]+$/.test(extra.category.trim())) {
    payload.category_slug = extra.category.trim().slice(0, 120);
  }
  if (typeof extra.search_term === "string" && extra.search_term.trim()) {
    payload.search_term = extra.search_term.trim().slice(0, 120);
  }
  if (typeof extra.results_count === "number" && Number.isFinite(extra.results_count)) {
    payload.results_count = Math.max(0, Math.floor(extra.results_count));
  }
  return payload;
}

function sessionId(): string {
  try {
    let id = window.sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
      window.sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return "unknown-session";
  }
}

function csrfToken(): string {
  try {
    const m = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : "";
  } catch { return ""; }
}

// Collapse accidental double-fires (React StrictMode dev double
// effects, re-renders) of the same event within a short window.
const lastSent = new Map<string, number>();
const DEDUPE_MS = 1500;

export function trackEvent(eventType: EventType, extra: EventExtra = {}): void {
  try {
    if (!apiEnabled || typeof window === "undefined") return;
    const payload = buildEventPayload(eventType, window.location.pathname, sessionId(), extra);
    if (!payload) return;
    const key = JSON.stringify(payload);
    const now = Date.now();
    if (now - (lastSent.get(key) ?? 0) < DEDUPE_MS) return;
    lastSent.set(key, now);
    if (lastSent.size > 50) lastSent.clear();
    void fetch(`${API_BASE}/events/`, {
      method: "POST",
      credentials: "include",
      keepalive: true,
      headers: { "Content-Type": "application/json", "X-CSRFToken": csrfToken() },
      body: JSON.stringify(payload),
    }).catch(() => { /* fire-and-forget */ });
  } catch { /* tracking never breaks the storefront */ }
}
