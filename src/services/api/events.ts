// Storefront event tracking (2026-12-12) — fire-and-forget POSTs to
// /events/ feeding the admin "فهم الزبون" insights. Privacy rules:
// only the event type, pathname (never the query string), a random
// per-tab session id, and — for search/product events — the search
// term / product id / category slug. Never names, phones, emails,
// addresses, cart contents or prices. Tracking must NEVER break or
// slow the storefront: every failure is swallowed.
import { API_BASE, apiEnabled } from "./client.ts";

export type EventType = "page_view" | "product_view" | "search" | "add_to_cart" | "checkout_start";

/** Coarse first-touch traffic source bucket, plus the exact
 *  referring SITE (hostname only, e.g. "l.facebook.com"). Only the
 *  hostname ever leaves the browser — never the referrer path,
 *  query string, or raw UTM values. */
export type TrafficSource =
  | "unknown" | "direct" | "google" | "facebook" | "instagram"
  | "tiktok" | "whatsapp" | "youtube" | "x" | "search" | "social"
  | "referral" | "campaign";

const SOURCE_RULES: Array<[RegExp, TrafficSource]> = [
  [/(^|\.)google\./, "google"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.watch|m\.facebook\.com|l\.facebook\.com|lm\.facebook\.com)$/, "facebook"],
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)(tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)$/, "tiktok"],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, "whatsapp"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)(twitter\.com|x\.com|t\.co)$/, "x"],
  [/(^|\.)(bing\.com|duckduckgo\.com|yahoo\.|ecosia\.org|brave\.com|yandex\.)/, "search"],
  [/(^|\.)(snapchat\.com|telegram\.org|t\.me|linkedin\.com|pinterest\.|reddit\.com|threads\.net)$/, "social"],
];

/** Pure — unit-testable. utm_source is bucketed the same way and
 *  never sent raw; an unrecognised campaign tag becomes "campaign". */
export function trafficSourceFrom(referrer: string, search: string, ownHost: string): TrafficSource {
  try {
    const utm = new URLSearchParams(search || "").get("utm_source")?.trim().toLowerCase() || "";
    if (utm) {
      const hit = SOURCE_RULES.find(([re]) => re.test(utm) || re.test(`${utm}.com`));
      if (hit) return hit[1];
      if (/google|facebook|instagram|tiktok|whatsapp|youtube/.test(utm)) {
        return utm.includes("google") ? "google"
          : utm.includes("facebook") ? "facebook"
          : utm.includes("instagram") ? "instagram"
          : utm.includes("tiktok") ? "tiktok"
          : utm.includes("whatsapp") ? "whatsapp" : "youtube";
      }
      return "campaign";
    }
    if (!referrer) return "direct";
    const host = new URL(referrer).hostname.toLowerCase();
    if (!host || host === ownHost.toLowerCase()) return "direct";
    const hit = SOURCE_RULES.find(([re]) => re.test(host));
    return hit ? hit[1] : "referral";
  } catch {
    return "unknown";
  }
}

const UTM_DOMAIN: Record<string, string> = {
  google: "www.google.com", facebook: "www.facebook.com",
  instagram: "www.instagram.com", tiktok: "www.tiktok.com",
  whatsapp: "www.whatsapp.com", youtube: "www.youtube.com",
  x: "x.com", twitter: "x.com",
};

const HOSTNAME_RE = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** Pure — unit-testable. The exact site the visitor came from:
 *  hostname only ("l.facebook.com", "www.google.com.eg"), never a
 *  path/query. Empty for direct/internal visits. A domain-shaped
 *  utm_source is used as-is; a known utm name maps to its site. */
export function referrerDomainFrom(referrer: string, search: string, ownHost: string): string {
  try {
    if (referrer) {
      const host = new URL(referrer).hostname.toLowerCase().replace(/\.$/, "");
      if (host && host !== ownHost.toLowerCase() && HOSTNAME_RE.test(host)) return host;
      if (host === ownHost.toLowerCase()) return "";
    }
    const utm = new URLSearchParams(search || "").get("utm_source")?.trim().toLowerCase() || "";
    if (utm && HOSTNAME_RE.test(utm)) return utm;
    if (utm && UTM_DOMAIN[utm]) return UTM_DOMAIN[utm];
    return "";
  } catch {
    return "";
  }
}

const SOURCE_KEY = "harraz.trafficSource";
const DOMAIN_KEY = "harraz.referrerDomain";

/** First-touch per tab session: the landing source + referring
 *  site stick for the whole session so internal navigation never
 *  rewrites them. */
function sessionTraffic(): { source: TrafficSource; domain: string } {
  try {
    const saved = window.sessionStorage.getItem(SOURCE_KEY) as TrafficSource | null;
    if (saved) {
      return { source: saved, domain: window.sessionStorage.getItem(DOMAIN_KEY) || "" };
    }
    const source = trafficSourceFrom(document.referrer, window.location.search, window.location.hostname);
    const domain = referrerDomainFrom(document.referrer, window.location.search, window.location.hostname);
    window.sessionStorage.setItem(SOURCE_KEY, source);
    window.sessionStorage.setItem(DOMAIN_KEY, domain);
    return { source, domain };
  } catch {
    return { source: "unknown", domain: "" };
  }
}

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
  trafficSource: TrafficSource = "unknown",
  referrerDomain: string = "",
): Record<string, unknown> | null {
  if (!shouldTrackPath(path)) return null;
  const payload: Record<string, unknown> = {
    event_type: eventType,
    session_key: sessionId,
    path: path.split("?")[0].slice(0, 200),
    traffic_source: trafficSource,
  };
  // Exact referring site, hostname only — validated again server-side.
  if (HOSTNAME_RE.test(referrerDomain)) payload.referrer_domain = referrerDomain;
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
    const traffic = sessionTraffic();
    const payload = buildEventPayload(eventType, window.location.pathname, sessionId(), extra, traffic.source, traffic.domain);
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
