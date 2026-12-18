// Service Worker registration (production only). FE-07/CT-25: when a new
// worker takes control, NEVER force-reload mid-checkout/admin/dirty form.
// Show a small update toast (ar/en from the stored locale) and let the
// visitor refresh when ready; auto-refresh only on a safe route with no
// dirty form after a short delay.
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  let handled = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || handled) return;
    handled = true;
    const path = window.location.pathname;
    const sensitive = path.startsWith("/checkout") || path.startsWith("/store-ops");
    const dirty = [...document.querySelectorAll("input, textarea, select")].some((el) => {
      const input = el as HTMLInputElement;
      return input.value && input.value !== input.defaultValue;
    });
    if (!sensitive && !dirty) {
      window.setTimeout(() => window.location.reload(), 1500);
      return;
    }
    showUpdateToast();
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js?v=56-feedback-blackscreen-fix").then((reg) => {
      reg.update();
      // Owner fix 2026-12-11: check for a new worker on tab return + every
      // minute so an open page never stays stuck on an old build.
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") reg.update().catch(() => {});
      });
      setInterval(() => reg.update().catch(() => {}), 60000);
    }).catch(() => {
      /* caching is a progressive enhancement — never block the store */
    });
  });
}

function showUpdateToast(): void {
  let ar = true;
  try { ar = window.localStorage.getItem("harraz.locale") !== "en"; } catch { /* default ar */ }
  const bar = document.createElement("div");
  bar.setAttribute("role", "status");
  bar.style.cssText = "position:fixed;inset-inline:16px;bottom:96px;z-index:9999;display:flex;gap:12px;align-items:center;justify-content:space-between;padding:12px 16px;border-radius:14px;background:#2A2F36;color:#F5F7FA;border:1px solid #C7CDD6;font:600 14px Alexandria,system-ui,sans-serif";
  const text = document.createElement("span");
  text.textContent = ar ? "يتوفر تحديث للمتجر." : "A store update is available.";
  const refresh = document.createElement("button");
  refresh.type = "button";
  refresh.textContent = ar ? "تحديث الآن" : "Refresh now";
  refresh.style.cssText = "background:#4A2C1A;color:#F5F7FA;border:1px solid #A97A56;border-radius:10px;padding:8px 14px;font:inherit;cursor:pointer";
  refresh.addEventListener("click", () => window.location.reload());
  const later = document.createElement("button");
  later.type = "button";
  later.textContent = ar ? "لاحقًا" : "Later";
  later.style.cssText = "background:transparent;color:#C9CED6;border:0;font:inherit;cursor:pointer";
  later.addEventListener("click", () => bar.remove());
  bar.append(text, refresh, later);
  document.body.appendChild(bar);
}

// PWA install prompt (Ahmed 2026-12-12: store must be installable).
let deferredInstall: Event & { prompt?: () => Promise<void> } | null = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstall = e as typeof deferredInstall;
  try { if (window.localStorage.getItem("harraz.install-dismissed")) return; } catch { /* show */ }
  showInstallBar();
});
function showInstallBar(): void {
  if (document.getElementById("harraz-install-bar")) return;
  let ar = true;
  try { ar = window.localStorage.getItem("harraz.locale") !== "en"; } catch { /* default ar */ }
  const bar = document.createElement("div");
  bar.id = "harraz-install-bar";
  bar.setAttribute("role", "status");
  bar.style.cssText = "position:fixed;inset-inline:16px;bottom:96px;z-index:9999;display:flex;gap:12px;align-items:center;justify-content:space-between;padding:12px 16px;border-radius:14px;background:#2A2F36;color:#F5F7FA;border:1px solid #C7CDD6;font:600 14px Alexandria,system-ui,sans-serif";
  const text = document.createElement("span");
  text.textContent = ar ? "ثبّت متجر حراز على موبايلك." : "Install HARRAZ STORE on your phone.";
  const install = document.createElement("button");
  install.type = "button";
  install.textContent = ar ? "تثبيت المتجر" : "Install store";
  install.style.cssText = "background:#4A2C1A;color:#F5F7FA;border:0;border-radius:10px;padding:8px 14px;font:inherit;cursor:pointer";
  install.addEventListener("click", async () => { bar.remove(); await deferredInstall?.prompt?.(); deferredInstall = null; });
  const later = document.createElement("button");
  later.type = "button";
  later.textContent = ar ? "لاحقًا" : "Later";
  later.style.cssText = "background:transparent;color:#C9CED6;border:0;font:inherit;cursor:pointer";
  later.addEventListener("click", () => { try { window.localStorage.setItem("harraz.install-dismissed", "1"); } catch { /* ignore */ } bar.remove(); });
  bar.append(text, install, later);
  document.body.appendChild(bar);
}
