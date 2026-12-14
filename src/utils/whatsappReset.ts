// Pure helpers for the WhatsApp password-reset wizard (2026-12-14).
// No React and no DOM, so node:test covers them directly
// (tests/whatsapp-reset.test.mjs).
import { normalizeDigits } from "./phone.ts";

/** The store ships to Egypt only; the backend validates the same prefix. */
export const EGYPT_DIALLING_CODE = "+20";

/** Local Egyptian mobile number -> the digits Meta expects (201012345678).
 *  Returns null for anything that is not a valid Egyptian mobile, so the
 *  screen can stop before it calls the API. */
export function toE164Egyptian(input: string): string | null {
  const digits = normalizeDigits(input).replace(/\D/g, "");
  if (digits.startsWith("0020")) return /^20(1[0125]\d{8})$/.test(digits.slice(2)) ? digits.slice(2) : null;
  if (digits.startsWith("20")) return /^20(1[0125]\d{8})$/.test(digits) ? digits : null;
  if (/^01[0125]\d{8}$/.test(digits)) return `20${digits.slice(1)}`;
  if (/^1[0125]\d{8}$/.test(digits)) return `20${digits}`;
  return null;
}

/** The API speaks the local form (01xxxxxxxxx); this is what we submit. */
export function toLocalEgyptian(input: string): string | null {
  const e164 = toE164Egyptian(input);
  return e164 ? `0${e164.slice(2)}` : null;
}

/** 01012345678 -> 0101 23* 5678 style, for the "we sent it to ..." line.
 *  Keeps enough digits to recognise the number, hides the rest. */
export function maskPhone(phone: string): string {
  const local = toLocalEgyptian(phone) ?? normalizeDigits(phone).replace(/\D/g, "");
  if (local.length !== 11) return local;
  return `${local.slice(0, 4)} *** ${local.slice(-3)}`;
}
