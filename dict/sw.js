// Offline Service Worker for Phrase Dictionary (/english-phrases/dict/)
const BUILD = "1e247478bc";
const APP_CACHE = "phrases-dict-" + BUILD;
const AUDIO_CACHE = "phrases-audio-v1";
const SITE_ROOT = new URL("../", self.location).pathname;
const APP_FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon.svg",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png",
  "../app.css",
  "../mnemonic.css",
  "../mnemonic.js",
  "../search.js",
  "../dict.js",
  "../data.js"
];

self.addEventListener("install", (ev) => {
  // cache: "reload" so a new build never stores an old data.js from the browser's HTTP cache
  ev.waitUntil(caches.open(APP_CACHE).then((c) => c.addAll(APP_FILES.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith("phrases-dict-") && k !== APP_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (ev) => {
  const req = ev.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(SITE_ROOT)) return;

  if (url.pathname.startsWith(SITE_ROOT + "audio/") && url.pathname.endsWith(".mp3")) {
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

  // Saved copy first: the page opens at once, also offline and when Back reloads it.
  // A new build arrives with a new sw.js, which stores the new files and is used from the next opening.
  ev.respondWith(
    caches.open(APP_CACHE).then((c) => c.match(req, { ignoreSearch: true })).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) {
        const clone = res.clone();
        caches.open(APP_CACHE).then((c) => c.put(req, clone)).catch(() => {});
      }
      return res;
    }))
  );
});
