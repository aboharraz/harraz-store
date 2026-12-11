// Feature flags — gate every not-yet-integrated capability (Spec Sections 1.2, 8).
// UI copy about SMS / payments / backend must be derived from these flags.
// Phase 2: backendEnabled/demoMode now derive from the environment — API
// mode is on exactly when VITE_API_BASE_URL is configured (services/api/client.ts).
// Phase 6B: demoMode mirrors demoCatalogEnabled (src/data/catalog.ts) —
// the synthetic fixture loads only in dev with no API configured, or
// with explicit VITE_DEMO_CATALOG=true; production without the flag
// never runs demo data (honest empty/error states instead).
const apiConfigured = Boolean(import.meta.env.VITE_API_BASE_URL);
const demoOptIn = import.meta.env.VITE_DEMO_CATALOG === "true";
export const featureFlags = {
  demoMode: (import.meta.env.DEV || demoOptIn) && (!apiConfigured || demoOptIn),
  backendEnabled: apiConfigured,
  paymentsEnabled: false,  // no payment gateway; COD + WhatsApp deposit only
  smsEnabled: false,       // SMS is designed only; nothing is sent
  whatsappApiEnabled: false, // WhatsApp is link-based (wa.me) only
};
