/* 丸の内昼めし帖：候補の料理の写真。見えたところから Google で探して入れる */
'use strict';

const picMemo = (() => { try { return JSON.parse(localStorage.getItem('hirumeshi-pics')) || {}; } catch { return {}; } })(), picJobs = new Map(), picBad = new Set(), picQueue = [];
let picBusy = 0;
const DAY = 864e5;
// おぼえている写真のアドレス
const picOf = (name) => { const p = picMemo[name]; return p?.url && Date.now() - p.at < 30 * DAY ? p.url : ''; };

// 店名 → 写真のアドレス（なければ ''）。見つかれば30日、なければ3日おぼえておく。料理の写っていない写真は使わない
function getPic(name, lat, lng) {
  const p = picMemo[name];
  if (p && Date.now() - p.at < (p.url ? 30 : 3) * DAY) return Promise.resolve(p.url || '');
  if (!picJobs.has(name)) {
    picJobs.set(name, fn({ action: 'photo', name, lat: lat ?? STATION.lat, lng: lng ?? STATION.lng }).then((q) => {
      const url = q?.url && q.food !== false ? q.url : '';
      picMemo[name] = { url, at: Date.now() };
      try { ls.set('pics', picMemo); } catch { /* 容量がなければ覚えない */ }
      return url;
    }).catch((e) => { console.warn('photo', name, e); picJobs.delete(name); return ''; }));
  }
  return picJobs.get(name);
}

// 同じ店の枠すべてに写真を入れる
function putPic(name, url) {
  $$('[data-want]').filter((x) => x.dataset.want === name).forEach((x) => {
    x.classList.remove('wait'); if (!url) return;
    x.removeAttribute('data-want');
    const im = new Image(); im.alt = name + 'の料理'; im.dataset.pic = name; im.src = gSize(url, x.clientWidth > 200 ? 1000 : 480); x.append(im);
  });
}
// 4軒ずつ同時に探す
function picNext() {
  while (picBusy < 4 && picQueue.length) {
    const el = picQueue.shift(); if (!el.isConnected || !el.dataset.want) continue;
    const { want: name, lat, lng, id } = el.dataset; picBusy++; el.classList.add('wait');
    getPic(name, lat ? +lat : null, lng ? +lng : null).then((url) => {
      putPic(name, url);
      const s = url && id && shop(id); if (s && !s.photo_url) db.update('shops', id, { photo_url: url }).catch(() => {});
    }).finally(() => { picBusy--; picNext(); });
  }
}
// 写真のリンク切れ：1回だけ探し直す
function picRetry(name, box) {
  if (!name || !box || picBad.has(name)) return; picBad.add(name);
  picMemo[name] = undefined; picJobs.clear(); box.dataset.want = name; picQueue.push(box); picNext();
}
const picSee = new IntersectionObserver((es) => {
  es.forEach((e) => { if (e.isIntersecting) { picSee.unobserve(e.target); picQueue.push(e.target); } }); picNext();
}, { rootMargin: '150px' });
new MutationObserver((ms) => {
  if (ms.some((m) => m.addedNodes.length)) document.querySelectorAll('[data-want]:not([data-seen])').forEach((x) => { x.dataset.seen = 1; picSee.observe(x); });
}).observe(document.body, { childList: true, subtree: true });
