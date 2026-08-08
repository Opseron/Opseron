/**
 * Opseron ERP — Service Worker (optional asset; the shell does NOT register this file).
 *
 * Kept in `public/` so it can be re-enabled later. The app unregisters any existing
 * worker on load — see `src/registerSW.ts`.
 *
 * Strategy:
 *  - Static assets (JS/CSS/fonts/images/manifest): Cache-first with network fallback
 *  - API calls (/api/ or service ports): Network-first with cache fallback (offline support)
 *  - Navigation requests: Network-first, fallback to cached shell
 */

/** Opseron service worker — log prefix (DevTools console). */
const SW_LOG = "[Opseron]";

// Bump when shell, auth, or API caching rules change. Uses 0.0x line (legacy Revo SW used 0.01).
const CACHE_VERSION = "0.02";
const STATIC_CACHE = `opseron-static-${CACHE_VERSION}`;
const API_CACHE = `opseron-api-${CACHE_VERSION}`;

// Static assets to pre-cache on install
const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/manifest.json",
];

// Patterns that indicate an API call (network-first)
const API_PATTERNS = [
  /\/api\//,
  /:3\d{3}\//,  // service ports like :3009, :3011, etc.
];

// Auth endpoints that must NEVER be intercepted by the SW — always go direct to network
const AUTH_BYPASS = [
  /\/api\/auth\/refresh/,
  /\/api\/auth\/validate/,
  /\/api\/auth\/login/,
  /\/api\/auth\/logout/,
  /\/api\/auth\/register/,
  /\/api\/auth\/me/,
];

// Stats/analytics endpoints — network-only, never cache (avoids stale 500s)
const STATS_BYPASS = [
  /\/api\/finance\/stats\//,
  /\/api\/leads\/metrics\//,
  /\/api\/hr\/stats\//,
  /\/api\/crm\/stats\//,
  /\/api\/marketing\/stats\//,
  /\/api\/procurement\/stats\//,
];

// ── Install: pre-cache static shell ──────────────────────────────────────────
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => {
      return cache.addAll(PRECACHE_URLS).catch((err) => {
        console.warn(`${SW_LOG} Pre-cache failed for some URLs:`, err);
      });
    }).then(() => self.skipWaiting())
  );
});

// ── Activate: clean up old caches and immediately take control ───────────────
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== STATIC_CACHE && k !== API_CACHE)
          .map((k) => {
            console.log(`${SW_LOG} Deleting cache (purge legacy Revo or prior Opseron):`, k);
            return caches.delete(k);
          })
      )
    // Claim all open tabs immediately — no reload needed for the new SW to take effect.
    // This is what prevents users from ever being stuck on a stale SW version.
    ).then(() => self.clients.claim())
  );
});

// ── Fetch: routing strategy ───────────────────────────────────────────────────
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Auth endpoints: NEVER intercept — always pass straight to network
  if (AUTH_BYPASS.some((p) => p.test(url.href))) {
    return; // let browser handle it natively
  }

  // Stats/analytics endpoints: NEVER cache — always network-only to avoid stale 500s
  if (STATS_BYPASS.some((p) => p.test(url.href))) {
    return; // let browser handle it natively
  }

  // Skip non-GET for caching (mutations go to offline queue)
  if (request.method !== "GET") {
    if (isApiRequest(url)) {
      event.respondWith(handleMutation(request));
    }
    return;
  }

  // API calls: network-first with cache fallback
  if (isApiRequest(url)) {
    event.respondWith(networkFirst(request, API_CACHE));
    return;
  }

  // Static assets (JS, CSS, images, fonts, manifest): cache-first
  if (isStaticAsset(url)) {
    event.respondWith(cacheFirst(request, STATIC_CACHE));
    return;
  }

  // Navigation (HTML): network-first, fallback to cached shell
  if (request.mode === "navigate") {
    event.respondWith(navigationHandler(request));
    return;
  }
});

