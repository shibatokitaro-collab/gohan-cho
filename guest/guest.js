/* おみせ帖 家族用のページ：お店と点数を見る・行きたいお店を追加する。
   データは サーバー（find-place の guest-）が選んで渡したものだけ。ログインはなく、リンクの鍵で使う */
'use strict';

const cfg = window.GOHAN_CONFIG;
const linkKey = () => (location.hash.match(/k=([0-9a-f]{64})/) || [])[1] || '';
const stored = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const store = (k, v) => { try { localStorage.setItem(k, v); } catch { /* 保存できなくても動く */ } };

const G = { list: [], at: 0, filter: 'all', sort: 'new', q: '', me: null, map: null, fitted: false, view: 'list' };
const A = { shop: null, hits: [] };   // 追加の画面で選んだお店
const closeBtn = '<button class="icon-btn" data-close aria-label="閉じる"><i class="ti ti-x"></i></button>';

// ログインしている本人（ふたり）の端末か。ログインの控えは同じサイトの中にだけ残るので 家族の端末では見つからない
const ownerSession = () => { try { return JSON.parse(localStorage.getItem(Object.keys(localStorage).find((x) => /^sb-[a-z0-9]+-auth-token$/.test(x)))) || null; } catch { return null; } };
const ownerToken = () => ownerSession()?.access_token || '';
const ownerExpired = () => (ownerSession()?.expires_at || Infinity) * 1000 < Date.now();
if (ownerToken()) document.querySelector('.topbar').insertAdjacentHTML('beforeend', '<a class="btn soft sm" id="toApp" href="../"><i class="ti ti-arrow-back-up"></i>ふたりのアプリに戻る</a>');

class ApiError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
async function api(action, body = {}) {
  if (!linkKey() && ownerExpired()) { dead(); throw new ApiError(403, '戻って 開き直してください'); }
  let r;
  try {
    r = await fetch(cfg.supabaseUrl + '/functions/v1/find-place', {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.supabaseKey, ...(linkKey() ? {} : { authorization: 'Bearer ' + ownerToken() }) }, body: JSON.stringify({ ...body, action, key: linkKey() }),
    });
  } catch { throw new ApiError(0, '通信できませんでした。電波を確認してください'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 403 || (r.status === 401 && !linkKey())) dead(); throw new ApiError(r.status, d.error || 'うまくいきませんでした。少し待ってもう一度お願いします'); }
  return d;
}

/* ---------- 読み込み ---------- */
function message(icon, text, retry) {
  $('#head').hidden = $('#tabs').hidden = true;
  setView('list');
  $('#list').innerHTML = `<div class="empty" style="grid-column:1/-1"><i class="ti ti-${icon}"></i>${esc(text)}${retry ? '<br><button class="btn line" id="retry" style="margin-top:14px">もう一度読み込む</button>' : ''}</div>`;
  if (retry) $('#retry').onclick = load;
}
function dead() { G.list = []; G.at = 0; hideSheet(); message('link-off', linkKey() ? 'このリンクは使えなくなりました。新しいリンクを送ってもらってください。' : '時間がたったので 右上のボタンで戻って 開き直してください。'); }
async function load() {
  if (!linkKey() && !ownerToken()) { message('link-off', 'このページは送られてきたリンクから開いてください。'); return; }
  try {
    G.list = (await api('guest-list')).places || []; G.at = Date.now();
    $('#head').hidden = $('#tabs').hidden = false; render();
    if (WIDE.matches && !G.map) setView(G.view);
  } catch (e) { console.error(e); if (!G.at && ![401, 403].includes(e.status)) message('wifi-off', '読み込めませんでした。通信を確認してください。', true); }
}

