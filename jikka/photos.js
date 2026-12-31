/* 実家の帖：お店の写真。いま見えている所を先に、だめなら間をおいて3回まで読む。それまでは絵文字を出しておく */
'use strict';

const PH = { see: new Set(), busy: new Set(), ok: new Set(), tries: new Map(), run: 0, renewed: 0, last: Promise.resolve() };
const phBase = (u) => u.replace(/=[^=\/]*$/, '');
const phUrl = (u, w) => (/^https:\/\/lh3\.googleusercontent\.com\//.test(u) ? `${phBase(u)}=w${w}-rw` : u);   // Google の写真は 使う大きさの 軽い形（WebP）で受け取る
const pho = (u, w = 720) => { if (!u) return ''; const s = phUrl(u, w); return PH.ok.has(s) ? ` style="${bg(s)}"` : ` data-ph="${esc(s)}"`; };
const phoIn = (u, w, html) => (u && PH.ok.has(phUrl(u, w)) ? '' : html);
const phEye = new IntersectionObserver((xs) => { xs.forEach((x) => PH.see[x.isIntersecting ? 'add' : 'delete'](x.target)); phPump(); }, { rootMargin: '500px' });   // 通りすぎた分は 後回しにする
const phMid = (e) => { const r = e.getBoundingClientRect(); return Math.abs((r.top + r.bottom) / 2 - innerHeight / 2); };
const phNear = (es) => { let best = null, d = Infinity; for (const e of es) { if (PH.busy.has(e.dataset.ph)) continue; const m = phMid(e); if (m < d) { d = m; best = e; } } return best; };
function phNext() {
  for (const e of PH.see) if (!e.isConnected || !e.dataset.ph) { phEye.unobserve(e); PH.see.delete(e); }
  // 見えている分が終わったら 近い所から続きも先に読んでおく（見えている分の じゃまをしないように3枚ずつ）
  return phNear(PH.see) || (PH.run < 3 ? phNear($$('.view:not([hidden]) [data-ph]')) : null);
}
const phScan = (n) => { if (n.nodeType !== 1) return; if (n.matches('[data-ph]')) phEye.observe(n); n.querySelectorAll('[data-ph]').forEach((e) => phEye.observe(e)); };
new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach(phScan))).observe(document.body, { childList: true, subtree: true });
const phPaint = (u) => $$('[data-ph]').forEach((e) => { if (e.dataset.ph !== u) return; e.textContent = ''; e.style.backgroundImage = `url('${u}')`; e.removeAttribute('data-ph'); });
function phPump() {
  while (PH.run < 6) {
    const el = phNext(); if (!el) break;
    const u = el.dataset.ph;
    if (PH.ok.has(u)) { phPaint(u); continue; }
    PH.busy.add(u); PH.run++;
    const i = new Image(); let end = false;
    const fin = (ok) => {
      if (end) return; end = true; clearTimeout(tm); PH.run--;
      if (ok) { PH.busy.delete(u); PH.ok.add(u); phPaint(u); } else {
        const n = (PH.tries.get(u) || 0) + 1; PH.tries.set(u, n);
        if (n < 3) setTimeout(() => { PH.busy.delete(u); phPump(); }, 1500 * n); else phRenew(u);
      }
      phPump();
    };
    const tm = setTimeout(() => { fin(false); i.src = ''; }, 15000);
    i.onload = () => fin(true); i.onerror = () => fin(false); i.src = u;
  }
}
// 3回読めなかったときだけ 選び直す。新しい写真が見つかるまで 前の写真は消さない
function phRenew(u) {
  if (DEMO || !S.edit || !navigator.onLine || !PH.ok.size || PH.renewed >= 3) return;
  const p = S.places.find((x) => x.photo_url && x.lat != null && phBase(x.photo_url) === phBase(u)); if (!p) return;
  PH.renewed++;
  PH.last = PH.last.then(async () => {
    const f = await DB.find({ action: 'photo', name: p.name, lat: p.lat, lng: p.lng }); if (!f.url) return;
    await DB.savePlace({ photo_url: f.url, photo_by: f.by || null, ...(f.food ? { photo_food: true } : {}) }, p.id); await reload();
  }).catch((e) => console.warn('photo', e));
}
