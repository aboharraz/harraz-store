/* Boot guard v60 — SAFE restore (2026-12-18, owner order: keep it,
   but fix it right).
   Hard rules, learned from the black-screen rounds:
   1. NEVER wipe/replace #root or its content. A live app is untouchable.
   2. NEVER reload/navigate automatically. Reload is a user tap only.
   3. NEVER clear caches on load. Leftover service workers are
      unregistered silently; the next navigation is fresh on its own.
   It intervenes only in two proven-dead states:
   A. True hang: after 25s the static loading shell is STILL the sole
      content and the app never marked itself booted -> append a retry
      box inside the shell (the shell's own links stay).
   B. Crash-to-black: the app booted, then #root stayed completely
      empty for 3+ seconds -> append an overlay to <body> (not #root)
      with retry/home/WhatsApp. If the app repopulates, it removes
      itself. Transient empty states during routing never trigger it. */
(function () {
  "use strict";
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
      navigator.serviceWorker.getRegistrations().then(function (rs) {
        rs.forEach(function (r) { r.unregister(); });
      }).catch(function () {});
    }
  } catch (e) { /* never block boot */ }

  function root() { return document.getElementById("root"); }
  function shell() { return document.getElementById("harraz-boot-shell"); }
  function appAlive() {
    var r = root();
    if (!r) return false;
    if (r.dataset && r.dataset.booted) return true;
    return !!r.querySelector("header, main, footer, form");
  }
  function trueHang() {
    var r = root();
    return !!r && !!shell() && !appAlive();
  }

  var fallbackShown = false;
  function showHangFallback() {
    if (fallbackShown || !trueHang()) return;
    fallbackShown = true;
    var box = document.createElement("div");
    box.id = "harraz-boot-fallback";
    box.innerHTML =
      '<p style="color:#C7CDD6;margin-top:18px">التحميل طول شوية. لو فضلت كده، جرّب إعادة التحميل.</p>' +
      '<p><button id="harraz-boot-retry" style="background:#4A2C1A;color:#fff;border:1px solid #A97A56;border-radius:10px;padding:12px 22px;font-size:16px;cursor:pointer">إعادة التحميل</button></p>';
    shell().appendChild(box);
    var b = document.getElementById("harraz-boot-retry");
    if (b) b.addEventListener("click", function () { window.location.reload(); });
  }
  setTimeout(showHangFallback, 25000);
  window.addEventListener("error", function (e) {
    var t = e && e.target;
    if (t && (t.tagName === "SCRIPT" || t.tagName === "LINK")) {
      setTimeout(showHangFallback, 3000);
    }
  }, true);

  var emptyStreak = 0;
  var overlay = null;
  function rootEmpty() {
    var r = root();
    if (!r || shell()) return false;
    return !r.querySelector("header, main, footer, form, a, button") &&
      !(r.textContent || "").trim();
  }
  function crashCheck() {
    if (rootEmpty()) {
      emptyStreak += 1;
      if (emptyStreak >= 3 && !overlay) {
        overlay = document.createElement("div");
        overlay.id = "harraz-crash-overlay";
        overlay.setAttribute("style",
          "position:fixed;inset:0;z-index:9999;display:grid;place-items:center;" +
          "background:#0F1114;color:#F5F7FA;font-family:system-ui,sans-serif;text-align:center;padding:24px");
        overlay.innerHTML =
          '<div><div style="font-size:26px;font-weight:800;letter-spacing:.04em">HARRAZ STORE</div>' +
          '<p style="color:#C7CDD6">حصلت مشكلة في عرض الصفحة. جرّب إعادة التحميل، أو ارجع للرئيسية، أو كلمنا واتساب.</p>' +
          '<p><button id="harraz-crash-retry" style="background:#4A2C1A;color:#fff;border:1px solid #A97A56;border-radius:10px;padding:12px 22px;font-size:16px;cursor:pointer">إعادة التحميل</button></p>' +
          '<p><a href="/" style="color:#C7CDD6">الرئيسية</a> · ' +
          '<a href="https://wa.me/201043374349" style="color:#C7CDD6">واتساب المتجر</a></p></div>';
        document.body.appendChild(overlay);
        var b = document.getElementById("harraz-crash-retry");
        if (b) b.addEventListener("click", function () { window.location.reload(); });
      }
    } else {
      emptyStreak = 0;
      if (overlay) { overlay.remove(); overlay = null; }
    }
  }
  setInterval(crashCheck, 1000);
})();
