/* Register and explicitly check for a fresh service worker on each app launch. */
(function () {
  "use strict";
  if (!("serviceWorker" in navigator)) return;

  window.addEventListener("load", function () {
    navigator.serviceWorker.register("./service-worker.js")
      .then(function (registration) {
        // Force an update check without clearing any local application data.
        return registration.update();
      })
      .catch(function (error) {
        console.warn("Service worker update check failed:", error);
      });
  }, { once: true });
})();
