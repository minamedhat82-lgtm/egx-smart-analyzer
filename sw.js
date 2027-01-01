/* EGX Phoenix Screener Service Worker v14
 * - HTML & navigation & live JSON (including track_record.json & news.json): network-first with offline cache fallback
 *   so users ALWAYS see updated code & prices immediately when online.
 * - Normalizes cache keys (strips ?t=... cache-busting query params) so offline fallback always hits.
 * - Static icons/manifest: stale-while-revalidate.
 */
const CACHE_NAME = "egx-analyzer-v14";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // Skip cross-origin API calls (e.g. live TradingView Scanner POST/GET)
  if (url.origin !== self.location.origin) return;

  // Network-first for HTML pages and JSON data files
  const isDocOrData =
    req.mode === "navigate" ||
    url.pathname.endsWith("/") ||
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith(".json");

  if (isDocOrData) {
    const cacheKey = url.origin + url.pathname;
    event.respondWith(
      fetch(req, { cache: "no-store" })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(cacheKey, copy));
          }
          return res;
        })
        .catch(() => caches.match(cacheKey).then((m) => m || caches.match(req, { ignoreSearch: true })))
    );
    return;
  }

  // Static assets (icons, manifest): stale-while-revalidate
  event.respondWith(
    caches.match(req).then((cached) => {
      const net = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || net;
    })
  );
});
