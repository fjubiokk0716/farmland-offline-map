// 讓 farm-nav.html 在沒網路時也能開啟：有網路用最新版（並更新快取），沒網路或很慢就用上次的快取
const C = 'farm-nav-v1';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.add(new Request('farm-nav.html', { cache: 'reload' }))).catch(() => {})); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.endsWith('/farm-nav.html')) return;
  e.respondWith((async () => {
    const c = await caches.open(C), key = new Request(u.origin + u.pathname);
    try {
      const r = await Promise.race([fetch(e.request), new Promise((_, j) => setTimeout(() => j(new Error('slow')), 5000))]);
      if (r && r.ok) { c.put(key, r.clone()); return r; }
    } catch (x) {}
    return (await c.match(key)) || fetch(e.request);
  })());
});