/* ---------- リストと地図 ---------- */
const byId = (id) => G.list.find((p) => p.id === id);
const distM = (a, b) => {
  const r = Math.PI / 180, x = (b.lat - a.lat) * r, y = (b.lng - a.lng) * r;
  return 12742000 * Math.asin(Math.sqrt(Math.sin(x / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(y / 2) ** 2));
};
const distLabel = (m) => (m < 1000 ? `${Math.round(m / 10) * 10}m` : `${(m / 1000).toFixed(1)}km`);
const shown = () => {
  const words = G.q.normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean);
  return G.list.filter((p) => {
    if (G.filter === 'hall' ? !p.hall : G.filter !== 'all' && p.status !== G.filter) return false;
    const t = [p.name, p.genre, p.address, p.guest_by].join(' ').normalize('NFKC').toLowerCase();
    return words.every((w) => t.includes(w));
  });
};
function thumb(p) {
  return p.photo_url ? `<div class="thumb" style="background-image:url('${esc(gSmall(p.photo_url))}')"></div>`
    : `<div class="thumb ${p.status === 'went' ? 'went' : 'want'}"><i class="ti ${p.status === 'went' ? 'ti-tools-kitchen-2' : 'ti-bookmark'}"></i></div>`;
}
function render() {
  const list = shown();   // サーバーからは新しい順で届く
  if (G.sort === 'score') list.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  if (G.sort === 'near' && G.me) list.sort((a, b) => (a.lat == null ? 1e9 : distM(G.me, a)) - (b.lat == null ? 1e9 : distM(G.me, b)));
  $('#list').innerHTML = list.map((p) => `<button class="card pcard" data-open="${esc(p.id)}">${thumb(p)}<div class="info">
      <div class="name">${p.hall ? '<i class="ti ti-crown hall-c" aria-label="百名店"></i> ' : ''}${esc(p.name)}</div>
      <div class="meta">${esc([p.genre, shortArea(p.address), G.sort === 'near' && G.me && p.lat != null ? distLabel(distM(G.me, p)) : ''].filter(Boolean).join(' · '))}</div>
      ${p.status === 'went' ? '<span class="badge went"><i class="ti ti-circle-check-filled"></i>行った</span>' : '<span class="badge want"><i class="ti ti-bookmark-filled"></i>行きたい</span>'}
      ${p.guest_by ? `<span class="by">${esc(san(p.guest_by))}が追加</span>` : ''}</div>
      ${p.score != null ? `<div class="score">${p.score}<small>点</small></div>` : ''}</button>`).join('')
    || `<div class="empty" style="grid-column:1/-1"><i class="ti ti-search"></i>${G.list.length ? '見つかりませんでした。' : 'まだお店がありません。'}</div>`;
  $$('[data-open]', $('#list')).forEach((b) => b.onclick = () => openPlace(b.dataset.open));
  renderMap();
}
function renderMap() {
  if (!G.map) return;
  const ps = shown().filter((p) => p.lat != null);
  G.map.setPins(ps.map((p) => ({ lat: p.lat, lng: p.lng, html: pinHtml({ ...p, hall_at: p.hall }), status: p.status, title: p.name, onClick: () => openPlace(p.id) })));
  if (!G.fitted && ps.length) { G.fitted = true; G.map.fit(ps.map((p) => [p.lat, p.lng]), { padding: 50, maxZoom: 15 }); }
}
async function setView(v) {
  G.view = document.body.dataset.view = v;
  $('#view-list').hidden = v !== 'list'; $('#view-map').hidden = v !== 'map';
  $$('.tab[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  if (v !== 'map' && !WIDE.matches) return;   // iPad の横向きでは 一覧と地図を並べる
  await MapKit.ready;   // 地図は はじめて開いたときに作る
  if (!G.map) G.map = MapKit.create($('#map'), { center: [35.6749, 139.7628], zoom: 13, credit: true });
  G.map.resize(); renderMap(); if (G.me) G.map.me(G.me);
}
function locate() {
  return new Promise((res) => {
    const no = () => { toast('現在地がわかりませんでした。位置情報の許可を確認してください'); res(null); };
    if (!navigator.geolocation) return no();
    navigator.geolocation.getCurrentPosition((x) => { G.me = { lat: x.coords.latitude, lng: x.coords.longitude }; G.map?.me(G.me); res(G.me); }, no, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  });
}
$('#q').oninput = (e) => { G.q = e.target.value; render(); };
$$('#filter button').forEach((b) => b.onclick = () => { G.filter = b.dataset.v; $$('#filter button').forEach((x) => x.classList.toggle('on', x === b)); render(); });
$('#listSort').onchange = async (e) => {
  if (e.target.value === 'near' && !G.me && !(await locate())) { e.target.value = G.sort; return; }
  G.sort = e.target.value; render();
};
$$('.tab[data-view]').forEach((b) => b.onclick = () => setView(b.dataset.view));
$('#locBtn').onclick = async () => { const me = await locate(); if (me) G.map?.setView([me.lat, me.lng], 16); };

/* ---------- 下から出る画面 ---------- */
let kind = '';   // 'place' / 'add'
function showSheet(k, html) { kind = k; document.body.dataset.sheet = k === 'add' ? 'input' : 'info'; $('#sheetBody').innerHTML = html; $('#sheet').hidden = $('#backdrop').hidden = false; $('#sheetBody').scrollTop = 0; }
function hideSheet() { kind = ''; document.body.dataset.sheet = ''; $('#sheet').hidden = $('#backdrop').hidden = true; $('#sheetBody').innerHTML = ''; }
function askClose() {
  if (kind === 'add' && (A.shop || $('#aComment')?.value.trim()) && !confirm('まだ追加していません。閉じますか？')) return;
  hideSheet();
}
$('#backdrop').onclick = askClose;
$('#sheetBody').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) askClose(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && kind) askClose(); });

