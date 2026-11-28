/*
 * Service worker for Deepstash Learning.
 *
 * Caches the app shell plus every card deck file for full offline use after
 * the first load. The deck list is NOT hardcoded here — it's read from
 * cards/manifest.json at install time, so adding a new deck file never
 * requires touching this file; just rerun scripts/build-manifest.py and
 * bump CACHE_VERSION below when you want existing installs to pick up
 * the change immediately.
 */

var CACHE_VERSION = "v3";
var CACHE_NAME = "deepstash-" + CACHE_VERSION;

var SHELL_FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.json",
  "./icons/icon-32.png",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./cards/manifest.json"
];

function cardUrls() {
  return fetch("./cards/manifest.json")
    .then(function (r) { return r.ok ? r.json() : []; })
    .then(function (files) {
      return (files || []).map(function (f) { return "./cards/" + f; });
    })
    .catch(function () { return []; });
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    cardUrls().then(function (deckUrls) {
      var allUrls = SHELL_FILES.concat(deckUrls);
      return caches.open(CACHE_NAME).then(function (cache) {
        return Promise.all(
          allUrls.map(function (url) {
            return cache.add(url).catch(function (err) {
              console.warn("sw: failed to cache", url, err);
            });
          })
        );
      });
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys
          .filter(function (key) { return key !== CACHE_NAME; })
          .map(function (key) { return caches.delete(key); })
      );
    })
  );
  self.clients.claim();
});

// Network-first for same-origin GET requests, falling back to the cache
// when offline. This matters specifically for cards/manifest.json and the
// deck JSON files: a cache-first strategy would keep serving a stale deck
// list/content for a full extra visit after a new batch is published (the
// app would need to be opened twice before new cards appeared). Network-
// first means "online -> always the latest decks, refreshing the cache as
// it goes" and "offline -> whatever was cached on the last successful
// online visit," which is the one dependency-on-the-laptop tradeoff this
// app is designed around.
self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then(function (resp) {
        if (resp && resp.ok) {
          var clone = resp.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(req, clone); });
        }
        return resp;
      })
      .catch(function () { return caches.match(req); })
  );
});
