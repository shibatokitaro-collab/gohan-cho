// 圏外でも開けるように、画面の部品だけを端末に置く。記録そのものは localStorage 側。
// 公開のたびに番号を上げる。番号が変わると、端末が全部の部品を取り直してから入れ替える（app.js が読み直す）。
const CACHE = 'taxi-kiroku-45', FONTS = 'taxi-fonts';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'map.js', 'weather.js', 'calls.js', 'nav.js', 'sync.js', 'config.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
// 途中の保管（配信側は10分）を避けて取り、1つでも欠けたら入れ替えない
const take = async (c, f) => { const r = await fetch(`${f}?v=${CACHE}`, { cache: 'reload' }); if (!r.ok) throw new Error(f); await c.put(f, r); };
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f => take(c, f)))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith('taxi-kiroku-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const { hostname, origin } = new URL(e.request.url);
  // 数字の書体も端末に置き、圏外でも同じ見た目にする
  if (hostname === 'fonts.googleapis.com' || hostname === 'fonts.gstatic.com' || hostname === 'cdnjs.cloudflare.com') {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { const copy = r.clone(); caches.open(FONTS).then(c => c.put(e.request, copy)); return r; })));
    return;
  }
  if (origin !== location.origin) return;
  // 部品は同じ版でそろえるため、端末に置いたものを先に使う
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(hit => hit || fetch(e.request)));
});