function isApiRequest(url) {
  return API_PATTERNS.some((p) => p.test(url.href));
}

function isStaticAsset(url) {
  return /\.(js|css|woff2?|ttf|otf|png|jpg|jpeg|svg|ico|webp|json)$/.test(url.pathname);
}

// ── Strategy: cache-first ─────────────────────────────────────────────────────
async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok && response.type !== "opaque" && response.type !== "error") {
      const responseToCache = response.clone();
      caches.open(cacheName).then((cache) => {
        cache.put(request, responseToCache).catch(() => {});
      });
    }
    return response;
  } catch {
    return new Response("Offline", { status: 503 });
  }
}

// ── Strategy: network-first with cache fallback ───────────────────────────────
async function networkFirst(request, cacheName) {
  try {
    const response = await fetch(request.clone());
    // Only cache successful, same-origin or CORS responses — never opaque or error responses.
    // Clone BEFORE any body consumption to avoid "body already used" NetworkError.
    if (
      response.ok &&
      response.status >= 200 &&
      response.status < 300 &&
      response.type !== "opaque" &&
      response.type !== "error"
    ) {
      const responseToCache = response.clone();
      caches.open(cacheName).then((cache) => {
        cache.put(request, responseToCache).catch(() => {
          // Silently ignore — cache is best-effort, never block the response
        });
      });
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) {
      const headers = new Headers(cached.headers);
      headers.set("X-Opseron-SW-Cache", "true");
      return new Response(cached.body, { status: cached.status, headers });
    }
    return new Response(JSON.stringify({ error: "OFFLINE", cached: false }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }
}

// ── Strategy: navigation handler ─────────────────────────────────────────────
async function navigationHandler(request) {
  try {
    const response = await fetch(request);
    if (response.ok && response.type !== "opaque") {
      const cache = await caches.open(STATIC_CACHE);
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const cached = await caches.match("/index.html") || await caches.match("/");
    if (cached) return cached;
    return new Response("<h1>You are offline</h1>", {
      headers: { "Content-Type": "text/html" },
    });
  }
}

// ── Offline mutation queue ────────────────────────────────────────────────────
async function handleMutation(request) {
  try {
    return await fetch(request.clone());
  } catch {
    await queueOfflineMutation(request);
    return new Response(
      JSON.stringify({ queued: true, message: "Request queued for sync when online" }),
      { status: 202, headers: { "Content-Type": "application/json" } }
    );
  }
}

async function queueOfflineMutation(request) {
  try {
    const body = await request.text();
    const entry = {
      id: Date.now() + Math.random(),
      url: request.url,
      method: request.method,
      headers: Object.fromEntries(request.headers.entries()),
      body,
      timestamp: new Date().toISOString(),
    };
    const clients = await self.clients.matchAll();
    clients.forEach((client) => {
      client.postMessage({ type: "QUEUE_MUTATION", payload: entry });
    });
  } catch (err) {
    console.warn(`${SW_LOG} Failed to queue mutation:`, err);
  }
}

// ── Background sync: flush offline queue ─────────────────────────────────────
self.addEventListener("sync", (event) => {
  if (event.tag === "flush-offline-queue") {
    event.waitUntil(flushOfflineQueue());
  }
});

async function flushOfflineQueue() {
  const clients = await self.clients.matchAll();
  clients.forEach((client) => {
    client.postMessage({ type: "FLUSH_OFFLINE_QUEUE" });
  });
}

// ── Message handler ───────────────────────────────────────────────────────────
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
  if (event.data?.type === "CACHE_RECORD") {
    const { url, data } = event.data.payload;
    caches.open(API_CACHE).then((cache) => {
      cache.put(
        new Request(url),
        new Response(JSON.stringify(data), {
          headers: { "Content-Type": "application/json" },
        })
      ).catch((err) => {
        console.warn(`${SW_LOG} cache.put failed:`, err);
      });
    });
  }
});
