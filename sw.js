// Offline Service Worker for English Phrases (Dictionary + Stories)
const BUILD = "97dbb5df79";
const APP_CACHE = "phrases-app-" + BUILD;
const AUDIO_CACHE = "phrases-audio-v1";
const SCOPE = new URL("./", self.location).pathname;
const APP_FILES = [
  "./",
  "./index.html",
  "./stories.html",
  "./app.css",
  "./reader.css",
  "./search.js",
  "./dict.js",
  "./reader.js",
  "./data.js",
  "./stories-data.js",
  "./manifest.webmanifest",
  "./icon.svg",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png"
];

self.addEventListener("install", (ev) => {
  ev.waitUntil(caches.open(APP_CACHE).then((c) => c.addAll(APP_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith("phrases-app-") && k !== APP_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (ev) => {
  const req = ev.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Reuse the 8,662-word dictionary data.js already cached on this device (stale-while-revalidate)
  if (url.pathname.endsWith("/english-words-dictionary/data.js")) {
    ev.respondWith(
      caches.match(req, { ignoreSearch: true }).then((hit) => {
        const net = fetch(req).then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(APP_CACHE).then((c) => c.put(req, clone)).catch(() => {});
          }
          return res;
        });
        if (hit) { ev.waitUntil(net.catch(() => {})); return hit; }
        return net;
      })
    );
    return;
  }

  // Only manage files inside this site's scope (leave /english-words-dictionary/audio/*.mp3 to reader.js + dict-audio-v1)
  if (!url.pathname.startsWith(SCOPE)) return;

  // Phrase audio: cache-first
  if (/\/audio\/[^/]+\.mp3$/.test(url.pathname)) {
    ev.respondWith(
      caches.open(AUDIO_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  // App files: network-first, fallback to cache
  ev.respondWith(
    fetch(req).then((res) => {
      if (res.ok) {
        const clone = res.clone();
        caches.open(APP_CACHE).then((c) => c.put(req, clone)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
