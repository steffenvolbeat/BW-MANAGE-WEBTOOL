/**
 * Run in the document head in development only. This must not depend on React
 * hydration: a legacy worker may be serving the JavaScript that would repair it.
 * Only disposable BW-Manage response caches and our root worker are touched.
 */
export interface DevelopmentCacheCleanupState {
  interacted: boolean;
  reloadRequested: boolean;
  refreshDeferred: boolean;
}

declare global {
  interface Window {
    __bwDevelopmentCacheCleanup?: DevelopmentCacheCleanupState;
  }
}

export const DEVELOPMENT_CACHE_CLEANUP_SCRIPT = String.raw`
(function () {
  if (!("serviceWorker" in navigator) || window.__bwDevelopmentCacheCleanup) return;
  var reloadKey = "bw-manage-dev-worker-cleared-v12";
  var state = { interacted: false, reloadRequested: false, refreshDeferred: false };
  window.__bwDevelopmentCacheCleanup = state;
  function ownWorker(worker) {
    if (!worker) return false;
    try {
      var url = new URL(worker.scriptURL, window.location.href);
      return url.origin === window.location.origin && url.pathname === "/sw.js";
    } catch (_) { return false; }
  }
  var controlled = ownWorker(navigator.serviceWorker.controller);
  var events = ["input", "change", "pointerdown", "keydown"];
  function interacted() { state.interacted = true; }
  events.forEach(function (event) { document.addEventListener(event, interacted, true); });
  Promise.resolve().then(function () {
    return navigator.serviceWorker.getRegistrations();
  }).then(function (registrations) {
    return Promise.all(registrations.filter(function (registration) {
      return registration.scope === window.location.origin + "/" &&
        [registration.active, registration.waiting, registration.installing].some(ownWorker);
    }).map(function (registration) { return registration.unregister(); }));
  }).then(function () {
    if (!("caches" in window)) return;
    return window.caches.keys().then(function (names) {
      return Promise.all(names.filter(function (name) {
        return name.indexOf("bw-manage-static-") === 0 || name.indexOf("bw-manage-pages-") === 0;
      }).map(function (name) { return window.caches.delete(name); }));
    });
  }).then(function () {
    if (!controlled) return;
    var editing = document.activeElement && document.activeElement.matches(
      "input:not([type=search]), textarea, [contenteditable=true]"
    );
    if (state.interacted || editing) {
      state.refreshDeferred = true;
      // Also stop the later React fallback from refreshing an edited page.
      try { sessionStorage.setItem(reloadKey, "1"); } catch (_) {}
      return;
    }
    try { if (sessionStorage.getItem(reloadKey) === "1") return; } catch (_) {}
    state.reloadRequested = true;
    try { sessionStorage.setItem(reloadKey, "1"); } catch (_) {}
    window.location.reload();
  }).catch(function (error) {
    console.warn("[pwa] Entwicklungs-Cache konnte nicht bereinigt werden:", error);
  }).finally(function () {
    events.forEach(function (event) { document.removeEventListener(event, interacted, true); });
  });
})();
`;