function openPlace(id) {
  const p = byId(id); if (!p) return;
  const rows = [
    p.address && ['住所', esc(p.address)],
    p.hours && ['営業時間', `${esc(p.hours)} ${openBadge(p)}`],
    p.closed_days?.length && ['定休日', p.closed_days.map((d) => DAYS[d]).join('・')],
    p.reservation && ['予約', RES[p.reservation]],
    p.guest_by && ['追加した人', esc(san(p.guest_by))],
  ].filter(Boolean);
  const tb = /^https:\/\/tabelog\.com\//.test(p.tabelog_url || '') ? p.tabelog_url : '';
  const page = /^https:\/\//.test(p.gmaps_url || '') ? p.gmaps_url : '';
  showSheet('place', `
    <div class="sheet-title" style="margin-bottom:4px"><span></span>${closeBtn}</div>
    ${p.photo_url ? `<div class="rec-photo d-photo"><img src="${esc(p.photo_url)}" alt="" onerror="this.parentNode.remove()">${p.photo_by ? `<small style="left:6px;right:auto">写真：${esc(p.photo_by)}（Google）</small>` : ''}</div>` : ''}
    <div class="d-head"><div class="grow"><h2>${esc(p.name)}</h2><div class="d-meta">
      ${p.status === 'went' ? '<span class="badge went"><i class="ti ti-circle-check-filled"></i>行った</span>' : '<span class="badge want"><i class="ti ti-bookmark-filled"></i>行きたい</span>'}
      ${p.hall ? '<span class="badge hall"><i class="ti ti-crown"></i>百名店</span>' : ''}
      ${p.tabelog_score ? `<span class="badge plain">食べログ ${Number(p.tabelog_score).toFixed(2)}</span>` : ''}
      ${p.genre ? `<span class="badge plain">${esc(p.genre)}</span>` : ''}${p.budget ? `<span class="badge plain">${BUDGET[p.budget]}</span>` : ''}
    </div></div>${p.score != null ? `<div style="text-align:center"><div class="score">${p.score}</div><div class="small muted">点</div></div>` : ''}</div>
    ${gmRow(gmapsLinks({ ...p, gmaps_url: page }), tb)}
    ${rows.length ? `<dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` : ''}`);
}

