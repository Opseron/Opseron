/**
 * SW Kill Switch
 *
 * This service worker is served at the OLD domain (auth.localhost, *.localhost)
 * to forcibly unregister any stale service workers and clear all caches.
 *
 * Once a browser visits auth.localhost, this SW installs, wipes everything,
 * then unregisters itself. The user never needs to manually clear anything.
 */

self.addEventListener("install", (event) => {
  // Skip waiting — take control immediately without waiting for old SW to die
  self.skipWaiting();
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.map((key) => {
        console.log("[SW-KILL] Deleting cache:", key);
        return caches.delete(key);
      }))
    )
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    self.clients.claim().then(() => {
      // Notify all open tabs to reload so they pick up the new domain
      return self.clients.matchAll({ type: "window" }).then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: "SW_KILLED", redirect: "http://auth.opseron.local/login" });
        });
      });
    }).then(() => {
      // Unregister this kill-switch SW itself — leaves the browser clean
      return self.registration.unregister();
    })
  );
});

// Pass all fetches through — don't intercept anything
self.addEventListener("fetch", () => {});
