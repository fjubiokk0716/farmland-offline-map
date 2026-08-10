const SHELL_CACHE = "app-shell-v1";
const TILE_CACHE = "map-tiles-v1";

const SHELL_FILES = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./twd97.js",
  "./manifest.json",
  "./parcels.geojson",
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css",
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_FILES)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names
          .filter((n) => n !== SHELL_CACHE && n !== TILE_CACHE)
          .map((n) => caches.delete(n))
      )
    )
  );
  self.clients.claim();
});

function isTileRequest(url) {
  return url.hostname === "wmts.nlsc.gov.tw";
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  if (isTileRequest(url)) {
    // 地图图砖：快取优先，没有快取才连网抓，抓到就存起来
    event.respondWith(
      caches.open(TILE_CACHE).then((cache) =>
        cache.match(event.request).then((cached) => {
          if (cached) return cached;
          return fetch(event.request)
            .then((resp) => {
              if (resp && resp.ok) cache.put(event.request, resp.clone());
              return resp;
            })
            .catch(() => cached);
        })
      )
    );
    return;
  }

  // App 本身的檔案：快取優先，回退連網
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});
