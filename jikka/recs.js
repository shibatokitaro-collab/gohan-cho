/* 実家の帖：届いたおすすめ（右：行きたい 左：見送る ／ お客様用に残すこともできる） */
'use strict';

const R = { area: '', genre: '', busy: false, swiped: 0 };
const SHOW = 10, LOW = 14;   // 画面に出す数／在庫がこれより減ったら うしろで足す
// 出すのは 料理の写真を確認できたお店だけ。1軒決めると 在庫の次のお店が下に入る
const stock = () => S.places.filter((p) => p.status === 'new' && p.photo_food === true && !isGone(p) && (DEMO || p.photo_url));
const newOnes = () => stock().slice(0, SHOW);
function drawCount() { const n = newOnes().length, c = $('#recCnt'); c.hidden = !n; c.textContent = n; }
const instaUrl = (p) => 'https://www.instagram.com/explore/search/keyword/?q=' + encodeURIComponent(p.name + ' 京都');

const FIT = { own: '自分たち向き', guest: 'ご案内向き', both: 'どちらにも合いそう' };
function renderRecs() {
  const v = $('#view-recs'), xs = newOnes(), top = v.scrollTop;
  const opt = (list, on, all) => `<option value="">${all}</option>` + list.map((k) => `<option ${k === on ? 'selected' : ''}>${k}</option>`).join('');
  v.innerHTML = `<div class="guide"><h2>おすすめ</h2><p class="small muted" style="margin:-6px 0 12px">いつも10軒くらい並びます。選ぶほど、好みに近づきます</p>
    ${S.edit ? `<button class="taste-row" id="rT"><i class="ti ti-heart-cog"></i><span><b>好みを教える</b><span>${grown()}</span></span><i class="ti ti-chevron-right"></i></button>` : ''}
    ${S.edit ? `<div class="more-row"><select id="rA" aria-label="場所">${opt(AREAS.map((a) => a.k), R.area, 'どこでも')}</select><select id="rG" aria-label="ジャンル">${opt(GENRES.map((g) => g.k), R.genre, '何でも')}</select></div>
    <button class="btn primary block" id="rM" ${R.busy ? 'disabled' : ''}><i class="ti ti-${R.busy ? 'loader-2 spin' : 'sparkles'}"></i>${R.busy ? '探しています' : 'もっと探す'}</button>` : ''}
    <div style="height:14px"></div>
    ${xs.map((p) => { const ph = photoOf(p), u = untilOf(p); return `<article class="card rec sug" data-r="${p.id}"><span class="swipe-tag yes">行きたい</span><span class="swipe-tag no">見送る</span>
      <div class="pic" style="${ph ? bg(ph) : ''}">${ph ? '' : emoji(p.genre)}</div><div class="in"><h4>${esc(p.name)}</h4>
      <div class="d-meta">${p.genre ? `<span class="badge plain">${esc(p.genre)}</span>` : ''}${kindBadge(p)}${FIT[p.fit] ? `<span class="badge ${p.fit === 'own' ? 'want' : 'gd'}">${FIT[p.fit]}</span>` : ''}${rates(p)}${u ? `<span class="badge open">${u}まで営業予定</span>` : stateBadge(p)}</div>
      ${p.dish ? `<p style="margin:4px 0"><b>${esc(p.dish)}</b><span class="small muted"> が口コミで話題</span></p>` : ''}<p class="small muted">${esc(nearSpot(p, ''))}${ph && p.photo_by ? ` · 写真：${esc(p.photo_by)}（Google）` : ''}</p>${p.reason ? `<div class="reason">${esc(p.reason)}</div>` : ''}
      <div class="row gap12 rec-links small"><a href="${instaUrl(p)}" target="_blank" rel="noopener"><i class="ti ti-brand-instagram"></i>インスタで見る</a><a href="${esc(gmapsLinks(p).page)}" target="_blank" rel="noopener"><i class="ti ti-map-pin"></i>地図</a></div>
      ${S.edit ? `<div class="acts" style="margin-top:12px"><button class="btn line" data-to="skipped">見送る</button><button class="btn gdb" data-to="guest">ご案内</button><button class="btn honey" data-to="want">行きたい</button></div><div class="acts two"><button class="btn ghost" data-to="both">両方に入れる</button><button class="btn ghost" data-to="went">もう行った</button></div>` : ''}</div></article>`; }).join('')
      || `<div class="empty"><i class="ti ti-sparkles"></i>${R.filling ? '京都のお店を集めています。少しお待ちください' : '新しいおすすめはありません'}</div>`}</div>`;
  v.scrollTop = top;
  if (!S.edit) return;
  $('#rT').onclick = openTaste;
  $('#rA').onchange = (e) => { R.area = e.target.value; }; $('#rG').onchange = (e) => { R.genre = e.target.value; };
  $('#rM').onclick = async () => {
    R.busy = true; renderRecs();
    try { const n = await DB.more(R); await reload(); toast(n ? `${n}軒見つかりました` : '新しいお店が見つかりませんでした。場所かジャンルを変えてみてください', null, null, 4000); fillFood(); fillTabelog(); } catch (e) { console.error(e); toast(e.message, null, null, 4500); }
    R.busy = false; if (S.view === 'recs') renderRecs();
  };
}
const TOLD = { skipped: '見送りました', guest: 'ご案内リストに入れました', want: '行きたいに入れました', both: '行きたいと ご案内リストに入れました' };
const PUT = { skipped: { status: 'skipped' }, guest: { status: 'pool', guest: 'yes' }, want: { status: 'want' }, both: { status: 'want', guest: 'yes' } };
async function decide(id, to) {
  const p = placeById(id); if (!p) return;
  if (to === 'went') return visitForm(p);   // 記録を保存したときに「行った」へ移る
  try {
    await DB.savePlace(PUT[to], id); await reload(); keepFull();
    toast(TOLD[to], '元に戻す', () => DB.savePlace({ status: 'new', guest: p.guest ?? null }, id).then(reload).catch(fail), 5000);
  } catch (e) { fail(e); render(); }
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
