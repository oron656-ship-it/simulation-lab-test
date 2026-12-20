/* Offline application shell cache. Bump CACHE_VERSION when app assets change. */
"use strict";

const CACHE_VERSION = "simulation-lab-shell-v18-user-approved-updates";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./styles.css?v=orientation-layout-2",
  "./manual-controls.css?v=right-side-layout-1",
  "./js/viewport.js?v=safari-visible-layout-1",
  "./js/vendor/three.min.js?v=three-0.160.0-local",
  "./js/axes.js?v=axes-bidirectional-lines-6",
  "./js/camera.js?v=pinch-camera-fix-2",
  "./js/scene.js?v=focus-components-2",
  "./js/ui.js?v=rotation-9",
  "./js/storage.js?v=safari-idb-save-2",
  "./js/connectors.js?v=connector-graph-1",
  "./js/components.js?v=local-save-protection-1",
  "./js/main.js?v=local-storage-autosave-1",
  "./js/register-sw.js?v=user-approved-update-1"
];

self.addEventListener("install", function (event) {
  event.waitUntil((async function () {
    const cache = await caches.open(CACHE_VERSION);

    // Install the complete same-origin application shell before activating.
    await cache.addAll(APP_SHELL);

    // Wait for explicit user approval before activating an update.
  })());
});

self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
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
  const isSameOrigin = url.origin === self.location.origin;
  if (!isSameOrigin) return;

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

  // Always try the network first for the camera module so installed PWAs
  // receive camera fixes without relying on a previously cached JavaScript file.
  if (url.pathname.endsWith("/js/camera.js")) {
    event.respondWith(
      fetch(request).then(async function (response) {
        if (!response || !response.ok) throw new Error("Camera module network response was not OK");
        const cache = await caches.open(CACHE_VERSION);
        await cache.put(request, response.clone());
        return response;
      }).catch(async function () {
        return (await caches.match(request)) ||
          (await caches.match(new URL("./js/camera.js?v=pinch-camera-fix-2", self.registration.scope).href)) ||
          new Response("קובץ המצלמה אינו זמין כרגע.", {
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
