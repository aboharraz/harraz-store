/* Boot guard v59 — SW REMOVED (2026-12-18). Proactively unregisters
   any leftover service worker + clears caches once, so a phone stuck
   on a stale shell recovers without manual cache clearing. If the
   app still does not boot, shows a static fallback (retry / home /
   WhatsApp) instead of a black screen. External file (CSP 'self'). */
(function () {
  var KEY = "harraz.sw-killed";
  function killSW() {
    var jobs = [];
    if (window.caches) jobs.push(caches.keys().then(function (ks) {
      return Promise.all(ks.map(function (k) { return caches.delete(k); }));
    }).catch(function () {}));
    if (navigator.serviceWorker) jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) {
      return Promise.all(rs.map(function (r) { return r.unregister(); }));
    }).catch(function () {}));
    return Promise.all(jobs);
  }
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.controller &&
        !sessionStorage.getItem(KEY) &&
        !/[?&]fresh=/.test(window.location.search)) {
      sessionStorage.setItem(KEY, "1");
      killSW().then(function () {
        var u = new URL(window.location.href);
        u.searchParams.set("fresh", String(Date.now()));
        window.location.replace(u.toString());
      });
      return;
    }
    killSW();
  } catch (e) { /* never block boot */ }

  function showFallback() {
    var root = document.getElementById("root");
    if (!root || root.dataset.booted) return;
    // ONLY while the static loading shell is still the sole content.
    // BUG FIX v59: the old check matched ANY [role=status] — including
    // the in-app catalog-loading banner — so on slow API wake-up this
    // guard wiped the live React app (page flashed, then black).
    if (!root.querySelector('[aria-label="جاري تحميل حراز ستور"]')) return;
    if (root.querySelector('header, main, footer, form')) return;
    root.innerHTML =
      '<div style="min-height:100dvh;display:grid;place-items:center;background:#0F1114;color:#F5F7FA;font-family:system-ui,sans-serif;text-align:center;padding:24px">' +
      '<div><div style="font-size:26px;font-weight:800;letter-spacing:.04em">HARRAZ STORE</div>' +
      '<p style="color:#C7CDD6">حصلت مشكلة في تحميل الصفحة. جرّب إعادة التحميل، أو كلمنا واتساب.</p>' +
      '<p><button id="harraz-retry" style="background:#4A2C1A;color:#fff;border:1px solid #A97A56;border-radius:10px;padding:12px 22px;font-size:16px;cursor:pointer">إعادة التحميل</button></p>' +
      '<p><a href="/" style="color:#C7CDD6">الرئيسية</a> · ' +
      '<a href="https://wa.me/201043374349" style="color:#C7CDD6">واتساب المتجر</a></p>' +
      '</div></div>';
    var b = document.getElementById("harraz-retry");
    if (b) b.addEventListener("click", function () {
      try { sessionStorage.removeItem(KEY); } catch (e) {}
      killSW().then(function () {
        var u = new URL(window.location.href);
        u.searchParams.set("fresh", String(Date.now()));
        window.location.replace(u.toString());
      });
    });
  }
  window.addEventListener("error", function (e) {
    var t = e && e.target;
    if (t && (t.tagName === "SCRIPT" || t.tagName === "LINK")) setTimeout(showFallback, 500);
  }, true);
  setTimeout(showFallback, 20000);
})();
