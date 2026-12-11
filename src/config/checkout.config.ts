// ─────────────────────────────────────────────────────────────────────────────
// HARRAZ STORE — Checkout configuration. SINGLE owner-configurable source for
// every checkout policy that must never be guessed in code scattered around
// the app. Change values HERE only.
//
// WhatsApp: official store number supplied by the owner (Ahmed, 2026-12-07).
// Deposit:  DECIDED by the owner (2026-12-07, corrected same day) —
//           deposit = 50% of the order total, payable via Vodafone Cash
//           on 01043374349 (the local format of the WhatsApp order number
//           201043374349) OR InstaPay on 01068454058. Two DIFFERENT
//           numbers, one per channel — never merge or swap them. The
//           reservation is NOT confirmed until the store verifies the
//           deposit; the customer sends the receipt/screenshot on WhatsApp.
//           (Phase 2.1 note: an intermediate instruction briefly gated
//           publication of these channels; the owner's correction of
//           2026-12-07 21:50 superseded it — the values are owner-provided
//           and stay published. Restore recorded in the Phase 2.1 reports.)
// Shipping: NOT configured — no shipping fee is ever invented. When the
//           owner configures per-governorate fees, set them in the backend;
//           an order only carries a shipping amount when one was actually
//           computed by a configured rule (shippingMinor != null).
// Fawry:    NOT integrated — no merchant credentials exist. The option is
//           shown as unavailable until `fawry.enabled` is turned on together
//           with real server-side credentials (see automation docs and
//           PRODUCTION_MISSION_REPORT.md). Never simulate a Fawry code.
// ─────────────────────────────────────────────────────────────────────────────
import type { LocalizedText } from "../data/catalog.ts";

export const WHATSAPP_NUMBER = "201043374349";

export interface DepositChannel { name: string; number: string }
export interface DepositConfig {
  /** Deposit as a percentage of the order total (owner decision: 50). */
  percent: number;
  /** Payment channels for the deposit — EACH WITH ITS OWN NUMBER
   *  (owner-supplied 2026-12-07, corrected version). */
  channels: DepositChannel[];
  /** Full customer-facing instructions, per locale. */
  channelInstructions: LocalizedText;
}

export const depositConfig: DepositConfig = {
  percent: 50,
  channels: [
    { name: "Vodafone Cash", number: "01043374349" },
    { name: "InstaPay", number: "01068454058" },
  ],
  channelInstructions: {
    en: "Pay the deposit via Vodafone Cash to 01043374349, or via InstaPay to 01068454058, then send the payment receipt/screenshot here on WhatsApp. Your reservation is NOT confirmed until the store verifies the deposit.",
    ar: "ادفع العربون عبر فودافون كاش إلى 01043374349، أو عبر إنستا باي إلى 01068454058، ثم أرسل إيصال/لقطة الدفع هنا على واتساب. الحجز غير مؤكد حتى يتحقق المتجر من العربون.",
  },
};

export interface FawryConfig {
  /** Stays false until real merchant credentials + webhook verification exist. */
  enabled: boolean;
}

export const fawryConfig: FawryConfig = { enabled: false };

/**
 * Deposit / remaining split, in integer minor units (piastres) — the same
 * money representation as src/domain/pricing/pricing.ts.
 *
 * Rounding rule (documented, tested): the deposit is 50% of the total,
 * rounded UP to the next piastre when the total is an odd number of
 * piastres; the remaining balance is total − deposit. Therefore
 * deposit + remaining ALWAYS equals the total exactly, the deposit is
 * never less than half, and no fractional piastre ever appears.
 *
 * `totalMinor` here is the grand total: subtotal − real discounts +
 * shipping ONLY when a shipping amount was actually configured/computed
 * (shippingMinor != null). While shipping is unconfigured it contributes
 * nothing and the message/UI say shipping is confirmed with the order.
 */
export function depositSplit(totalMinor: number): { depositMinor: number; remainingMinor: number } {
  // ceil(total × percent / 100): for 50% of an odd-piastre total this rounds
  // the half piastre UP into the deposit; remaining = total − deposit.
  const depositMinor = Math.ceil((totalMinor * depositConfig.percent) / 100);
  return { depositMinor, remainingMinor: totalMinor - depositMinor };
}

/** WhatsApp message safety: wa.me URLs degrade with very long messages. */
export const WHATSAPP_MESSAGE_SOFT_LIMIT = 3000; // chars — switch to compact lines above this
export const WHATSAPP_MESSAGE_HARD_LIMIT = 6000; // chars — truncate notes, never items/totals

/** Pre-submit deposit preview (FE-21 / CT-06): the deposit is 50% of
 *  subtotal + shipping. When a shipping estimate for the selected
 *  governorate is known it is included and flagged as an estimate;
 *  when unknown, shippingMinor is null and the caller must label the
 *  preview "before shipping — final deposit includes shipping". The
 *  server figure after placement is always final. */
export function depositPreview(subtotalMinor: number, shippingEstimateMinor: number | null): {
  subtotalMinor: number; shippingMinor: number | null; totalMinor: number;
  depositMinor: number; remainingMinor: number; includesShipping: boolean;
} {
  const shippingMinor = shippingEstimateMinor != null && Number.isFinite(shippingEstimateMinor) && shippingEstimateMinor >= 0
    ? Math.round(shippingEstimateMinor) : null;
  const totalMinor = subtotalMinor + (shippingMinor ?? 0);
  const split = depositSplit(totalMinor);
  return { subtotalMinor, shippingMinor, totalMinor, ...split, includesShipping: shippingMinor != null };
}
