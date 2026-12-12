// Checkout-attempt idempotency (FE-18 / CT-07). A random UUID is minted
// per checkout ATTEMPT and persisted (sessionStorage) with a hash of the
// attempt identity (cart + method + delivery details). Retrying the same
// attempt — e.g. after a lost response — reuses the key so the server
// returns the original order. Any change to cart/method/address/details
// changes the identity hash and mints a NEW key, and success clears the
// record, so a legitimate repeat order is never swallowed by an old key.
// Only the UUID + identity hash are stored — no customer PII (FE-29).
export interface CheckoutAttemptRecord { key: string; identityHash: string }
export interface AttemptIdentityInput {
  lines: { slug: string; qty: number; mode: string; variantId?: number }[];
  method: string; name: string; phone: string;
  governorate: string; address: string; notes: string;
}
export function attemptIdentity(input: AttemptIdentityInput): string {
  return JSON.stringify({
    l: [...input.lines].sort((a, b) => `${a.slug}|${a.mode}|${a.variantId ?? ""}`.localeCompare(`${b.slug}|${b.mode}|${b.variantId ?? ""}`)).map((l) => [l.slug, l.qty, l.mode, l.variantId ?? null]),
    m: input.method, n: input.name.trim().toLowerCase(), p: input.phone.trim(),
    g: input.governorate.trim(),
    a: input.address.trim().toLowerCase(), o: input.notes.trim(),
  });
}
// cyrb53 pair — identity comparison only, not a security hash.
export function identityHash(identity: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < identity.length; i++) {
    const ch = identity.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}`;
}
export function newAttemptKey(randomUUID?: () => string): string {
  if (randomUUID) return randomUUID();
  try { return crypto.randomUUID(); } catch { /* fall through */ }
  const buf = new Uint8Array(16);
  try { crypto.getRandomValues(buf); } catch { for (let i = 0; i < 16; i++) buf[i] = Math.floor(Math.random() * 256); }
  buf[6] = (buf[6] & 0x0f) | 0x40; buf[8] = (buf[8] & 0x3f) | 0x80;
  const hex = [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
/** Resolve the attempt for this submit: reuse the stored key only when
 *  the identity is unchanged; otherwise mint a fresh UUID. */
export function resolveAttempt(
  stored: CheckoutAttemptRecord | null,
  input: AttemptIdentityInput,
  randomUUID?: () => string,
): { record: CheckoutAttemptRecord; reused: boolean } {
  const hash = identityHash(attemptIdentity(input));
  if (stored && typeof stored.key === "string" && stored.key && stored.identityHash === hash) {
    return { record: stored, reused: true };
  }
  return { record: { key: newAttemptKey(randomUUID), identityHash: hash }, reused: false };
}
export function parseAttemptRecord(raw: string | null): CheckoutAttemptRecord | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    if (typeof v.key === "string" && v.key && typeof v.identityHash === "string" && v.identityHash) {
      return { key: v.key, identityHash: v.identityHash };
    }
  } catch { /* corrupt record → fresh attempt */ }
  return null;
}
