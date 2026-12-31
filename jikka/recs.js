/* 実家の帖：届いたおすすめ（右：行きたいリストへ 左：見送る ／ ご案内リストにも入れられる） */
'use strict';

const R = { area: '', genre: '', busy: false, swiped: 0, order: [], done: new Map() };   // order：画面に並んでいる順 done：いまリストに入れたお店（画面を離れるまで 細い行で残す）
const SHOW = 10, LOW = 14;   // 画面に出す数／在庫がこれより減ったら うしろで足す
// 出すのは 料理の写真を確認できたお店だけ。1軒決めると 在庫の次のお店が下に入る
const stock = () => S.places.filter((p) => p.status === 'new' && p.photo_food === true && !isGone(p) && (DEMO || p.photo_url));
function drawCount() { const n = Math.min(SHOW, stock().length), c = $('#recCnt'); c.hidden = !n; c.textContent = n; }
const instaUrl = (p) => 'https://www.instagram.com/explore/search/keyword/?q=' + encodeURIComponent(p.name + ' 京都');
function lineUp() {
  const st = stock(), ok = new Set(st.map((p) => p.id));
  R.order = R.order.filter((id) => ok.has(id) || (R.done.has(id) && placeById(id)));
  const has = new Set(R.order); let n = R.order.filter((id) => ok.has(id)).length;
  for (const p of st) { if (n >= SHOW) break; if (!has.has(p.id)) { R.order.push(p.id); n++; } }
  return R.order.map(placeById);
}

/* ---------- リストに入れるボタン（おすすめ・ご案内・お店の画面で共通） ---------- */
const INTO = { want: ['bookmark', '行きたい'], guest: ['message-circle', 'ご案内'] };
const inList = (p, k) => (k === 'guest' ? LISTED(p) : p.status === 'want');
const into = (p, ks = ['want', 'guest']) => { const xs = ks.filter((k) => k !== 'want' || p.status !== 'went'); return xs.length ? `<div class="into" data-p="${p.id}">${xs.map((k) => { const on = inList(p, k); return `<button class="${k}${on ? ' on' : ''}" data-in="${k}" aria-pressed="${on}"><i class="ti ti-${INTO[k][0]}${on ? '-filled' : ''}"></i><span>${INTO[k][1]}<small>${on ? '追加済み' : 'リストに追加'}</small></span><i class="ti ti-${on ? 'check' : 'plus'} mk"></i></button>`; }).join('')}</div>` : ''; };
function toggleList(id, k, from) {
  const p = placeById(id); if (!p || !S.edit) return;
  if (S.view === 'recs' && p.status === 'new') R.done.set(id, { guest: p.guest ?? null });
  const was = R.done.get(id), on = !inList(p, k), want = k === 'want' ? on : p.status === 'want', gd = k === 'guest' ? on : LISTED(p);
  const row = {};
  if (k === 'guest') row.guest = on ? 'yes' : was ? was.guest : 'no';
  if (p.status !== 'went') row.status = want ? 'want' : was && !gd ? 'new' : 'pool';
  if (row.status === 'new') R.done.delete(id);
  if (on && from) fly(from, INTO[k][0], k);
  put(id, row); keepFull();
  $$('#sheetBody .into').forEach((e) => { e.outerHTML = into(placeById(id)); });
  if (S.view !== 'recs') toast(`${INTO[k][1]}リスト${on ? 'に入れました' : 'から外しました'}`);
}
// 押した所から 下の「リスト」へ しるしが飛ぶ：どこに入ったかが目で分かるように
function fly(from, icon, k) {
  const tab = $('.tab[data-view="list"]'); if (matchMedia('(prefers-reduced-motion: reduce)').matches || !tab.animate) return;
  const a = from.getBoundingClientRect(), b = tab.getBoundingClientRect(), d = document.createElement('div');
  d.className = 'fly ' + k; d.innerHTML = `<i class="ti ti-${icon}-filled"></i>`; d.style.left = a.left + a.width / 2 - 20 + 'px'; d.style.top = a.top + a.height / 2 - 20 + 'px'; document.body.append(d);
  const x = b.left + b.width / 2 - a.left - a.width / 2, y = b.top + b.height / 2 - a.top - a.height / 2;
  d.animate([{ transform: 'none' }, { transform: `translate(${x * 0.4}px,${y * 0.4 - 50}px) scale(1.15)`, offset: 0.4 }, { transform: `translate(${x}px,${y}px) scale(.4)`, opacity: 0.6 }], { duration: 620, easing: 'ease-in-out' }).onfinish = () => { d.remove(); tab.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], 280); };
  setTimeout(() => d.remove(), 1500);
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-in]'); if (b && Date.now() - R.swiped > 400) toggleList(b.closest('[data-p]').dataset.p, b.dataset.in, b); });

