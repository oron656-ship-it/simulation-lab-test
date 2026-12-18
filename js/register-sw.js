/* Register the service worker for the current GitHub Pages subpath. */
(function () {
  "use strict";
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", function () {
    navigator.serviceWorker.register("./service-worker.js").catch(function (error) {
      console.warn("Service worker registration failed:", error);
    });
  }, { once: true });
})();
