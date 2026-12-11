// Cleanup Service Worker from pre-split layout: unregister so /dict/ and /stories/ act as independent PWAs.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("phrases-app-")).map((k) => caches.delete(k))))
      .then(() => self.registration.unregister())
  );
});
