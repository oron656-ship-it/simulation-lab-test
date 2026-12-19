/* Offline application shell cache. Bump CACHE_VERSION when app assets change. */
"use strict";

const CACHE_VERSION = "simulation-lab-shell-v8-error-diagnostics";
const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js?simulation-lab-cors=1";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./styles.css?v=orientation-layout-2",
  "./manual-controls.css?v=orientation-layout-2",
  "./js/viewport.js?v=safari-visible-layout-1",
  "./js/axes.js?v=axes-bidirectional-lines-6",
  "./js/camera.js?v=component-framing-1",
  "./js/scene.js?v=focus-components-2",
  "./js/ui.js?v=rotation-9",
  "./js/storage.js?v=safari-idb-save-2",
  "./js/connectors.js?v=connector-graph-1",
  "./js/components.js?v=mobile-placement-connection-2",
  "./js/main.js?v=local-storage-autosave-1"
];

self.addEventListener("install", function (event) {
  event.waitUntil((async function () {
    const cache = await caches.open(CACHE_VERSION);

    // Install the complete same-origin application shell before activating.
    await cache.addAll(APP_SHELL);

    // Fetch Three.js with CORS so the browser can expose runtime error details.
    // The CORS-readable response is also safe to reuse for the crossorigin script tag.
    const threeResponse = await fetch(new Request(THREE_URL, {
      mode: "cors",
      credentials: "omit"
    }));
    if (!threeResponse || !threeResponse.ok || threeResponse.type === "opaque") {
      throw new Error("Unable to cache the CORS-readable Three.js runtime.");
    }
    await cache.put(THREE_URL, threeResponse);

    await self.skipWaiting();
  })());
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
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then(function (cache) {
            cache.put(new URL("./index.html", self.registration.scope).href, copy);
          });
        }
        return response;
      }).catch(async function () {
        const shellUrl = new URL("./index.html", self.registration.scope).href;
        return (await caches.match(shellUrl)) ||
          (await caches.match("./index.html")) ||
          new Response("האפליקציה עדיין לא נשמרה לשימוש ללא אינטרנט. פתח אותה פעם אחת עם חיבור לאינטרנט.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" }
          });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(function (cached) {
      if (cached) return cached;
      return fetch(request).then(function (response) {
        if (response && (response.ok || response.type === "opaque")) {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then(function (cache) {
            cache.put(request, copy);
          });
        }
        return response;
      });
    })
  );
});
