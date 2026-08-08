/**
 * PWA / service worker policy
 *
 * Registration of `/sw.js` is intentionally disabled. Cached shell + auth flows
 * caused hard-to-debug production issues; the app runs as a normal SPA (network-first).
 *
 * On load we unregister any existing worker so tabs that previously registered
 * `sw.js` stop using stale caches without asking users to clear anything.
 *
 * To bring PWA/offline support back: restore registration in this file, uncomment
 * registration in `index.html`, and verify `public/sw.js` strategies.
 */

export function registerSW(): void {
  if (!("serviceWorker" in navigator)) return;

  const unregisterAll = () => {
    void navigator.serviceWorker.getRegistrations().then((regs) =>
      Promise.all(regs.map((r) => r.unregister()))
    );
  };

  if (document.readyState === "complete") unregisterAll();
  else window.addEventListener("load", unregisterAll, { once: true });
}
