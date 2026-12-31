// 圏外でも開けるように、画面の部品だけを端末に置く。記録そのものは localStorage 側。
const CACHE = 'taxi-kiroku-20';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'map.js', 'weather.js', 'sync.js', 'config.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith('taxi-kiroku-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const host = new URL(e.request.url).hostname;
  if (e.request.method !== "GET") return;
  // 数字の書体も端末に置き、圏外でも同じ見た目にする
  if (host === "fonts.googleapis.com" || host === "fonts.gstatic.com" || host === "cdnjs.cloudflare.com") {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })));
    return;
  }
  if (new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
