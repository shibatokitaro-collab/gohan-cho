/* 丸の内昼めし帖：候補の料理の写真。見えたところから Google で探して入れる */
'use strict';

const picMemo = (() => { try { return JSON.parse(localStorage.getItem('hirumeshi-pics2')) || {}; } catch { return {}; } })(), picJobs = new Map(), picBad = new Set(), picQueue = [];
let picBusy = 0;
const DAY = 864e5;
// おぼえている写真のアドレス
const picOf = (name) => { const p = picMemo[name]; return p?.url && Date.now() - p.at < 30 * DAY ? p.url : ''; };

const picStat = { ok: 0, none: 0, fail: 0, why: '' };
async function whyOf(e) {
  const r = e?.context; let t = ''; try { t = (await r.clone().json()).error || ''; } catch { /* 理由なし */ }
  return [r?.status, t || e?.message].filter(Boolean).join(' ').slice(0, 120);
}
// 「やきとり宮川 大手町店」→「やきとり宮川」。Google の支店名と少し違っても見つかるように
function baseName(name) {
  const a = name.split(/[\s　]+/); if (a.length < 2 || !/(店|ビル|丸の内|大手町|八重洲|有楽町|日本橋|東京)$/.test(a.at(-1))) return '';
  const b = a.slice(0, -1).join(' '); return b.length >= 3 && !AREAS.includes(b) ? b : '';
}
async function findPic(name, at) {
  const good = (q) => (q?.url && q.food !== false ? q.url : ''), short = baseName(name); let err = null, answered = false;
  for (const n of [name, short].filter(Boolean)) {
    try { const u = good(await fn({ action: 'photo', name: n, ...at })); answered = true; if (u) return u; } catch (e) { err = e; }
  }
  // 料理えらびの係が失敗したときは、Google の1枚目を使う
  if (!answered) { try { const u = (await fn({ action: 'about', name, ...at }))?.photos?.[0]?.url; if (u) return u; } catch (e) { err = e; } throw err; }
  return '';
}
// 店名 → 写真のアドレス（なければ ''）。見つかれば30日、なければ3日おぼえておく。料理の写っていない写真は使わない
function getPic(name, lat, lng) {
  const p = picMemo[name];
  if (p && Date.now() - p.at < (p.url ? 30 : 3) * DAY) return Promise.resolve(p.url || '');
  if (!picJobs.has(name)) {
    picJobs.set(name, findPic(name, { lat: lat ?? STATION.lat, lng: lng ?? STATION.lng }).then((url) => {
      picStat[url ? 'ok' : 'none']++; picMemo[name] = { url, at: Date.now() };
      try { ls.set('pics2', picMemo); } catch { /* 容量がなければ覚えない */ }
      return url;
    }).catch(async (e) => {
      picStat.fail++; picStat.why = await whyOf(e); console.warn('photo', name, e); picJobs.delete(name);
      if (picStat.fail === 3 && !picStat.ok) toast('お店の写真を取れません：' + picStat.why);
      return '';
    }));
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