/* ---------- お店を追加 ---------- */
function openAdd() {
  A.shop = null; A.hits = [];
  showSheet('add', `
    <div class="sheet-title"><h2>お店を追加</h2>${closeBtn}</div>
    <div class="form">
      <div class="field"><span>お店を探す</span>
        <div class="search"><i class="ti ti-search"></i><input id="aQ" type="search" enterkeyhint="search" placeholder="例：鳥貴族 有楽町" aria-label="店名"></div>
        <button type="button" class="btn line block" id="aGo"><i class="ti ti-search"></i>探す</button>
        <div class="geo-results" id="aHits"><span class="hint">店名と駅名を入れると見つかりやすいです</span></div></div>
      <div id="aRest" class="form" hidden>
        <label class="field"><span>あなたの名前</span><input id="aBy" maxlength="20" autocomplete="off" value="${esc(stored('omise-guest-name'))}" placeholder="例：お母さん"></label>
        <label class="field"><span>ひとこと（なくてもOK）</span><textarea id="aComment" maxlength="200" placeholder="例：ここの天ぷらがおいしかったよ"></textarea></label>
        <p class="err" id="aErr" hidden></p>
        <button type="button" class="btn primary block" id="aSave"><i class="ti ti-check"></i>追加する</button>
        <p class="hint">「行きたい」に入ります</p>
      </div>
    </div>`);
  $('#aGo').onclick = search;
  $('#aQ').addEventListener('keydown', (e) => { if (isEnter(e)) { e.preventDefault(); search(); } });
  $('#aSave').onclick = save;
}
let seq = 0;
async function search() {
  const q = $('#aQ').value.trim(); if (!q) { $('#aQ').focus(); return; }
  const no = ++seq, box = $('#aHits'); $('#aQ').blur(); pick(null);
  box.innerHTML = '<span class="hint"><i class="ti ti-loader-2 spin"></i>探しています…</span>';
  try {
    const { places } = await api('guest-search', { q, ...(G.me || {}) });
    if (no !== seq || !box.isConnected) return;
    A.hits = (places || []).filter((p) => p.lat != null);
    box.innerHTML = A.hits.length ? A.hits.map((p, i) => `<button type="button" data-i="${i}">${esc(p.name)}${p.type ? `<em>${esc(p.type)}</em>` : ''}<small>${esc(p.address)}</small></button>`).join('')
      : '<span class="hint">見つかりませんでした。店名を変えるか駅名を足して探してください</span>';
    $$('[data-i]', box).forEach((b) => b.onclick = () => pick(A.hits[b.dataset.i]));
  } catch (e) { if (no === seq && box.isConnected) box.innerHTML = `<span class="hint">${esc(e.message)}</span>`; }
}
function pick(p) {
  A.shop = p; $('#aRest').hidden = !p; if (!p) return;
  const had = G.list.find((x) => x.name === p.name && x.lat != null && distM(x, p) < 200);
  $('#aHits').innerHTML = `<div class="g-pick"><div class="grow"><b>${esc(p.name)}</b><span class="small">${esc(p.address)}</span></div><button type="button" class="btn line" id="aOther">変える</button></div>${had ? '<span class="hint">このお店はもう入っています</span>' : ''}`;
  $('#aOther').onclick = () => { pick(null); $('#aHits').innerHTML = ''; $('#aQ').focus(); };
  $('#aRest').hidden = !!had; if (had) A.shop = null;
}
async function save() {
  const by = $('#aBy').value.trim(), err = $('#aErr'), btn = $('#aSave'), s = A.shop;
  if (!by) { err.textContent = 'あなたの名前を入れてください'; err.hidden = false; $('#aBy').focus(); return; }
  store('omise-guest-name', by); err.hidden = true; btn.disabled = true;
  try {
    const r = await api('guest-add', { by, comment: $('#aComment').value, shop: { id: s.id, name: s.name, address: s.address, lat: s.lat, lng: s.lng, gmaps_url: s.gmaps_url, url: s.url, genre: guessGenre(s.type) } });
    hideSheet();
    if (r.dup) toast('このお店はもう入っています');
    else toast(`「${s.name}」を追加しました`, '元に戻す', async () => {
      try { await api('guest-undo', { id: r.id }); toast('取り消しました'); } catch (e) { toast(e.message); }
      load();
    }, 6000);
    await load();
    if (!r.dup) [12000, 30000].forEach((ms) => setTimeout(load, ms));   // 料理の写真は あとから入る
  } catch (e) { if (btn.isConnected) { err.textContent = e.message; err.hidden = false; btn.disabled = false; } }
}
$('#addBtn').onclick = openAdd;

window.addEventListener('hashchange', () => location.reload());
document.addEventListener('visibilitychange', () => { if (!document.hidden && G.at && Date.now() - G.at > 60000) load(); });
load();
WIDE.addEventListener('change', () => { if (G.at) setView(G.view); });
autoUpdate(() => !kind && $('#toast').hidden && !typing());
