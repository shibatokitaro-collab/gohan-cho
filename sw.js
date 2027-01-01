/* おみせ帖：通知の受け取りと、圏外でもひらけるようにする係
   ・画面（index.html）はいつも新しいものを読みに行く。つながらないときだけ 前に残したものを出す
   ・?v= の付いたファイル・部品（CDN）・自分たちの写真は 端末に残して使い回す
   ・レシピ帖（recipe/）の画面と、データ・Google のものには さわらない */
const SHELL = 'omise-shell-v1', PHOTO = 'omise-photo-v1';
const BASE = new URL('./', self.location).href;
const CDN = ['cdn.jsdelivr.net', 'unpkg.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const PHOTO_MAX = 400;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// どう扱うか：'asset' / 'photo' / null（さわらない）
function kindOf(u) {
  if (u.href.startsWith(BASE)) {
    const p = u.href.slice(BASE.length);
    if (/^(recipe|supabase|tools)\//.test(p) || /^sw\.js/.test(p)) return null;
    return u.searchParams.has('v') || /^(icons\/|manifest\.webmanifest)/.test(p) ? 'asset' : null;
  }
  if (CDN.includes(u.hostname)) return 'asset';
  if (/\.supabase\.co$/.test(u.hostname) && u.pathname.startsWith('/storage/v1/object/sign/photos/')) return 'photo';
  return null;
}

async function fromAsset(u, ev) {
  const c = await caches.open(SHELL), hit = await c.match(u.href);
  const get = async () => {
    const r = await fetch(u.href, u.origin === self.location.origin ? {} : { mode: 'cors', credentials: 'omit' });
    if (r.ok) await c.put(u.href, r.clone());
    return r;
  };
  if (!hit) return get();
  // 版の決まっていない部品だけ うしろで新しくしておく
  if (/supabase-js@2$/.test(u.pathname)) ev.waitUntil(get().catch(() => {}));
  return hit;
}

async function fromPhoto(u, ev) {
  const c = await caches.open(PHOTO), key = u.origin + u.pathname;   // リンクの期限（token）が変わっても同じ写真
  const hit = await c.match(key); if (hit) return hit;
  const r = await fetch(u.href, { mode: 'cors', credentials: 'omit' });
  if (r.ok) {
    const copy = r.clone();
    ev.waitUntil((async () => {
      await c.put(key, copy);
      const ks = await c.keys(); for (const k of ks.slice(0, Math.max(0, ks.length - PHOTO_MAX))) await c.delete(k);
    })().catch(() => {}));
  }
  return r;
}

async function page(req, ev) {
  const c = await caches.open(SHELL);
  // 端末に10分残る控えを使わず かならず最新の画面を確かめる
  const net = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(async (r) => { if (r.ok && !r.redirected) await c.put(BASE, r.clone()); return r; });
  ev.waitUntil(net.catch(() => {}));
  const old = await c.match(BASE);
  if (!old) return net;
  // 電波が弱いときは 4秒で 前の画面に切りかえる
  return Promise.race([net.catch(() => old), new Promise((r) => setTimeout(() => r(old), 4000))]);
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (e.request.mode === 'navigate') {
    if (u.origin + u.pathname === BASE || u.origin + u.pathname === BASE + 'index.html') e.respondWith(page(e.request, e));
    return;
  }
  const k = kindOf(u);
  // うまくいかなければ ふつうに読みに行く
  if (k === 'asset') e.respondWith(fromAsset(u, e).catch(() => fetch(e.request)));
  else if (k === 'photo') e.respondWith(fromPhoto(u, e).catch(() => fetch(e.request)));
});

// 画面から「いま使っているファイル」を受け取って残す。同じファイルの古い版は消す
self.addEventListener('message', (e) => {
  if (e.data?.type !== 'warm') return;
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    const us = e.data.urls.map((x) => new URL(x)).filter((u) => kindOf(u) === 'asset');
    await Promise.all(us.map((u) => fromAsset(u, e).catch(() => {})));
    // アイコンの字体は CSS の中から読まれるので 一覧に出てこない。CSS を見て残す
    const ic = us.find((u) => /tabler-icons(\.min)?\.css$/.test(u.pathname)), css = ic && await c.match(ic.href);
    const font = css && (await css.text()).match(/url\(["']?([^"')]+\.woff2[^"')]*)/);
    if (font) await fromAsset(new URL(font[1], ic.href), e).catch(() => {});
    if (!(await c.match(BASE))) { const r = await fetch(BASE).catch(() => null); if (r?.ok) await c.put(BASE, r); }
    const now = new Set(us.map((u) => u.href)), paths = new Set(us.map((u) => u.origin + u.pathname));
    for (const k of await c.keys()) {
      const u = new URL(k.url);
      if (u.origin === self.location.origin && u.searchParams.has('v') && paths.has(u.origin + u.pathname) && !now.has(u.href)) await c.delete(k);
    }
  })());
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'おみせ帖', {
    body: d.body || '',
    tag: d.tag,
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    data: { url: d.url || './' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) { if ('focus' in c) return c.focus(); }
    return self.clients.openWindow(url);
  })());
});
