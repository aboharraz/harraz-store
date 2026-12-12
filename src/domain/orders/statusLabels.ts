// Localized labels for raw backend status codes (FE-16). The API
// returns English codes (PLACED, EVIDENCE_SUBMITTED, …); customers
// must never see them raw in either locale. Unknown codes map to a
// generic "unknown status" label — the raw code is never shown.
const ORDER_STATUS_KEYS: Record<string, string> = {
  PLACED: "shop.orderStatusPlaced",
  CONFIRMED: "shop.orderStatusConfirmed",
  PREPARING: "shop.orderStatusPreparing",
  SHIPPED: "shop.orderStatusShipped",
  DELIVERED: "shop.orderStatusDelivered",
  CANCELLED: "shop.orderStatusCancelled",
  RETURNED: "shop.orderStatusReturned",
};
const DEPOSIT_STATUS_KEYS: Record<string, string> = {
  PENDING: "shop.depositStatusPending",
  EVIDENCE_SUBMITTED: "shop.depositStatusEvidenceSubmitted",
  VERIFIED: "shop.depositStatusVerified",
  REJECTED: "shop.depositStatusRejected",
  FULLY_PAID: "shop.depositStatusFullyPaid",
};
export function orderStatusLabelKey(code: string | null | undefined): string {
  return ORDER_STATUS_KEYS[String(code ?? "").toUpperCase()] ?? "shop.orderStatusUnknown";
}
export function depositStatusLabelKey(code: string | null | undefined): string {
  return DEPOSIT_STATUS_KEYS[String(code ?? "").toUpperCase()] ?? "shop.orderStatusUnknown";
}
