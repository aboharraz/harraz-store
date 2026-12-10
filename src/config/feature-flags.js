// Feature flags — gate every not-yet-integrated capability (Spec Sections 1.2, 8).
// UI copy about SMS / payments / backend must be derived from these flags.
// Phase 2: backendEnabled/demoMode now derive from the environment — API
// mode is on exactly when VITE_API_BASE_URL is configured (services/api/client.ts).
const apiConfigured = Boolean(import.meta.env.VITE_API_BASE_URL);
export const featureFlags = {
  demoMode: !apiConfigured, // browser-only demo catalog when no API is configured
  backendEnabled: apiConfigured,
  paymentsEnabled: false,  // no payment gateway; COD + WhatsApp deposit only
  smsEnabled: false,       // SMS is designed only; nothing is sent
  whatsappApiEnabled: false, // WhatsApp is link-based (wa.me) only
};
