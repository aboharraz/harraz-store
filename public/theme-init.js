/* Theme before first paint (no flash): explicit saved choice wins,
   otherwise follow the visitor's device setting. External file because
   the CSP is script-src 'self' — an inline script would be blocked. */
(function () {
  var saved = null;
  try { saved = localStorage.getItem("harraz-theme"); } catch (e) {}
  var theme = saved === "light" || saved === "dark" ? saved
    : (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
})();
