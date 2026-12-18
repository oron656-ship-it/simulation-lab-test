/* Offline application shell cache. Bump CACHE_VERSION when app assets change. */
"use strict";

const CACHE_VERSION = "simulation-lab-shell-v1";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./styles.css?v=safari-visible-layout-1",
  "./manual-controls.css?v=forward-backward-1",
  "./js/viewport.js?v=safari-visible-layout-1",
  "./js/axes.js?v=axes-bidirectional-lines-6",
  "./js/camera.js?v=camera-module-1",
  "./js/scene.js?v=camera-module-2",
  "./js/ui.js?v=rotation-9",
  "./js/storage.js?v=safari-idb-save-2",
  "./js/components.js?v=y-floor-resize-1",
  "./js/main.js?v=local-storage-autosave-1"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(function (cache) {
      return cache.addAll(APP_SHELL);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (key) {
        return key.startsWith("simulation-lab-") && key !== CACHE_VERSION;
      }).map(function (key) { return caches.delete(key); }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (event) {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const isThreeCDN = url.origin === "https://cdn.jsdelivr.net";
  const isSameOrigin = url.origin === self.location.origin;
  if (!isSameOrigin && !isThreeCDN) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then(function (response) {
        const copy = response.clone();
        caches.open(CACHE_VERSION).then(function (cache) { cache.put("./index.html", copy); });
        return response;
      }).catch(function () {
        return caches.match("./index.html");
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(function (cached) {
      if (cached) return cached;
      return fetch(request).then(function (response) {
        if (response && response.ok && (isSameOrigin || isThreeCDN)) {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then(function (cache) { cache.put(request, copy); });
        }
        return response;
      });
    })
  );
});
