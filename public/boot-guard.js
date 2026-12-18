/* Boot guard v57: if a stale shell/chunk leaves the loading screen up,
   clear caches + SW once and reload fresh. External file (CSP script-src 'self'). */
(function () {
  var KEY = "harraz.boot-recovery";
  function recoveredRecently() {
    try { return Date.now() - Number(sessionStorage.getItem(KEY) || 0) < 120000; } catch (e) { return false; }
  }
  function recover() {
    if (recoveredRecently()) { showManual(); return; }
    try { sessionStorage.setItem(KEY, String(Date.now())); } catch (e) {}
    var jobs = [];
    if (window.caches) jobs.push(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }).catch(function () {}));
    if (navigator.serviceWorker) jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); }).catch(function () {}));
    Promise.all(jobs).then(function () {
      var u = new URL(window.location.href);
      u.searchParams.set("fresh", String(Date.now()));
      window.location.replace(u.toString());
    });
  }
  function showManual() {
    var root = document.getElementById("root");
    if (!root || root.dataset.booted) return;
    root.innerHTML = '<div style="min-height:100dvh;display:grid;place-items:center;background:#0F1114;color:#F5F7FA;font-family:system-ui,sans-serif;text-align:center;padding:24px"><div><div style="font-size:26px;font-weight:800">HARRAZ STORE</div><p>حصلت مشكلة في تحميل الصفحة.</p><button id="harraz-retry" style="background:#4A2C1A;color:#fff;border:1px solid #A97A56;border-radius:10px;padding:12px 22px;font-size:16px">إعادة التحميل</button></div></div>';
    var b = document.getElementById("harraz-retry");
    if (b) b.addEventListener("click", function () { try { sessionStorage.removeItem(KEY); } catch (e) {} recover(); });
  }
  window.addEventListener("error", function (e) {
    var t = e && e.target;
    if (t && (t.tagName === "SCRIPT" || t.tagName === "LINK")) recover();
  }, true);
  window.addEventListener("unhandledrejection", function (e) {
    var m = String((e && e.reason && e.reason.message) || e.reason || "");
    if (/chunk|dynamically imported|Loading/i.test(m)) recover();
  });
  setTimeout(function () {
    var root = document.getElementById("root");
    if (root && root.querySelector('[role="status"]')) recover();
  }, 9000);
})();