const FIT = { own: '自分たち向き', guest: 'ご案内向き', both: 'どちらにも合いそう' };
function recCard(p) {
  const ph = photoOf(p), u = untilOf(p);
  if (R.done.has(p.id)) return `<article class="rec-done" data-r="${p.id}"><h4><i class="ti ti-circle-check-filled"></i>${esc(p.name)}</h4>${into(p)}</article>`;
  return `<article class="card rec sug" data-r="${p.id}"><span class="swipe-tag yes">行きたいリストへ</span><span class="swipe-tag no">見送る</span>
      <div class="pic" style="${ph ? bg(ph) : ''}">${ph ? '' : emoji(p.genre)}</div><div class="in"><h4>${esc(p.name)}</h4>
      <div class="d-meta">${p.genre ? `<span class="badge plain">${esc(p.genre)}</span>` : ''}${kindBadge(p)}${FIT[p.fit] ? `<span class="badge ${p.fit === 'own' ? 'want' : 'gd'}">${FIT[p.fit]}</span>` : ''}${rates(p)}${u ? `<span class="badge open">${u}まで営業予定</span>` : stateBadge(p)}</div>
      ${p.dish ? `<p style="margin:4px 0"><b>${esc(p.dish)}</b><span class="small muted"> が口コミで話題</span></p>` : ''}<p class="small muted">${esc(nearSpot(p, ''))}${ph && p.photo_by ? ` · 写真：${esc(p.photo_by)}（Google）` : ''}</p>${p.reason ? `<div class="reason">${esc(p.reason)}</div>` : ''}
      <div class="row gap12 rec-links small"><a href="${instaUrl(p)}" target="_blank" rel="noopener"><i class="ti ti-brand-instagram"></i>インスタで見る</a><a href="${esc(gmapsLinks(p).page)}" target="_blank" rel="noopener"><i class="ti ti-map-pin"></i>地図</a></div>
      ${S.edit ? `${into(p)}<div class="rec-sub"><button data-to="skipped">見送る</button><button data-to="went">もう行った</button></div>` : ''}</div></article>`;
}
function renderRecs() {
  const v = $('#view-recs'), xs = lineUp(), top = v.scrollTop;
  const opt = (list, on, all) => `<option value="">${all}</option>` + list.map((k) => `<option ${k === on ? 'selected' : ''}>${k}</option>`).join('');
  v.innerHTML = `<div class="guide"><h2>おすすめ</h2><p class="small muted" style="margin:-6px 0 12px">気に入ったお店を、リストに追加できます。選ぶほど、好みに近づきます</p>
    ${S.edit ? `<button class="taste-row" id="rT"><i class="ti ti-heart-cog"></i><span><b>好みを教える</b><span>${grown()}</span></span><i class="ti ti-chevron-right"></i></button>` : ''}
    ${S.edit ? `<div class="more-row"><select id="rA" aria-label="場所">${opt(AREAS.map((a) => a.k), R.area, 'どこでも')}</select><select id="rG" aria-label="ジャンル">${opt(GENRES.map((g) => g.k), R.genre, '何でも')}</select></div>
    <button class="btn primary block" id="rM" ${R.busy ? 'disabled' : ''}><i class="ti ti-${R.busy ? 'loader-2 spin' : 'sparkles'}"></i>${R.busy ? '探しています' : 'もっと探す'}</button>${R.busy ? '<p class="hint" style="text-align:center">少し時間がかかります。ほかの画面を見ていても大丈夫です</p>' : ''}` : ''}
    <div style="height:14px"></div>
    ${xs.map(recCard).join('') || `<div class="empty"><i class="ti ti-sparkles"></i>${R.filling ? '京都のお店を集めています。少しお待ちください' : '新しいおすすめはありません'}</div>`}</div>`;
  v.scrollTop = top;
  if (!S.edit) return;
  $('#rT').onclick = openTaste;
  $('#rA').onchange = (e) => { R.area = e.target.value; }; $('#rG').onchange = (e) => { R.genre = e.target.value; };
  $('#rM').onclick = findMore;
}
async function findMore() {
  // まだ出していない在庫に合うお店があれば 待たせずにすぐ出す。なければ探しに行く
  const a = AREAS.find((x) => x.k === R.area), seen = new Set(R.order);
  const ready = stock().filter((p) => !seen.has(p.id) && (!a || distM(a, p) < 2500) && (!R.genre || p.genre === R.genre)).slice(0, 6);
  if (ready.length >= 3) { R.order.unshift(...ready.map((p) => p.id)); renderRecs(); toast(`${ready.length}軒 上に足しました`); return; }
  const had = new Set(stock().map((p) => p.id)); R.busy = true; renderRecs();
  try {
    const n = await DB.more(R); await reload(); R.order.unshift(...stock().filter((p) => !had.has(p.id) && !R.order.includes(p.id)).map((p) => p.id));
    toast(n ? `${n}軒見つかりました` : '新しいお店が見つかりませんでした。場所かジャンルを変えてみてください', null, null, 4000); fillFood(); fillTabelog();
  } catch (e) { console.error(e); toast(e.message, null, null, 4500); }
  R.busy = false; if (S.view === 'recs') renderRecs();
}
function decide(id, to) {
  const p = placeById(id); if (!p) return;
  if (to === 'went') return visitForm(p);   // 記録を保存したときに「行った」へ移る
  if (to === 'want') return toggleList(id, 'want');
  put(id, { status: 'skipped' }); keepFull(); toast('見送りました', '元に戻す', () => { R.order.unshift(id); put(id, { status: 'new' }); }, 5000);
}
$('#view-recs').addEventListener('click', (e) => { const b = e.target.closest('[data-to]'); if (b && Date.now() - R.swiped > 400) decide(b.closest('[data-r]').dataset.r, b.dataset.to); });
(() => {
  const v = $('#view-recs'); let c = null, x0 = 0, y0 = 0, dx = 0, mode = '';
  v.addEventListener('pointerdown', (e) => { const k = e.target.closest('.card.rec'); if (!S.edit || !k || e.button || e.target.closest('a,button')) return; c = k; x0 = e.clientX; y0 = e.clientY; dx = 0; mode = ''; });
  v.addEventListener('pointermove', (e) => {
    if (!c) return; const mx = e.clientX - x0, my = e.clientY - y0;
    if (!mode) { if (Math.hypot(mx, my) < 10) return; mode = Math.abs(mx) > Math.abs(my) ? 'x' : 'y'; if (mode === 'x') { c.classList.add('dragging'); c.setPointerCapture?.(e.pointerId); } }
    if (mode !== 'x') return; dx = mx; c.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg)`;
    $('.yes', c).style.opacity = Math.max(0, Math.min(1, dx / 90)); $('.no', c).style.opacity = Math.max(0, Math.min(1, -dx / 90));
  });
  const end = (e) => {
    if (!c) return; const k = c; c = null; k.classList.remove('dragging'); if (mode !== 'x') return; R.swiped = Date.now();
    if (e.type === 'pointerup' && Math.abs(dx) > 90) { k.classList.add('flying'); k.style.transform = `translateX(${dx > 0 ? 120 : -120}vw)`; k.style.opacity = 0; setTimeout(() => decide(k.dataset.r, dx > 0 ? 'want' : 'skipped'), 220); } else { k.classList.add('back'); k.style.transform = ''; $$('.swipe-tag', k).forEach((t) => { t.style.opacity = 0; }); }
  };
  v.addEventListener('pointerup', end); v.addEventListener('pointercancel', end);
})();

// 届いたお店の写真を 料理の写真に取りかえる（ひらくたびに4軒まで。find-place の photo を使う）
let filling = false;
async function fillFood() {
  if (DEMO || filling || !S.edit) return; filling = true;
  try {
    let done = 0;
    // AI が混んでいるときは 仮の1枚を入れて また今度選び直す
    for (const p of S.places.filter((x) => x.photo_food == null && x.lat != null && x.status !== 'skipped').sort((a, b) => !!a.photo_url - !!b.photo_url || KEPT(b) - KEPT(a)).slice(0, 4)) {
      try { const f = await DB.find({ action: 'photo', name: p.name, lat: p.lat, lng: p.lng }); if (f.url && f.food == null) { if (!p.photo_url) { await DB.savePlace({ photo_url: f.url, photo_by: f.by || null }, p.id); done++; } continue; }
        await DB.savePlace({ photo_food: !!f.food, ...(f.url ? { photo_url: f.url, photo_by: f.by || null } : {}), ...(!f.food && p.status === 'new' ? { status: 'pool' } : {}) }, p.id); done++; } catch (e) { console.warn('photo', e); }
    }
    if (done && $('#sheet').hidden) await reload();
  } finally { filling = false; }
}

// 食べログの点数を調べる（ひらくたびに12軒まで。1軒ずつ。find-place の tabelog を使う）
let tbBusy = false;
async function fillTabelog() {
  if (DEMO || tbBusy || !S.edit) return; tbBusy = true;
  try {
    let done = 0;
    for (const p of S.places.filter((x) => x.tabelog_url == null && x.lat != null && x.status !== 'skipped').sort((a, b) => (b.status === 'new') - (a.status === 'new')).slice(0, 12)) {
      try {
        const d = await DB.find({ action: 'tabelog', name: p.name, lat: p.lat, lng: p.lng });
        await DB.savePlace({ tabelog_url: d.url || '', tabelog_score: d.score ?? null, ...(d.reservation === 'required' ? { reserve: true } : {}), ...(!p.hours && d.hours ? { hours: d.hours, closed_days: d.closed_days || [] } : {}) }, p.id); done++;
      } catch (e) { console.warn('tabelog', e); break; }   // 混んでいるときは また今度
    }
    if (done && $('#sheet').hidden) await reload();
  } finally { tbBusy = false; }
}

// 在庫が減ったら うしろで足す。見本では 決めた分だけ次が出る
async function keepFull() {
  if (DEMO || !S.edit || R.filling || R.stop || stock().length >= LOW) return;
  R.filling = true; if (S.view === 'recs') renderRecs();
  try { await DB.more({ auto: true }); await reload(); fillFood(); fillTabelog(); } catch (e) { R.stop = true; console.warn('auto', e.message); }   // 今日の分が終わったら ひらき直すまで聞かない
  R.filling = false; if (S.view === 'recs') renderRecs();
}
// Google の写真は しばらくすると見られなくなる。出す前に確かめて、だめなら選び直す
async function checkPhotos(list) {
  if (DEMO || !S.edit) return;
  const xs = list || [...stock().slice(0, SHOW + 2), ...S.places.filter((p) => (KEPT(p) || LISTED(p)) && p.photo_url)].slice(0, 40);   // list：ご案内に出したお店だけ
  const bad = (await Promise.all(xs.map((p) => new Promise((r) => { const i = new Image(); i.onload = () => r(null); i.onerror = () => r(p); i.src = p.photo_url; })))).filter((p) => p);
  if (!bad.length || !navigator.onLine) return;
  for (const p of bad) await DB.savePlace({ photo_url: null, photo_food: null }, p.id).catch(() => {});
  await reload();
}
