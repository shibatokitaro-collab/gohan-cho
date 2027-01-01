/* おみせ帖 v0.1 */
'use strict';

const cfg = window.GOHAN_CONFIG;
const sb = supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);

const S = {
  user: null, places: [], visits: [], photos: [], recs: [], profiles: [],
  mapFilter: 'all', listFilter: 'all', listSort: 'new', q: '',
  me: null, photoUrls: {}, hidden: new Set(), sheetCtx: null,
  map: null, cluster: null, meMarker: null, miniMap: null, fitted: false,
  cooks: [], recipes: [], cookPhoto: {}, logTab: 'cal', calMonth: null, calDay: null,
  badPhotos: new Set(), dirty: false,
};

const GENRES = ['和食', '寿司', '焼肉', 'ラーメン', '中華', 'イタリアン', 'フレンチ', '洋食', 'カフェ', '居酒屋', 'カレー', 'アジア', 'スイーツ', 'バー'];
const BUCKETS = {
  top: { min: 70, max: 100, label: '最高だった', icon: 'ti-mood-heart', color: 'var(--coral)' },
  mid: { min: 40, max: 69, label: 'よかった', icon: 'ti-mood-smile', color: 'var(--honey)' },
  low: { min: 0, max: 39, label: 'いまいち', icon: 'ti-mood-empty', color: 'var(--muted)' },
};

/* ---------- 小さな道具 ---------- */
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const fmtDate = (s) => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return `${y}年${m}月${d}日`; };
const hearts = (n) => { n = n || 0; return '<span class="hearts">' + '<i class="ti ti-heart-filled"></i>'.repeat(n) + '<i class="ti ti-heart"></i>'.repeat(3 - n) + '</span>'; };
function distM(a, b) {
  const R = 6371000, t = Math.PI / 180;
  const dLat = (b.lat - a.lat) * t, dLng = (b.lng - a.lng) * t;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function fmtDist(m) {
  const walk = Math.max(1, Math.round(m / 80));
  return m < 2000 ? `徒歩${walk}分 · ${Math.round(m / 10) * 10}m` : `${(m / 1000).toFixed(1)}km`;
}

const visiblePlaces = () => S.places.filter((p) => !S.hidden.has(p.id));
const HALL_MAX = 100;
const HALL_NAME = 'ひとちゃん百名店';
const matchFilter = (p, f) => f === 'all' || (f === 'hall' ? !!p.hall_at : p.status === f);
const hallCount = () => visiblePlaces().filter((p) => p.hall_at).length;
const hallBadge = '<span class="badge hall"><i class="ti ti-crown"></i>百名店</span>';
const placeById = (id) => S.places.find((p) => p.id === id);
const placeVisits = (pid) => S.visits.filter((v) => v.place_id === pid && !S.hidden.has(v.id))
  .sort((a, b) => (b.visited_on || '').localeCompare(a.visited_on || '') || b.created_at.localeCompare(a.created_at));
const visitPhotos = (vid) => S.photos.filter((ph) => ph.visit_id === vid);
const placePhotos = (pid) => S.photos.filter((ph) => ph.place_id === pid && !S.hidden.has(ph.visit_id));
// 小さい版の写真：自分たちの写真は _s.jpg（photos.thumb）、Google の写真は大きさの指定を変える
const smallOf = (ph) => (ph && (S.photoUrls[ph.thumb] || S.photoUrls[ph.path])) || '';
// 一覧の写真：選んだもの（p.cover = 'google' か 写真の path）→ いちばん新しい自分たちの写真 → Google の写真
function coverPick(pid) {
  const p = placeById(pid), phs = placePhotos(pid);
  const g = p?.photo_url && !S.badPhotos.has(pid) ? { google: p.photo_url } : null;
  if (p?.cover === 'google' && g) return g;
  const own = (p?.cover && phs.find((x) => x.path === p.cover && S.photoUrls[x.path])) || phs.filter((x) => S.photoUrls[x.path]).slice(-1)[0];
  return own ? { own } : g;
}
const coverUrl = (pid) => { const c = coverPick(pid); return !c ? null : c.google || S.photoUrls[c.own.path]; };
const coverSmall = (pid) => { const c = coverPick(pid); return !c ? null : c.google ? gSmall(c.google) : smallOf(c.own); };

/* ---------- 圏外でも見られるように ----------
   最後に読んだ内容を端末に残しておき、ひらいた瞬間はそれを出す。ログアウトで消す */
const SNAP = 'omise-snap', URLS = 'omise-urls';
const SNAP_KEYS = ['places', 'visits', 'photos', 'recs', 'profiles', 'cooks', 'recipes', 'cookPhoto'];
function readSnap() { try { const x = JSON.parse(localStorage.getItem(SNAP)); return x?.user?.id && Array.isArray(x.data?.places) ? x : null; } catch { return null; } }
function saveSnap() {
  try { localStorage.setItem(SNAP, JSON.stringify({ user: { id: S.user.id, email: S.user.email }, at: Date.now(), data: Object.fromEntries(SNAP_KEYS.map((k) => [k, S[k]])) })); } catch { /* 容量がないときは残さない */ }
}
function clearLocal() {
  [SNAP, URLS].forEach((k) => localStorage.removeItem(k));
  if (window.caches) caches.delete('omise-photo-v1').catch(() => {});
}
const isNetErr = (e) => !navigator.onLine || e?.name === 'AuthRetryableFetchError' || /fetch|load failed|network|timeout|connection/i.test(e?.message || String(e || ''));
const errText = (e) => (isNetErr(e) ? '電波がないので保存できませんでした。つながってからもう一度どうぞ' : '保存できませんでした：' + (e?.message || ''));
function setOffline(on) { $('#offline').hidden = !on; }

// 行った日の欄：日付を入れる／覚えていない（レシピ帖の「作った日」と同じ）
function dateField(id, value) {
  return `<div class="field"><span>行った日</span>
    <div class="seg date-seg" role="radiogroup" aria-label="行った日"><button type="button" data-dmode="day" data-for="${id}" class="${value ? 'on' : ''}" aria-pressed="${!!value}"><i class="ti ti-calendar"></i>日付を入れる</button><button type="button" data-dmode="none" data-for="${id}" class="${value ? '' : 'on'}" aria-pressed="${!value}"><i class="ti ti-calendar-question"></i>覚えていない</button></div>
    <input type="date" id="${id}" value="${value || ''}" max="${today()}" ${value ? '' : 'hidden'}>${value ? '' : `<p class="small muted" id="${id}Note" style="margin:0">日付なしで残します（カレンダーには出ません）</p>`}</div>`;
}
function setDateMode(id, none) {
  $$(`[data-for="${id}"]`).forEach((x) => { const on = (x.dataset.dmode === 'none') === none; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
  const d = $('#' + id); d.hidden = none; if (!none && !d.value) d.value = today();
  const n = $('#' + id + 'Note');
  if (none && !n) d.insertAdjacentHTML('afterend', `<p class="small muted" id="${id}Note" style="margin:0">日付なしで残します（カレンダーには出ません）</p>`);
  if (!none && n) n.remove();
}
function bindDateField(id, onTouch) {
  $$(`[data-for="${id}"]`).forEach((b) => b.onclick = () => { setDateMode(id, b.dataset.dmode === 'none'); onTouch && onTouch(); });
}
// 覚えていない → null
const dateValue = (id) => ($(`[data-for="${id}"][data-dmode="none"]`)?.classList.contains('on') ? null : ($('#' + id).value || today()));

function personName(uid) {
  if (!uid) return '';
  const pr = S.profiles.find((x) => x.id === uid);
  if (pr && pr.display_name) return pr.display_name;
  return uid === S.user?.id ? 'あなた' : 'あいて';
}

function thumb(p, extra = '') {
  const url = coverSmall(p.id);
  const icon = p.status === 'went' ? 'ti-tools-kitchen-2' : 'ti-bookmark';
  return url
    ? `<div class="thumb ${extra}" style="background-image:url('${esc(url)}')"></div>`
    : `<div class="thumb ${p.status} ${extra}"><i class="ti ${icon}"></i></div>`;
}

/* ---------- トースト（元に戻す付き） ---------- */
// まんなかに出るお知らせ（お祝いなど）。背景か「閉じる」を押すと消える
function popup({ icon = '', cls = '', title = '', text = '', button = '閉じる' }) {
  document.querySelector('.pop-back')?.remove();
  const el = document.createElement('div');
  el.className = 'pop-back';
  el.innerHTML = `<div class="pop ${cls}" role="dialog" aria-modal="true">
    ${icon ? `<div class="pop-icon"><i class="ti ${icon}"></i></div>` : ''}
    <div class="pop-title">${title}</div>${text ? `<div class="pop-text">${text}</div>` : ''}
    <button class="btn honey block">${esc(button)}</button></div>`;
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 180); };
  el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('button')) close(); });
  document.body.appendChild(el);
}

/* ---------- シート ---------- */
const INPUT_SHEETS = ['form', 'visit', 'compare'];   // 書きかけがありうる画面
const inInput = () => INPUT_SHEETS.includes(S.sheetCtx?.type);
function openSheet(html, ctx = null) {
  if (S.miniMap) { S.miniMap.remove(); S.miniMap = null; }
  S.sheetCtx = ctx; document.body.dataset.sheet = inInput() ? 'input' : 'info'; markSel();
  if (!inInput()) S.dirty = false;
  $('#sheetBody').innerHTML = html;
  $('#sheet').hidden = false; $('#sheetBackdrop').hidden = false;
  $('#sheetBody').scrollTop = 0;
}
function closeSheet() {
  if (S.miniMap) { S.miniMap.remove(); S.miniMap = null; }
  S.sheetCtx = null; S.dirty = false; document.body.dataset.sheet = ''; markSel();
  $('#sheet').hidden = true; $('#sheetBackdrop').hidden = true;
}
// 開いているお店を 一覧と地図で目立たせる（iPad の横向き）。地図の外にあるときは そこへ動かす
let selId = '';
const selPlace = () => (WIDE.matches && S.sheetCtx?.type === 'place' ? S.sheetCtx.id : '');
function markSel() {
  const id = selPlace();
  $$('#listBody [data-pid]').forEach((b) => b.classList.toggle('sel', !!id && b.dataset.pid === id));
  if (id === selId) return;
  selId = id; renderMap();
  const p = id && placeById(id), b = p && p.lat != null && S.map?.getBounds?.();
  if (b && !(p.lat < b.n && p.lat > b.s && p.lng < b.e && p.lng > b.w)) S.map.setView([p.lat, p.lng], Math.max(S.map.getZoom(), 15));
}
// 人が閉じようとしたとき：書きかけなら 先にたずねる
function askClose() {
  if (!(inInput() && S.dirty)) return closeSheet();
  if ($('.pop-back')) return;
  const el = document.createElement('div'); el.className = 'pop-back';
  el.innerHTML = `<div class="pop" role="alertdialog" aria-modal="true"><div class="pop-title">まだ保存していません</div>
    <div class="pop-text">閉じると書いた内容は消えます</div>
    <button class="btn primary block" data-stay>続けて書く</button><button class="btn ghost block" data-leave style="margin-top:6px">消して閉じる</button></div>`;
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-leave]')) { el.remove(); closeSheet(); }
    else if (e.target === el || e.target.closest('[data-stay]')) el.remove();
  });
  document.body.appendChild(el);
}
const closeBtn = '<button class="icon-btn" data-close aria-label="閉じる"><i class="ti ti-x"></i></button>';
$('#sheetBackdrop').addEventListener('click', askClose);
$('#sheetBody').addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) return askClose();
  if (inInput() && e.target.closest('[data-choice] button, #fGenreChips button, #fvBucket button, [data-dmode], #fResults button, #cNew, #cOld, #cTie')) S.dirty = true;
});
['input', 'change'].forEach((ev) => $('#sheetBody').addEventListener(ev, (e) => { if (inInput() && e.target.id !== 'fSearch') S.dirty = true; }));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#sheet').hidden) askClose(); });

/* ---------- ログイン ---------- */
function showLogin() {
  $('#app').hidden = true; $('#login').hidden = false;
}
$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const btn = e.target.querySelector('button'); btn.disabled = true;
  $('#loginErr').hidden = true;
  const { data, error } = await sb.auth.signInWithPassword({ email: fd.get('email').trim(), password: fd.get('password') });
  btn.disabled = false;
  if (error) {
    $('#loginErr').textContent = 'メールアドレスかパスワードが違うようです。';
    $('#loginErr').hidden = false; return;
  }
  e.target.reset();
  start(data.user);
});

const getSession = (ms) => Promise.race([
  sb.auth.getSession().then(({ data, error }) => ({ session: data?.session || null, error }), (error) => ({ session: null, error })),
  new Promise((r) => setTimeout(() => r({ session: null, error: { message: 'timeout' } }), ms)),
]);
async function init() {
  sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') { clearLocal(); location.reload(); } });
  const snap = readSnap();
  const { session, error } = await getSession(snap ? 3000 : 20000);
  if (session) return start(session.user);
  // 圏外でログインを確かめられないときは 前に見た内容だけ出す
  if (snap && error && isNetErr(error)) { setOffline(true); return start(snap.user); }
  if (!error) clearLocal();
  showLogin();
}

let started = false, connected = false;
async function connect() {
  if (connected) return loadAll();
  const { session, error } = await getSession(8000);
  if (!session) { if (error) setOffline(true); else showLogin(); return; }
  if (connected) return; connected = true;
  S.user = session.user;
  sb.from('profiles').upsert({ id: S.user.id }, { onConflict: 'id', ignoreDuplicates: true }).then(() => {});
  await loadAll();
  subscribe();
}
window.addEventListener('online', () => { if (started) connect(); });
document.addEventListener('visibilitychange', () => { if (started && !document.hidden) connect(); });
setInterval(() => { if (started && !connected && !document.hidden && navigator.onLine) connect(); }, 30000);   // 弱い電波でひらいたとき
window.addEventListener('offline', () => { if (started) setOffline(true); });

async function start(user) {
  S.user = user;
  $('#login').hidden = true; $('#app').hidden = false;
  if (started) { connect(); return; } started = true;
  if (!navigator.onLine) setOffline(true);
  S.map = MapKit.stub();
  const snap = readSnap();
  if (snap?.user.id === user.id) { Object.assign(S, snap.data); renderAll(); }
  const mapReady = MapKit.ready.then(() => { initMap(); S.fitted = false; renderMap(); }).catch((e) => console.warn('map', e));
  await connect();
  await mapReady;
  const share = sessionStorage.getItem('gohan-share'), shot = sessionStorage.getItem('gohan-shot');
  sessionStorage.removeItem('gohan-share'); sessionStorage.removeItem('gohan-shot');
  if (shot) openPlaceForm(null, { shot });
  else if (share) openPlaceForm(null, { share });
  // レシピ帖のカレンダーから ?p=お店 で来たら そのお店を開く
  const want = sessionStorage.getItem('gohan-open'); sessionStorage.removeItem('gohan-open');
  if (want && placeById(want)) openPlace(want);
}

// 共有ボタンから ?share=… で開かれたら 中身をとっておいて アドレスはきれいにする
(() => {
  const q = new URLSearchParams(location.search);
  const share = [q.get('share'), q.get('text'), q.get('url')].filter(Boolean).join('\n').trim();
  const shot = (q.get('shot') || '').trim();   // スクショから iPhone が読み取った文字（ショートカット「おみせ帖（スクショ）」）
  const open = (q.get('p') || '').trim();
  if (share) sessionStorage.setItem('gohan-share', share.slice(0, 2000));
  if (shot) sessionStorage.setItem('gohan-shot', shot.slice(0, 4000));
  if (/^[\w-]{8,}$/.test(open)) sessionStorage.setItem('gohan-open', open);
  if (share || shot || open) history.replaceState(null, '', location.pathname);
})();

/* ---------- データ ---------- */
async function loadAll() {
  const [p, v, ph, r, pr, hc, hr, hp] = await Promise.all([
    sb.from('places').select('*').order('created_at', { ascending: false }),
    sb.from('visits').select('*').order('visited_on', { ascending: false }),
    sb.from('photos').select('*').order('created_at', { ascending: true }),
    sb.from('recommendations').select('*').eq('status', 'new').order('created_at', { ascending: false }),
    sb.from('profiles').select('*'),
    // レシピ帖の「作った」記録（きろくのカレンダーに家ごはんとして出す）
    sb.from('cooks').select('id,recipe_id,cooked_on,score').order('cooked_on', { ascending: false }).limit(1000),
    sb.from('recipes').select('id,title,thumb_url'),
    sb.from('recipe_photos').select('cook_id,path').order('created_at', { ascending: true }),
  ]);
  const err = [p, v, ph, r, pr].find((x) => x.error);
  if (err) {
    console.error(err.error);
    if (isNetErr(err.error)) setOffline(true);
    if (!S.places.length || !isNetErr(err.error)) toast('データを読み込めませんでした。通信を確認してください。');
    return;
  }
  setOffline(false);
  S.places = p.data; S.visits = v.data; S.photos = ph.data; S.recs = r.data; S.profiles = pr.data;
  S.cooks = hc.error ? [] : hc.data; S.recipes = hr.error ? [] : hr.data;
  S.cookPhoto = {}; (hp.error ? [] : hp.data).forEach((x) => { if (x.cook_id && !S.cookPhoto[x.cook_id]) S.cookPhoto[x.cook_id] = x.path; });
  await signPhotos();
  saveSnap();
  renderAll();
  loadJikka();
  tbFill().finally(async () => { await checkGoogle(); await photoFill(); await thumbFill(); });
}

// Google の写真のリンクは いつか切れる。ひらくたびに1回だけ確かめて 切れていたら取り直す
let googleChecked = false;
const imgOk = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(true); i.onerror = () => r(false); i.src = u; });
async function checkGoogle() {
  if (googleChecked || !navigator.onLine) return;
  googleChecked = true;
  const list = S.places.filter((p) => p.photo_url && coverPick(p.id)?.google);
  const bad = [];
  for (let i = 0; i < list.length; i += 6) {
    const part = list.slice(i, i + 6), ok = await Promise.all(part.map((p) => imgOk(gSmall(p.photo_url))));
    part.forEach((p, k) => { if (!ok[k]) bad.push(p); });
  }
  if (!bad.length) return;
  // たまたまの失敗かもしれないので 少し待ってもう一度
  await new Promise((r) => setTimeout(r, 3000));
  if (!navigator.onLine) { googleChecked = false; return; }
  for (const p of bad) if (!(await imgOk(gSmall(p.photo_url)))) S.badPhotos.add(p.id);
  if (S.badPhotos.size) { renderList(); renderLog(); }
}

// お店のサムネ用に Google の写真から「料理の写真」を選んでもらう（1回8軒まで・10分以上あける）
// photo_food：true＝料理の写真 / false＝料理の写真がなかった（外観など） / null＝まだ（AI が混んでいたときも null のまま次にまわす）
let photoRunning = false;
const photoBusy = new Set();
const readJson = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const putJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 容量がない */ } };
const PNEXT = 'omise-photo-next2', PNONE = 'omise-photo-none2', PWHY = 'omise-photo-why';
async function whyOf(e) {
  let t = ''; try { t = (await e.context.clone().json()).error || ''; } catch { /* 理由なし */ }
  return [e?.context?.status, t || e?.message].filter(Boolean).join(' ').slice(0, 300);
}
// お店1軒の写真を探して保存する。'food' 料理が見つかった / 'none' なかった / 'busy' AI が答えられない。失敗は例外
async function photoOne(p) {
  photoBusy.add(p.id);
  try {
    const r = await findPlace({ action: 'photo', name: p.name, lat: p.lat ?? undefined, lng: p.lng ?? undefined });
    if (r?.why) putJson(PWHY, { at: Date.now(), name: p.name, why: r.why });
    if (!r?.url) return 'none';
    // AI が答えられなかったときは 写真がないお店にだけ仮の1枚を入れる
    if (r.food == null && p.photo_url && !S.badPhotos.has(p.id)) return 'busy';
    const patch = { photo_url: r.url, photo_by: r.by || null, photo_food: r.food ?? null };
    const { error } = await sb.from('places').update(patch).eq('id', p.id);
    if (error) throw error;
    Object.assign(p, patch); const cur = placeById(p.id); if (cur) Object.assign(cur, patch);
    S.badPhotos.delete(p.id);
    return r.food == null ? 'busy' : r.food ? 'food' : 'none';
  } catch (e) { putJson(PWHY, { at: Date.now(), name: p.name, why: await whyOf(e) }); throw e; }
  finally { photoBusy.delete(p.id); }
}
// いま追加したお店：順番を待たずに すぐ探す
async function photoNow(p) {
  if (!p?.id || photoBusy.has(p.id)) return;
  try { await photoOne(p); saveSnap(); renderAll(); } catch (e) { console.warn('photo', p.name, e); }
}
const photoTodo = () => {
  const now = Date.now(), tried = readJson(PNONE, {});   // 見つからなかったお店は 1か月は聞かない
  const rank = (p) => (S.badPhotos.has(p.id) ? 0 : placePhotos(p.id).length ? 3 : p.photo_url ? 2 : 1);
  return S.places.filter((p) => (p.photo_food == null || S.badPhotos.has(p.id)) && !photoBusy.has(p.id) && !(now < (tried[p.id] || 0)) && p.name && !S.hidden.has(p.id))
    .sort((a, b) => rank(a) - rank(b) || String(b.created_at).localeCompare(String(a.created_at)));
};
// ひらくたびに うしろで8軒ずつ（10分以上あける）。force＝設定のボタンから
async function photoFill(force = false, say = () => {}) {
  if (photoRunning || !connected || !navigator.onLine || (!force && Date.now() < readJson(PNEXT, 0))) return null;
  const todo = photoTodo().slice(0, 8), sum = { food: 0, none: 0, busy: 0, fail: 0 };
  if (!todo.length) return sum;
  photoRunning = true; let wait = 10;
  putJson(PNEXT, Date.now() + wait * 60000);
  const tried = readJson(PNONE, {});
  for (const [i, p] of todo.entries()) {
    say(i + 1, todo.length);
    let r; try { r = await photoOne(p); } catch (e) { console.warn('photo', p.name, e); r = 'fail'; }
    sum[r]++;
    if (r === 'none' && p.photo_food == null) tried[p.id] = Date.now() + 30 * 864e5;
    if (r === 'fail') tried[p.id] = Date.now() + 864e5;   // このお店は あした もう一度
    if (r === 'busy') { wait = 60; break; }
    if (sum.fail > 1) { wait = 30; break; }
  }
  photoRunning = false; putJson(PNONE, tried); putJson(PNEXT, Date.now() + wait * 60000);
  if (sum.food + sum.none + sum.busy) { saveSnap(); renderMap(); renderList(); renderLog(); }
  return sum;
}

// 前に入れた写真にも 小さい版を作る（ひらくたびに8枚まで）
let thumbRunning = false, thumbDone = false;
async function thumbFill() {
  if (thumbRunning || thumbDone || !connected || !navigator.onLine) return;
  thumbRunning = true; let n = 0;
  try {
    for (const ph of S.photos.filter((x) => !x.thumb && S.photoUrls[x.path]).slice(0, 8)) {
      const res = await fetch(S.photoUrls[ph.path]); if (!res.ok) continue;
      const thumb = await uploadThumb(await res.blob(), ph.path); if (!thumb) continue;
      const { error } = await sb.from('photos').update({ thumb }).eq('id', ph.id);
      if (!error) { ph.thumb = thumb; n++; }
    }
  } catch (e) { console.warn('thumb', e); }
  thumbRunning = false; thumbDone = true;
  if (n) { await signPhotos(); saveSnap(); }
}
async function uploadThumb(file, path) {
  try {
    const { blob } = await compress(file, 480, 0.75);
    const thumb = path.replace(/\.\w+$/, '') + '_s.jpg';
    const { error } = await sb.storage.from('photos').upload(thumb, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: true });
    return error ? null : thumb;
  } catch { return null; }
}
/* ---------- 食べログ（スコア・予約可否・営業時間） ---------- */
const tbCache = {}, tbTried = new Set();
const isTb = (u) => /^https:\/\/(s\.)?tabelog\.com\//.test(u || '');
const tbScore = (o) => (o?.tabelog_score != null ? Number(o.tabelog_score).toFixed(2) : '');
// リストの中（ボタンの中）用は span、詳細ではリンク
const tbBadge = (o, link = false) => {
  const s = tbScore(o); if (!s) return '';
  const inner = `<b>食べログ</b>${s}`;
  return link && o.tabelog_url ? `<a class="badge tb" href="${esc(o.tabelog_url)}" target="_blank" rel="noopener">${inner}</a>` : `<span class="badge tb">${inner}</span>`;
};
async function tbGet(o) {
  const url = isTb(o.tabelog_url) ? o.tabelog_url : isTb(o.url) ? o.url : '';
  return findPlace({ action: 'tabelog', name: o.name, lat: o.lat, lng: o.lng, url });
}
// 1軒ぶん取ってきて保存（場所が空いている項目だけ埋める。自分で入れたものは変えない）
async function tbOne(table, o) {
  if (tbTried.has(o.id)) return false;
  tbTried.add(o.id);
  let d; try { d = await tbGet(o); } catch { return false; }
  if (!d) return false;
  tbCache[o.id] = d;
  const patch = { tabelog_url: d.url || '', tabelog_score: d.score ?? null };
  if (table === 'places') {
    if (o.reservation == null && d.reservation) patch.reservation = d.reservation;
    if (!o.hours && !(o.closed_days || []).length && d.hours) { patch.hours = d.hours; patch.closed_days = d.closed_days || []; }
  }
  const { error } = await sb.from(table).update(patch).eq('id', o.id);
  if (error) return false;
  Object.assign(o, patch);
  return true;
}
// まだ食べログを見ていないお店を 少しずつ調べる（ひらくたびに12軒まで）
let tbRunning = false;
let tbLeft = 24;   // ひらいている間に自動で調べるのは 24軒まで
async function tbFill() {
  if (tbRunning || !connected || tbLeft <= 0) return;
  tbRunning = true; let changed = false;
  try {
    const todo = [...S.recs.map((r) => ['recommendations', r]), ...S.places.map((p) => ['places', p])]
      .filter(([, o]) => o.tabelog_url == null && !tbTried.has(o.id)).slice(0, Math.min(12, tbLeft));
    tbLeft -= todo.length;
    for (const [table, o] of todo) if (await tbOne(table, o)) changed = true;
  } finally { tbRunning = false; }
  if (changed) renderAll();
}

// 写真のリンク（7日間有効）。同じリンクを使い回すと 端末に残った写真をそのまま使えて速い
const urlExp = {};
Object.entries(readJson(URLS, {})).forEach(([path, [u, e]]) => { S.photoUrls[path] = u; urlExp[path] = e; });
async function signPhotos() {
  const all = [...S.photos.flatMap((x) => [x.path, x.thumb]), ...Object.values(S.cookPhoto || {})].filter(Boolean);
  const need = all.filter((path) => !S.photoUrls[path] || !(urlExp[path] > Date.now() + 86400000));
  for (let i = 0; i < need.length; i += 100) {
    const { data } = await sb.storage.from('photos').createSignedUrls(need.slice(i, i + 100), 60 * 60 * 24 * 7);
    (data || []).forEach((d) => { if (d.signedUrl) { S.photoUrls[d.path] = d.signedUrl; urlExp[d.path] = Date.now() + 7 * 86400000; } });
  }
  if (need.length) try { localStorage.setItem(URLS, JSON.stringify(Object.fromEntries(all.filter((x) => S.photoUrls[x] && urlExp[x]).map((x) => [x, [S.photoUrls[x], urlExp[x]]])))); } catch { /* 容量がない */ }
}

let reloadTimer = null;
function subscribe() {
  const onChange = (payload) => {
    if (payload.table === 'places' && payload.eventType === 'INSERT' && payload.new.created_by && payload.new.created_by !== S.user.id) {
      toast(`${personName(payload.new.created_by)}が「${payload.new.name}」を追加しました`);
    }
    if (payload.table === 'places' && payload.eventType === 'INSERT' && payload.new.guest_by) toast(`${san(payload.new.guest_by)}が「${payload.new.name}」を追加しました`);
    if (payload.eventType === 'UPDATE' && payload.table === 'places') {
      const o = placeById(payload.new.id);
      const same = (k) => (/_at$/.test(k) ? !!payload.new[k] === !!o[k] : JSON.stringify(payload.new[k] ?? null) === JSON.stringify(o[k] ?? null));
      if (o && Object.keys(payload.new).every((k) => k === 'updated_at' || same(k))) return;
    }
    clearTimeout(reloadTimer); reloadTimer = setTimeout(loadAll, 1200);
  };
  sb.channel('db')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'places' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'visits' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'recommendations' }, onChange)
    .subscribe();
}

function renderAll() {
  renderMap(); renderList(); renderRecs(); renderLog();
  if (S.sheetCtx?.type === 'place') {
    if (placeById(S.sheetCtx.id) && !S.hidden.has(S.sheetCtx.id)) {
      const st = $('#sheetBody').scrollTop; openPlace(S.sheetCtx.id); $('#sheetBody').scrollTop = st;
    } else closeSheet();
  }
}

/* ---------- タブ ---------- */
function showTab(name) {
  document.body.dataset.view = name;
  $$('.tab[data-view]').forEach((x) => x.classList.toggle('on', x.dataset.view === name));
  $$('.view').forEach((v) => { v.hidden = v.id !== 'view-' + name; });
  if (name === 'map' || WIDE.matches) setTimeout(() => S.map && S.map.resize(), 0);
}
$$('.tab[data-view]').forEach((b) => b.addEventListener('click', () => {
  if (!$('#sheet').hidden && !inInput()) closeSheet();   // iPad では詳細を出したまま タブを押せる
  showTab(b.dataset.view);
}));
// iPad を回したとき：地図の大きさと しぼりこみを合わせる
WIDE.addEventListener('change', () => { S.map?.resize(); renderMap(); });
// 新しい版が出ていれば切り替える。切り替えたあとも 同じタブに戻る
window.addEventListener('pagehide', () => { try { sessionStorage.setItem('omise-tab', document.body.dataset.view); } catch { /* 戻れないだけ */ } });
try { const t = sessionStorage.getItem('omise-tab'); if (['list', 'recs', 'log'].includes(t)) showTab(t); } catch { /* はじめのタブ */ }
autoUpdate(() => $('#sheet').hidden && $('#toast').hidden && !$('.pop-back') && !typing() && !$('#loginForm [name=password]').value);
$('#addBtn').addEventListener('click', () => openPlaceForm());
$('#settingsBtn').addEventListener('click', openSettings);

/* ---------- 地図 ---------- */
// 地図は map.js（Google マップ。使えないときは OpenStreetMap）
function initMap() {
  S.map = MapKit.create($('#map'), { center: [35.6749, 139.7628], zoom: 13, credit: true });
}

// 実家の帖のお店（見るだけ）。両親が「行きたい」「行った」に入れたお店があるときだけ 地図に「実家」のボタンが出る
async function loadJikka() {
  try {
    const { data, error } = await sb.from('book_places').select('id,name,lat,lng,status,score,biz').in('status', ['want', 'went']);
    if (error) throw error;
    S.jikka = data.filter((p) => p.lat != null && p.biz !== 'closed');
    $('#jikkaChip').hidden = !S.jikka.length;
    if (S.mapFilter === 'jikka') renderMap();
  } catch (e) { console.warn('jikka', e); }
}
function renderMap() {
  if (!S.map) return;
  if (S.mapFilter === 'jikka') {
    S.map.setPins((S.jikka || []).map((p) => ({ lat: p.lat, lng: p.lng, status: p.status, title: p.name, html: `<div class="pin jikka">${p.score != null ? `<b>${Number(p.score)}</b>` : '<i class="ti ti-home-heart"></i>'}</div>`, onClick: () => { location.href = 'jikka/?p=' + encodeURIComponent(p.id); } })));
    return;
  }
  // iPad の横向きでは 左の一覧と同じお店だけを出す
  const ps = (WIDE.matches ? listed() : visiblePlaces().filter((p) => matchFilter(p, S.mapFilter))).filter((p) => p.lat != null);
  S.map.setPins(ps.map((p) => ({ lat: p.lat, lng: p.lng, html: p.id === selPlace() ? pinHtml(p).replace('class="pin ', 'class="pin sel ') : pinHtml(p), status: p.status, title: p.name, onClick: () => openPlace(p.id) })));
  if (!S.fitted && ps.length) {
    S.fitted = true;
    S.map.fit(ps.map((p) => [p.lat, p.lng]), { padding: 50, maxZoom: 15 });
  }
}

$$('.map-chips .chip').forEach((b) => b.addEventListener('click', () => {
  S.mapFilter = WIDE.matches && S.mapFilter === b.dataset.filter ? 'all' : b.dataset.filter;   // 並べているときは もう一度押すと戻る
  $$('.map-chips .chip').forEach((x) => x.classList.toggle('on', x.dataset.filter === S.mapFilter));
  renderMap();
  if (S.mapFilter === 'jikka' && S.map && S.jikka?.length) S.map.fit(S.jikka.map((p) => [p.lat, p.lng]), { padding: 60, maxZoom: 15 });
}));

function locate() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) { toast('この端末では現在地が使えません'); return resolve(null); }
    navigator.geolocation.getCurrentPosition((pos) => {
      S.me = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      if (S.map) S.map.me(S.me);
      resolve(S.me);
    }, () => { toast('現在地を取得できませんでした。位置情報の許可を確認してください。', null, null, 4000); resolve(null); },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  });
}
$('#locBtn').addEventListener('click', async () => { const me = await locate(); if (me) S.map.setView([me.lat, me.lng], 16); });
$('#nearbyBtn').addEventListener('click', openNearby);

/* ---------- リスト ---------- */
$('#q').addEventListener('input', (e) => { S.q = e.target.value.trim(); renderList(); if (WIDE.matches) renderMap(); });
$$('#listFilter button').forEach((b) => b.addEventListener('click', () => {
  S.listFilter = b.dataset.v; $$('#listFilter button').forEach((x) => x.classList.toggle('on', x === b)); renderList();
  if (WIDE.matches) { if (S.mapFilter === 'jikka') { S.mapFilter = 'all'; $$('.map-chips .chip').forEach((x) => x.classList.toggle('on', x.dataset.filter === 'all')); } renderMap(); }
}));
$('#listSort').addEventListener('change', async (e) => {
  S.listSort = e.target.value;
  if (S.listSort === 'near' && !S.me) await locate();
  renderList();
});

function placeCard(p, right = '') {
  const meta = [p.genre, p.budget ? BUDGET[p.budget] : '', shortArea(p.address)].filter(Boolean).join(' · ');
  const side = right || (p.status === 'went'
    ? (p.score != null ? `<div class="score">${p.score}<small>点</small></div>` : '')
    : hearts(p.want_level));
  return `<button class="card pcard" data-pid="${p.id}">${thumb(p)}
    <div class="info"><div class="name">${esc(p.name)}</div><div class="meta">${esc(meta) || '&nbsp;'}</div>
    <div class="row gap8">${p.status === 'went' ? '<span class="badge went"><i class="ti ti-circle-check-filled"></i>行った</span>' : '<span class="badge want"><i class="ti ti-bookmark-filled"></i>行きたい</span>'}${p.hall_at ? hallBadge : ''}${tbBadge(p)}${p.again ? '<span class="badge plain">また行きたい</span>' : ''}</div></div>
    <div>${side}</div></button>`;
}

// 一覧に出すお店（しぼりこみと検索のあと）
function listed() {
  const q = S.q.toLowerCase(), ps = visiblePlaces().filter((p) => matchFilter(p, S.listFilter));
  return !q ? ps : ps.filter((p) => [p.name, p.genre, p.address, p.memo, ...(p.tags || [])].filter(Boolean).join(' ').toLowerCase().includes(q));
}
function renderList() {
  const q = S.q, ps = listed();
  const by = {
    new: (a, b) => b.created_at.localeCompare(a.created_at),
    score: (a, b) => (b.score ?? -1) - (a.score ?? -1),
    want: (a, b) => (b.want_level ?? 0) - (a.want_level ?? 0) || b.created_at.localeCompare(a.created_at),
    near: (a, b) => {
      if (!S.me) return 0;
      const da = a.lat != null ? distM(S.me, a) : 1e9, db = b.lat != null ? distM(S.me, b) : 1e9;
      return da - db;
    },
  };
  ps.sort(by[S.listSort]);
  const hallHead = S.listFilter === 'hall'
    ? `<div class="hall-head"><i class="ti ti-crown"></i><div class="grow"><b>${HALL_NAME}</b><div class="small">ふたりの殿堂入り。お店の詳細から認定できます</div></div><div class="hall-count">${hallCount()}<small>/${HALL_MAX}</small></div></div>` : '';
  $('#listBody').innerHTML = hallHead + (ps.length
    ? ps.map((p) => placeCard(p, S.listSort === 'near' && S.me && p.lat != null ? `<div class="dist small">${fmtDist(distM(S.me, p))}</div>` : '')).join('')
    : `<div class="empty"><i class="ti ti-bowl-chopsticks"></i>${S.listFilter === 'hall' && !q ? 'まだ百名店はありません。<br>行ったお店の詳細から認定しましょう' : S.places.length ? '見つかりませんでした' : 'まだお店がありません。<br>下の＋から追加しましょう'}</div>`);
  markSel();
}
$('#listBody').addEventListener('click', (e) => { const c = e.target.closest('[data-pid]'); if (c) openPlace(c.dataset.pid); });

/* ---------- お店の詳細 ---------- */
function openPlace(id) {
  const p = placeById(id); if (!p) return;
  const g = gmapsLinks(p);
  const vs = placeVisits(id);
  const rows = [
    p.address && ['住所', esc(p.address)],
    p.hours && ['営業時間', `${esc(p.hours)} ${openBadge(p)}`],
    p.closed_days?.length && ['定休日', p.closed_days.map((d) => DAYS[d]).join('・')],
    p.reservation && ['予約', RES[p.reservation]],
    p.tags?.length && ['タグ', p.tags.map(esc).join('、')],
    p.via && ['紹介', `${esc(p.via)}さん${p.ref_url && p.ref_url !== p.url ? ` <a href="${esc(p.ref_url)}" target="_blank" rel="noopener">紹介を見る</a>` : ''}`],
    p.url && ['リンク', `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.url)}</a>`],
    p.memo && ['メモ', esc(p.memo).replace(/\n/g, '<br>')],
    p.guest_by ? ['追加した人', `${esc(san(p.guest_by))}（ゲスト）`] : p.created_by && ['追加した人', esc(personName(p.created_by))],
  ].filter(Boolean);

  const visitsHtml = vs.map((v) => {
    const phs = visitPhotos(v.id);
    return `<div class="visit">
      <div class="row gap8"><b class="grow">${v.visited_on ? fmtDate(v.visited_on) : '日付なし'}</b>${v.score != null ? `<span class="score" style="font-size:22px">${v.score}<small>点</small></span>` : ''}</div>
      ${v.dishes?.length ? `<div class="small muted">食べたもの：${v.dishes.map(esc).join('、')}</div>` : ''}
      ${v.comment ? `<div>${esc(v.comment).replace(/\n/g, '<br>')}</div>` : ''}
      ${phs.length ? `<div class="photos">${phs.map((ph) => `<img loading="lazy" src="${esc(smallOf(ph))}" alt="">`).join('')}</div>` : ''}
      <div class="row gap8" style="justify-content:flex-end"><button class="btn ghost small" data-delvisit="${v.id}" style="min-height:36px;font-size:13px">この記録を削除</button><button class="btn line small" data-editvisit="${v.id}" style="min-height:36px;font-size:13px"><i class="ti ti-pencil"></i>なおす</button></div>
    </div>`;
  }).join('');

  openSheet(`
    <div class="sheet-title" style="margin-bottom:4px"><span></span>${closeBtn}</div>
    ${(() => { const cu = coverUrl(id), isG = cu && cu === p.photo_url, n = placePhotos(id).length + (p.photo_url ? 1 : 0);
      return cu ? `<div class="rec-photo d-photo"><img src="${esc(cu)}" alt="" ${isG ? 'onerror="this.parentNode.remove()"' : ''}>${isG && p.photo_by ? `<small style="left:6px;right:auto">写真：${esc(p.photo_by)}（Google）</small>` : ''}${n > 1 ? '<button class="hero-pick" id="dCover"><i class="ti ti-photo-edit"></i>サムネを選ぶ</button>' : ''}</div>` : ''; })()}
    <div class="d-head">
      <div class="grow">
        <h2>${esc(p.name)}</h2>
        <div class="d-meta">
          ${p.status === 'went' ? '<span class="badge went"><i class="ti ti-circle-check-filled"></i>行った</span>' : '<span class="badge want"><i class="ti ti-bookmark-filled"></i>行きたい</span>'}
          ${p.hall_at ? `<span class="badge hall"><i class="ti ti-crown"></i>${HALL_NAME}</span>` : ''}
          ${tbBadge(p, true)}
          ${p.genre ? `<span class="badge plain">${esc(p.genre)}</span>` : ''}
          ${p.budget ? `<span class="badge plain">${BUDGET[p.budget]}</span>` : ''}
          ${p.status === 'want' && p.want_level ? hearts(p.want_level) : ''}
        </div>
      </div>
      ${p.status === 'went' ? `<button class="d-score" id="dScore" aria-label="点数をつけ直す">${p.score != null ? `<div class="score">${p.score}</div><div class="small muted">点</div>` : '<div class="small muted" style="padding:6px 0">点数なし</div>'}<div class="fix"><i class="ti ti-pencil"></i>${p.score != null ? 'つけ直す' : 'つける'}</div></button>` : ''}
    </div>
    ${gmRow(g, p.tabelog_url)}
    <div class="row gap8">
      <button class="btn primary grow" id="dRecord"><i class="ti ti-pencil-heart"></i>${p.status === 'went' && vs.length ? 'また行った！' : '行った！記録する'}</button>
      <button class="btn line" id="dEdit"><i class="ti ti-edit"></i>編集</button>
    </div>
    ${p.status === 'went' ? `<div class="btn-pair" style="margin-top:10px">
      <button class="btn line tog again${p.again ? ' on' : ''}" id="dAgain" aria-pressed="${!!p.again}"><i class="ti ti-repeat"></i><span>${p.again ? 'また行きたい！' : 'また行きたい'}</span></button>
      <button class="btn line tog hall${p.hall_at ? ' on' : ''}" id="dHall" aria-pressed="${!!p.hall_at}"><i class="ti ti-crown"></i><span>${p.hall_at ? '百名店入り中' : '百名店に入れる'}</span></button></div>` : ''}
    ${rows.length ? `<dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` : ''}
    ${vs.length ? `<div class="section-h"><i class="ti ti-notebook"></i>記録（${vs.length}）</div>${visitsHtml}` : ''}
    <div class="row" style="justify-content:center;margin-top:18px"><button class="btn ghost" id="dDelete"><i class="ti ti-trash"></i>このお店を削除</button></div>
  `, { type: 'place', id });

  $('#dRecord').onclick = () => openVisitForm(id);
  // 点数をつけ直す：いちばん新しい記録をなおす（記録がなければ 新しく記録する）
  if ($('#dScore')) $('#dScore').onclick = () => { const last = vs.find((x) => x.score != null); last && p.score != null ? editVisit(last) : scoreNow(id); };
  $$('[data-editvisit]', $('#sheetBody')).forEach((b) => b.onclick = () => editVisit(S.visits.find((x) => x.id === b.dataset.editvisit)));
  $('#dEdit').onclick = () => openPlaceForm(p);
  if ($('#dCover')) $('#dCover').onclick = () => pickCover(p);
  // 押したらその場でボタンの色と文字を変える（レシピ帖と同じ）。保存はうしろで
  const flip = (btn, on, onText, offText) => { btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on); btn.querySelector('span').textContent = on ? onText : offText; btn.classList.remove('pop'); void btn.offsetWidth; if (on) btn.classList.add('pop'); };
  const quiet = async (patch, msg) => {
    const old = Object.fromEntries(Object.keys(patch).map((k) => [k, p[k]]));
    Object.assign(p, patch); renderBehind(p);
    const { error } = await sb.from('places').update(patch).eq('id', id);
    if (error) { Object.assign(p, old); renderBehind(p); toast(errText(error)); return false; }
    if (msg) toast(msg); return true;
  };
  if ($('#dAgain')) $('#dAgain').onclick = (e) => { const on = !p.again; flip(e.currentTarget, on, 'また行きたい！', 'また行きたい'); quiet({ again: on }, on ? '「また行きたい」に入れました' : '「また行きたい」を外しました'); };
  if ($('#dHall')) $('#dHall').onclick = async (e) => {
    const btn = e.currentTarget;
    if (p.hall_at) {
      const was = p.hall_at;
      flip(btn, false, '', '百名店に入れる');
      if (await quiet({ hall_at: null })) toast(`${HALL_NAME}から外しました`, '元に戻す', async () => { if (S.sheetCtx?.id === id) flip(btn, true, '百名店入り中', ''); await quiet({ hall_at: was }); }, 5000);
      return;
    }
    if (hallCount() >= HALL_MAX) {
      popup({ icon: 'ti-crown', title: `${HALL_NAME}は<br>${HALL_MAX}軒まで`, text: 'どこかを外してから<br>認定してください' });
      return;
    }
    flip(btn, true, '百名店入り中', '');
    if (!(await quiet({ hall_at: new Date().toISOString() }))) { flip(btn, false, '', '百名店に入れる'); return; }
    popup({ icon: 'ti-crown', cls: 'hall', title: `${p.name.length <= 14 ? `<span class="nw">「${esc(p.name)}」を</span>` : `「${esc(p.name)}」を`}<br><span class="nw">${HALL_NAME}に</span><span class="nw">認定しました</span>`, text: `<b class="pop-count">${hallCount()}</b><small> / ${HALL_MAX}軒</small>` });
  };
  $('#dDelete').onclick = () => deletePlace(p);
  $$('[data-delvisit]', $('#sheetBody')).forEach((b) => b.onclick = () => deleteVisit(b.dataset.delvisit));
}

// 詳細シートは開いたまま、うしろの地図・リスト・きろくと 詳細のバッジだけ描き直す
function renderBehind(p) {
  renderMap(); renderList(); renderLog();
  const m = $('#sheetBody .d-meta'); if (!m || S.sheetCtx?.id !== p.id) return;
  const hb = m.querySelector('.badge.hall');
  if (p.hall_at && !hb) (m.querySelector('.badge.went, .badge.want') || m).insertAdjacentHTML('afterend', `<span class="badge hall"><i class="ti ti-crown"></i>${HALL_NAME}</span>`);
  if (!p.hall_at && hb) hb.remove();
}
// 一覧に出す写真を選ぶ（自分たちの写真 か Google の写真）
function pickCover(p) {
  const phs = placePhotos(p.id).slice().reverse();
  const cur = coverUrl(p.id);
  const opt = (key, url, label) => `<button class="cover-opt${url === cur ? ' on' : ''}" data-cover="${esc(key)}"><img src="${esc(gSmall(url, 480))}" alt="">${label ? `<span>${esc(label)}</span>` : ''}</button>`;
  openSheet(`<div class="sheet-title"><h2>サムネを選ぶ</h2>${closeBtn}</div>
    <p class="hint" style="margin-top:0">リストや地図やカレンダーに出る写真です。選ばなければ いちばん新しい自分たちの写真 → Google の写真 の順で使います。</p>
    <div class="cover-grid">${phs.map((ph) => { const v = S.visits.find((x) => x.id === ph.visit_id); return S.photoUrls[ph.path] ? opt(ph.path, S.photoUrls[ph.path], v?.visited_on ? fmtDate(v.visited_on) : '自分の写真') : ''; }).join('')}
      ${p.photo_url ? opt('google', p.photo_url, 'Google の写真') : ''}</div>
    <button class="btn ghost block" id="cvBack" style="margin-top:12px"><i class="ti ti-arrow-left"></i>お店にもどる</button>`, { type: 'cover', id: p.id });
  $('#cvBack').onclick = () => openPlace(p.id);
  $$('[data-cover]').forEach((b) => b.onclick = async () => {
    const key = b.dataset.cover;
    const { error } = await sb.from('places').update({ cover: key }).eq('id', p.id);
    if (error) { toast(errText(error)); return; }
    p.cover = key; renderMap(); renderList(); renderLog(); openPlace(p.id); toast('サムネを変えました');
  });
}

function deletePlace(p) {
  S.hidden.add(p.id); closeSheet(); renderAll();
  toast(`「${p.name}」を削除しました`, '元に戻す', () => { S.hidden.delete(p.id); renderAll(); }, 5000, async () => {
    const paths = S.photos.filter((ph) => ph.place_id === p.id).flatMap((ph) => [ph.path, ph.thumb]).filter(Boolean);
    const { error } = await sb.from('places').delete().eq('id', p.id);
    if (error) { S.hidden.delete(p.id); toast('削除できませんでした'); }
    else if (paths.length) await sb.storage.from('photos').remove(paths);
    await loadAll();
  });
}

function deleteVisit(vid) {
  const v = S.visits.find((x) => x.id === vid); if (!v) return;
  S.hidden.add(vid); renderAll();
  toast('記録を削除しました', '元に戻す', () => { S.hidden.delete(vid); renderAll(); }, 5000, async () => {
    const paths = visitPhotos(vid).flatMap((ph) => [ph.path, ph.thumb]).filter(Boolean);
    const { error } = await sb.from('visits').delete().eq('id', vid);
    if (error) { S.hidden.delete(vid); toast('削除できませんでした'); await loadAll(); return; }
    if (paths.length) await sb.storage.from('photos').remove(paths);
    const rest = S.visits.filter((x) => x.place_id === v.place_id && x.id !== vid && x.score != null)
      .sort((a, b) => (b.visited_on || '').localeCompare(a.visited_on || ''));
    await sb.from('places').update({ score: rest[0]?.score ?? null }).eq('id', v.place_id);
    await loadAll();
  });
}

/* ---------- お店の追加・編集 ---------- */
function parseGmaps(url) {
  const out = {};
  try {
    const u = decodeURIComponent(url);
    const name = u.match(/\/place\/([^/@]+)/);
    if (name) out.name = name[1].replace(/\+/g, ' ').trim();
    const d = u.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || u.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || u.match(/[?&](?:q|query|ll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
    if (d) { out.lat = parseFloat(d[1]); out.lng = parseFloat(d[2]); }
  } catch (_) { /* ignore */ }
  return out;
}

function cleanAddr(r) {
  let parts = (r.display_name || '').split(',').map((s) => s.trim())
    .filter((s) => s && s !== '日本' && !/^\d{3}-?\d{4}$/.test(s));
  if (r.name && parts[0] === r.name) parts = parts.slice(1);
  return parts.reverse().join('');
}

async function geocode(q) {
  const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=jp&limit=6&accept-language=ja&q=${encodeURIComponent(q)}`;
  const r = await fetch(u); if (!r.ok) throw new Error('geocode'); return r.json();
}
async function reverseGeocode(lat, lng) {
  const u = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=ja&lat=${lat}&lon=${lng}`;
  const r = await fetch(u); if (!r.ok) return null; return r.json();
}

async function findPlace(body) {
  const { data, error } = await sb.functions.invoke('find-place', { body });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}
function blobToBase64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = rej; r.readAsDataURL(blob);
  });
}
function choiceHtml(name, items, value, cls = '') {
  return `<div class="choice ${cls}" data-choice="${name}">${items.map(([v, label]) =>
    `<button type="button" data-v="${v}" class="${(Array.isArray(value) ? value.includes(v) : value === v) ? 'on' : ''}">${label}</button>`).join('')}</div>`;
}

// 共有された文字を「リンク」と「探す言葉」に分ける
function parseShare(text) {
  const urls = (text.match(/https?:\/\/[^\s"'<>]+/g) || []).map((u) => u.replace(/[)\]、。]+$/, ''));
  const gmaps = urls.find((u) => /(google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps|maps\.google\.)/.test(u)) || '';
  const link = urls.find((u) => u !== gmaps) || '';
  const lines = text.replace(/https?:\/\/[^\s]+/g, '\n').split(/\n+/).map((s) => s.trim())
    .filter((s) => s && !/^(〒|\d{3}-\d{4}|日本、)/.test(s) && !/^(Google ?マップ|Instagram|TikTok)/i.test(s));
  let query = (lines[0] || '').replace(/[「」『』]/g, '').slice(0, 60);
  if (!query && gmaps) query = parseGmaps(gmaps).name || '';
  const ig = link.match(/instagram\.com\/([A-Za-z0-9._]+)\/?$/);   // プロフィールのリンクなら名前に
  return { gmaps, link, query, via: ig ? ig[1] : '' };
}

function openPlaceForm(place = null, opts = {}) {
  const editing = !!place;
  const f = place ? { ...place, tags: [...(place.tags || [])], closed_days: [...(place.closed_days || [])] }
    : { name: '', status: 'want', want_level: 2, budget: null, genre: '', closed_days: [], reservation: null, tags: [], hours: '', url: '', gmaps_url: '', memo: '', address: '', lat: null, lng: null };
  let autoAddr = !f.address;

  openSheet(`
    <div class="sheet-title"><h2>${editing ? 'お店を編集' : 'お店を追加'}</h2>${closeBtn}</div>
    <div class="form">
      <div class="field"><span>お店を探す</span>
        <div class="row gap8"><input id="fSearch" class="grow" type="search" enterkeyhint="search" placeholder="店名で探す（例：鳥貴族 有楽町）" style="min-height:46px;border-radius:12px;border:1.5px solid var(--line);padding:10px 12px;background:#fff">
          <button type="button" class="btn line" id="fSearchBtn" aria-label="探す"><i class="ti ti-search"></i></button></div>
        <label class="btn line block shot-btn"><i class="ti ti-photo-search"></i>スクショから探す（インスタ・X）<input type="file" accept="image/*" hidden id="fShot"></label>
        <label class="btn line block shot-btn"><i class="ti ti-map-pin-search"></i>写真の撮影場所から探す<input type="file" accept="image/*" hidden id="fGeo"></label>
        <div class="geo-results" id="fResults"></div>
      </div>
      <label class="field"><span>店名</span><input id="fName" required value="${esc(f.name)}" placeholder="例：〇〇食堂"></label>
      <div class="field"><span>場所</span>
        <div class="minimap" id="fMap"></div>
        <div class="row gap8" style="align-items:center"><span class="hint grow" id="fAddr">${f.address ? esc(f.address) : 'お店を探すか地図をタップして場所を決めます'}</span>
          <button type="button" class="btn line" id="fHere" aria-label="現在地"><i class="ti ti-current-location"></i></button></div>
      </div>
      <label class="field"><span>Googleマップのリンク（自動で入ります）</span>
        <input id="fGm" type="url" inputmode="url" placeholder="共有ボタンでコピーしたリンクも貼れます" value="${esc(f.gmaps_url)}">
        <span class="hint" id="fGmHint">「お店のページ」ボタンでこのリンクを開きます</span></label>
      <div class="field"><span>状態</span>${choiceHtml('status', [['want', '行きたい'], ['went', '行った']], f.status)}</div>
      <div class="field" id="fWantWrap" ${f.status === 'want' ? '' : 'hidden'}><span>行きたい度</span>${choiceHtml('want_level', [[1, 'いつか'], [2, '行きたい'], [3, 'ぜったい']], f.want_level, 'honey')}</div>
      <div class="field"><span>ジャンル</span><input id="fGenre" value="${esc(f.genre)}" placeholder="選ぶか入力">
        <div class="choice" id="fGenreChips">${GENRES.map((g) => `<button type="button" data-g="${g}" class="${f.genre === g ? 'on' : ''}">${g}</button>`).join('')}</div></div>
      <div class="field"><span>予算（ひとり）</span>${choiceHtml('budget', Object.entries(BUDGET).map(([k, v]) => [Number(k), v]), f.budget)}</div>
      <div class="field"><span>定休日</span>${choiceHtml('closed_days', DAYS.map((d, i) => [i, d]), f.closed_days)}</div>
      <div class="field"><span>予約</span>${choiceHtml('reservation', Object.entries(RES), f.reservation)}</div>
      <label class="field"><span>営業時間メモ</span><input id="fHours" value="${esc(f.hours)}" placeholder="例：11:30–14:00 / 17:30–22:00"></label>
      <label class="field"><span>タグ</span><input id="fTags" value="${esc((f.tags || []).join(' '))}" placeholder="例：記念日 テラス"></label>
      <label class="field"><span>紹介してくれた人</span><input id="fVia" value="${esc(f.via || '')}" placeholder="例：伊原葵"></label>
      <label class="field"><span>参考リンク（食べログ・Instagramなど）</span><input id="fUrl" type="url" inputmode="url" value="${esc(f.url)}"></label>
      <label class="field"><span>メモ</span><textarea id="fMemo">${esc(f.memo)}</textarea></label>
      <div class="f-visit" id="fVisit" hidden>
        <div class="section-h"><i class="ti ti-notebook"></i>記録と点数</div>
        ${dateField('fvDate', today())}
        <div class="field"><span>写真</span><div class="pick-grid" id="fvPhotos"></div></div>
        <label class="field"><span>食べたもの</span><input id="fvDishes" placeholder="例：つくね 親子丼"></label>
        <label class="field"><span>ひとこと</span><textarea id="fvComment" placeholder="どうだった？"></textarea></label>
        <div class="field"><span>どうだった？</span>
          <div class="bucket" id="fvBucket">${Object.entries(BUCKETS).map(([k, b]) => `
            <button type="button" data-b="${k}"><i class="ti ${b.icon}" style="color:${b.color}"></i><span><b>${b.label}</b><span class="small muted">${b.min}〜${b.max}点のあたり</span></span></button>`).join('')}</div>
          <span class="hint">選んで保存すると ほかのお店とくらべて点数を決めます</span></div>
      </div>
      <p class="err" id="fErr" hidden></p>
      <button class="btn primary block" id="fSave"><i class="ti ti-check"></i>${editing ? '保存する' : '追加する'}</button>
    </div>`, { type: 'form' });

  // 選択肢
  $$('[data-choice]', $('#sheetBody')).forEach((box) => {
    const key = box.dataset.choice;
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      let v = b.dataset.v; if (/^\d+$/.test(v)) v = Number(v);
      if (key === 'closed_days') {
        f.closed_days = f.closed_days.includes(v) ? f.closed_days.filter((x) => x !== v) : [...f.closed_days, v].sort();
        b.classList.toggle('on');
      } else {
        const off = f[key] === v && key !== 'status';
        f[key] = off ? null : v;
        $$('button', box).forEach((x) => x.classList.toggle('on', !off && x === b));
        if (key === 'status') { $('#fWantWrap').hidden = v !== 'want'; saveLabel(); }
      }
    });
  });
  // 「行った」で まだ点数がなければ 保存のあと そのまま点数へ
  const needScore = () => f.status === 'went' && (!editing || (place.score == null && !placeVisits(place.id).some((x) => x.score != null)));
  function saveLabel() {
    $('#fSave').innerHTML = needScore() ? '<i class="ti ti-arrow-right"></i>保存して点数をつける' : `<i class="ti ti-check"></i>${editing ? '保存する' : '追加する'}`;
    $('#fVisit').hidden = !needScore();
  }
  saveLabel();

  // 「行った」のときの記録（同じ画面で 写真・食べたもの・点数まで）
  const fv = { files: [], bucket: null, dateTouched: false };
  const drawPhotos = () => {
    $('#fvPhotos').innerHTML = fv.files.map((x, i) => `<div class="ph" style="background-image:url('${x.preview}')"><button type="button" data-rm="${i}" aria-label="写真を外す"><i class="ti ti-x"></i></button></div>`).join('')
      + '<label class="pick-add"><i class="ti ti-camera-plus"></i><input type="file" accept="image/*" multiple hidden id="fvFile"></label>';
    $$('#fvPhotos [data-rm]').forEach((b) => b.onclick = () => { fv.files.splice(Number(b.dataset.rm), 1); drawPhotos(); });
    $('#fvFile').onchange = (e) => { addVisitPhotos([...e.target.files]); };
  };
  // 写真を足す。日付を自分で変えていなければ 撮影日（いちばん古い）にする
  const addVisitPhotos = async (files, exifs = null) => {
    files.forEach((file) => fv.files.push({ file, preview: URL.createObjectURL(file) }));
    drawPhotos();
    if (fv.dateTouched) return;
    const ds = (exifs || await Promise.all(files.map(photoExif))).map((x) => x.date).filter((d) => d && d <= today());
    const cur = $('#fvDate').value;
    const best = [...ds, ...(cur !== today() ? [cur] : [])].sort()[0];
    if (best) { setDateMode('fvDate', false); $('#fvDate').value = best; }
  };
  drawPhotos();
  $('#fvDate').onchange = () => { fv.dateTouched = true; };
  bindDateField('fvDate', () => { fv.dateTouched = true; });
  $('#fvBucket').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    fv.bucket = fv.bucket === b.dataset.b ? null : b.dataset.b;
    $$('#fvBucket button').forEach((x) => x.classList.toggle('on', x.dataset.b === fv.bucket));
  });
  $('#fGenreChips').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    $('#fGenre').value = $('#fGenre').value === b.dataset.g ? '' : b.dataset.g;
    $$('#fGenreChips button').forEach((x) => x.classList.toggle('on', x.dataset.g === $('#fGenre').value));
  });

  // ミニ地図
  const center = f.lat != null ? [f.lat, f.lng] : S.me ? [S.me.lat, S.me.lng] : S.map.getCenter();
  S.miniMap = MapKit.create($('#fMap'), { center, zoom: f.lat != null ? 16 : 14 });
  let mk = null;
  const setLoc = async (lat, lng, addr, zoom) => {
    f.lat = lat; f.lng = lng;
    if (mk) mk.move([lat, lng]); else mk = S.miniMap.pin([lat, lng], pinHtml({ status: f.status, score: null }));
    S.miniMap.setView([lat, lng], zoom || Math.max(S.miniMap.getZoom(), 16));
    if (addr) { f.address = addr; autoAddr = true; $('#fAddr').textContent = addr; }
    else if (autoAddr) {
      $('#fAddr').textContent = '住所を調べています…';
      const r = await reverseGeocode(lat, lng);
      if (r && f.lat === lat) { f.address = cleanAddr({ display_name: r.display_name }); $('#fAddr').textContent = f.address; }
    }
  };
  if (f.lat != null) mk = S.miniMap.pin([f.lat, f.lng], pinHtml({ status: f.status, score: null }));
  S.miniMap.onClick((lat, lng) => setLoc(lat, lng));

  // 定休日と営業時間を入れる（自分で選んだあとは上書きしない）
  let daysTouched = f.closed_days.length > 0, autoHours = '', hoursFrom = '';
  let resTouched = f.reservation != null, pickNo = 0;
  $('[data-choice="closed_days"]', $('#sheetBody'))?.addEventListener('click', () => { daysTouched = true; });
  $('[data-choice="reservation"]', $('#sheetBody'))?.addEventListener('click', () => { resTouched = true; });
  // Google の営業時間を優先。食べログは Google に無いときだけ使う
  const setHours = (h, from = 'google') => {
    if (!h) return;
    if (from === 'tabelog' && hoursFrom === 'google') return;
    if (h.hours || h.closed_days?.length) hoursFrom = from;
    if (Array.isArray(h.closed_days) && !daysTouched) {
      f.closed_days = h.closed_days.map(Number).sort();
      $$('[data-choice="closed_days"] button', $('#sheetBody')).forEach((b) => b.classList.toggle('on', f.closed_days.includes(Number(b.dataset.v))));
    }
    const cur = $('#fHours').value.trim();
    if (h.hours && (!cur || cur === autoHours)) { $('#fHours').value = h.hours; autoHours = h.hours; }
  };
  // 食べログのスコア・予約可否（時間がかかるので あとから入れる）
  const tbPreset = (r) => {
    const no = ++pickNo;
    const fu = $('#fUrl').value.trim();
    tbGet({ name: r.name, lat: r.lat, lng: r.lng, url: isTb(r.url) ? r.url : isTb(fu) ? fu : '' }).then((d) => {
      if (no !== pickNo || !d || !$('#fName')) return;
      f.tabelog_url = d.url || ''; f.tabelog_score = d.score ?? null;
      if (d.reservation && !resTouched) {
        f.reservation = d.reservation;
        $$('[data-choice="reservation"] button', $('#sheetBody')).forEach((b) => b.classList.toggle('on', b.dataset.v === d.reservation));
      }
      setHours(d, 'tabelog');
      if (d.url) {
        const tip = [tbScore(f) && `食べログ ${tbScore(f)}`, d.reserve].filter(Boolean).join(' · ');
        if (tip) $('#fResults').insertAdjacentHTML('beforeend', ` <span class="hint ok nw"><i class="ti ti-check"></i>${esc(tip)}</span>`);
        if (!$('#fUrl').value.trim()) $('#fUrl').value = d.url;
      }
    }).catch(() => {});
  };
  const pick = (r) => {
    setHours(r.closed_days ? r : null, r.from === 'tabelog' ? 'tabelog' : 'google');
    if (!r.closed_days && r.id) findPlace({ action: 'hours', id: r.id }).then((h) => setHours(h)).catch(() => {});
    tbPreset(r);
    $('#fName').value = r.name;
    if (r.gmaps_url) { $('#fGm').value = r.gmaps_url; f.gmaps_url = r.gmaps_url; }
    const g = guessGenre(r.type);
    if (g && !$('#fGenre').value.trim()) {
      $('#fGenre').value = g;
      $$('#fGenreChips button').forEach((x) => x.classList.toggle('on', x.dataset.g === g));
    }
    setLoc(r.lat, r.lng, r.address, 17);
    $('#fResults').innerHTML = `<span class="hint ok"><i class="ti ti-check"></i>「${esc(r.name)}」を入れました</span>`;
  };
  const showHits = (rs, lead = '') => {
    if (!rs.length) { $('#fResults').innerHTML = lead + '<span class="hint">見つかりませんでした。別の言葉で探すか地図をタップしてください</span>'; return; }
    $('#fResults').innerHTML = lead + rs.map((r, i) =>
      `<button type="button" data-i="${i}">${esc(r.name)}${r.type ? `<em>${esc(r.type)}</em>` : ''}<small>${esc(r.address)}</small></button>`).join('');
    $$('#fResults button').forEach((b) => b.onclick = () => pick(rs[b.dataset.i]));
  };
  const near = () => (S.me ? { lat: S.me.lat, lng: S.me.lng } : (() => { const c = S.map.getCenter(); return { lat: c.lat, lng: c.lng }; })());

  // auto：共有から来たときは いちばん合う候補をそのまま入れる
  const sameName = (a, b) => { const n = (s) => String(s).toLowerCase().replace(/[\s　・\-()（）]/g, ''); const x = n(a), y = n(b); return !!x && !!y && (x.includes(y) || y.includes(x)); };
  const isShopLink = (s) => /^https:\/\/[^\s]*(tabelog\.com|hotpepper\.jp|retty\.me|ikyu\.com|hitosara\.com|gnavi\.co\.jp)\/\S*$/.test(s);
  // 食べログなどのリンク：ページのお店データを読んでから Google で探す。Google に無い新しい店は 食べログの場所で入れる
  const fromShopLink = async (url, nameHint = '') => {
    $('#fResults').innerHTML = '<span class="hint"><i class="ti ti-loader-2 spin"></i>リンクを読んでいます…</span>';
    if (!$('#fUrl').value.trim()) $('#fUrl').value = url;
    let d = {};
    try { d = await findPlace({ action: 'peek', url }); } catch (_) { d = {}; }
    const name = d.place?.name || nameHint || (d.title || '').split(/\s*[（(]|\s+[-–|｜]\s+/)[0];
    if (!name) { $('#fResults').innerHTML = '<span class="hint">リンクから店名を読めませんでした。店名を入れて探してください</span>'; return; }
    $('#fSearch').value = name.slice(0, 60); $('#fName').value = name.slice(0, 60);
    doSearch(true, d.place && d.place.lat != null ? d.place : null);
  };
  const doSearch = async (auto, alt = null) => {
    const q = $('#fSearch').value.trim() || $('#fName').value.trim(); if (!q) return;
    if (auto !== true && isShopLink(q)) { $('#fSearch').value = ''; return fromShopLink(q); }
    $('#fSearch').blur();
    $('#fResults').innerHTML = '<span class="hint">探しています…</span>';
    try {
      let rs = [];
      try {
        const d = await findPlace({ action: 'search', q, deep: !alt, ...near() });
        rs = d.places || [];
        if (!alt && d.alt && d.alt.lat != null) alt = d.alt;   // サーバーが食べログで見つけたお店
      } catch (e) { if (!alt) throw e; }
      const hit = rs.length && (rs.length === 1 || sameName(rs[0].name, q));
      if (alt && !(hit && sameName(rs[0].name, alt.name))) {
        // Google にまだ無いお店（オープンしたばかり など）は 食べログのデータで入れる
        pick(alt);
        if (alt.url && !$('#fUrl').value.trim()) $('#fUrl').value = alt.url;
        $('#fResults').insertAdjacentHTML('beforeend', ' <span class="hint">（Googleにまだ無いので 食べログの場所で入れました）</span>');
        if (rs.length) {
          $('#fResults').insertAdjacentHTML('beforeend', ' <button type="button" class="chip-like" id="fOther">Googleの候補を見る</button>');
          $('#fOther').onclick = () => showHits(rs);
        }
        return;
      }
      if (!rs.length && auto !== true) {
        $('#fResults').innerHTML = '<span class="hint">見つかりませんでした。新しいお店なら 食べログのページのリンクを ここに貼って探すと見つかります</span>';
        return;
      }
      if (auto === true && hit) {
        pick(rs[0]);
        if (rs.length > 1) {
          $('#fResults').insertAdjacentHTML('beforeend', ' <button type="button" class="chip-like" id="fOther">ちがうお店</button>');
          $('#fOther').onclick = () => showHits(rs);
        }
        return;
      }
      showHits(rs);
    } catch (e) {
      console.warn('find-place', e);
      // 予備：地図データ（OSM）で探す
      try {
        const rs = await geocode(q);
        showHits(rs.map((r) => ({ name: r.name || r.display_name.split(',')[0], address: cleanAddr(r), lat: parseFloat(r.lat), lng: parseFloat(r.lon), gmaps_url: '', type: '' })));
      } catch (_) { $('#fResults').innerHTML = '<span class="hint">検索できませんでした。少し待ってもう一度どうぞ。</span>'; }
    }
  };
  $('#fShot').onchange = async (e) => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    $('#fResults').innerHTML = '<span class="hint"><i class="ti ti-loader-2 spin"></i>スクショを読んでいます…（10秒ほど）</span>';
    try {
      const { blob } = await compress(file, 1280, 0.8);
      const image = await blobToBase64(blob);
      const d = await findPlace({ action: 'screenshot', image, mime: 'image/jpeg', ...near() });
      showFound(d, 'お店が見つかりませんでした。店名がはっきり写ったスクショでどうぞ。');
    } catch (err) {
      console.warn('screenshot', err);
      $('#fResults').innerHTML = '<span class="hint">読み取れませんでした。店名で探してみてください</span>';
    }
  };
  // 料理の写真の撮影場所 → まわりのお店を近い順に候補として出す
  $('#fGeo').onchange = async (e) => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    const x = await photoExif(file);
    if (x.lat == null) {
      $('#fResults').innerHTML = '<span class="hint">この写真には撮影場所が入っていませんでした。iPhoneのカメラで撮った写真でどうぞ（送られてきた写真やスクショには入っていないことが多いです）</span>';
      return;
    }
    $('#fResults').innerHTML = '<span class="hint"><i class="ti ti-loader-2 spin"></i>撮影場所のまわりのお店を探しています…</span>';
    try {
      const d = await findPlace({ action: 'nearby', lat: x.lat, lng: x.lng });
      // この写真は「行った」の記録にも使う
      if (!fv.files.some((y) => y.file === file)) addVisitPhotos([file], [x]);
      const when = x.date ? `${fmtDate(x.date)}に` : '';
      if (!d.places?.length) { $('#fResults').innerHTML = `<span class="hint">撮影場所（${when}撮影）の近くにお店が見つかりませんでした。地図をタップするか店名で探してください</span>`; setLoc(x.lat, x.lng, null, 18); return; }
      showHits(d.places, `<span class="hint ok"><i class="ti ti-map-pin"></i>${when}撮った場所に近い順です</span>`);
    } catch (err) {
      console.warn('nearby', err);
      $('#fResults').innerHTML = '<span class="hint">探せませんでした。少し待ってもう一度どうぞ</span>';
    }
  };
  // AI が読み取ったお店を出す（スクショ・SNS の投稿リンク 共通）
  function showFound(d, emptyMsg) {
    const found = d.found || [];
    const by = found.map((x) => x.by).find(Boolean) || d.by;
    if (by && !$('#fVia').value.trim()) $('#fVia').value = by;
    if (!found.length) { $('#fResults').innerHTML = `<span class="hint">${emptyMsg}</span>`; return; }
    const top = found[0];
    $('#fSearch').value = top.query || top.name;
    const rs = d.places || [];
    const others = found.slice(1).map((x) => `<button type="button" class="chip-like" data-q="${esc(x.query || x.name)}">${esc(x.name || x.query)}</button>`).join('');
    const lead = `<span class="hint">読み取り：<b>${esc(top.name || top.query)}</b>${top.area ? `（${esc(top.area)}）` : ''}</span>`
      + (others ? `<div class="alt-found"><span class="hint">ほかに出てきたお店：</span>${others}</div>` : '');
    // Google にまだ無いお店：読み取った住所の場所で入れる
    if (d.alt && d.alt.lat != null) {
      pick(d.alt);
      if (d.alt.url && !$('#fUrl').value.trim()) $('#fUrl').value = d.alt.url;
      $('#fResults').insertAdjacentHTML('afterbegin', lead);
      $('#fResults').insertAdjacentHTML('beforeend', d.alt.from === 'tabelog'
        ? ' <span class="hint">（Googleにまだ無いので 食べログで見つけた場所で入れました）</span>'
        : ' <span class="hint">（Googleにまだ無いので 書かれていた住所の場所で入れました）</span>');
      if (rs.length) {
        $('#fResults').insertAdjacentHTML('beforeend', ' <button type="button" class="chip-like" id="fOther">Googleの候補を見る</button>');
        $('#fOther').onclick = () => { showHits(rs, lead); bindAlt(); };
      }
    } else
    // 1件だけか 名前がそのまま一致したら そのお店に決める
    if (rs.length && top.name && (rs.length === 1 || sameName(rs[0].name, top.name))) {
      pick(rs[0]);
      $('#fResults').insertAdjacentHTML('afterbegin', lead);
      if (rs.length > 1) {
        $('#fResults').insertAdjacentHTML('beforeend', ' <button type="button" class="chip-like" id="fOther">ちがうお店</button>');
        $('#fOther').onclick = () => { showHits(rs, lead); bindAlt(); };
      }
    } else showHits(rs, lead);
    bindAlt();
  }
  function bindAlt() { $$('#fResults .chip-like[data-q]').forEach((b) => b.onclick = () => { $('#fSearch').value = b.dataset.q; doSearch(); }); }

  $('#fSearchBtn').onclick = doSearch;
  $('#fSearch').addEventListener('keydown', (e) => { if (isEnter(e)) { e.preventDefault(); doSearch(); } });
  $('#fHere').onclick = async () => { const me = await locate(); if (me) setLoc(me.lat, me.lng, null, 17); };

  const onGm = () => {
    const url = $('#fGm').value.trim(); f.gmaps_url = url;
    if (!url) return;
    const g = parseGmaps(url);
    if (g.name && !$('#fName').value.trim()) $('#fName').value = g.name;
    if (g.lat != null) { setLoc(g.lat, g.lng, null, 17); $('#fGmHint').textContent = 'リンクから場所を読み取りました'; }
    else $('#fGmHint').textContent = 'リンクを保存しました。場所は上で探すか地図をタップしてください';
  };
  $('#fGm').addEventListener('change', onGm);
  $('#fGm').addEventListener('paste', () => setTimeout(onGm, 0));

  // スクショの文字（iPhone が画像から読み取ったもの）が届いたら AI に店を探してもらう
  if (opts.shot) {
    $('#fResults').innerHTML = '<span class="hint"><i class="ti ti-loader-2 spin"></i>スクショの文字を読んでいます…（10秒ほど）</span>';
    findPlace({ action: 'post', url: '', text: opts.shot, ...near() })
      .then((d) => {
        showFound(d, 'お店が見つかりませんでした。店名で探すか「スクショから探す」で画像のまま読んでみてください');
        if (!$('#fName').value.trim() && d.found?.[0]?.name) $('#fName').value = d.found[0].name;
      })
      .catch(() => { $('#fResults').innerHTML = '<span class="hint">読み取れませんでした。店名で探すか「スクショから探す」を使ってください</span>'; });
  }

  // 共有ボタン（iPhoneのショートカット）から届いた文字やリンク
  if (opts.share) {
    const sh = parseShare(opts.share);
    if (sh.gmaps) { $('#fGm').value = sh.gmaps; onGm(); }
    if (sh.link) $('#fUrl').value = sh.link;
    if (sh.via) $('#fVia').value = sh.via;
    const noName = () => { $('#fResults').innerHTML = '<span class="hint">リンクを受け取りました。店名を入れて探すか「スクショから探す」を使ってください</span>'; };
    let host = ''; try { host = sh.link ? new URL(sh.link).hostname : ''; } catch (_) { host = ''; }
    const sns = /(^|\.)(x|twitter|tiktok|instagram|threads)\.(com|net)$/.test(host);
    const isIg = /(^|\.)(instagram|threads)\.(com|net)$/.test(host);
    const extra = opts.share.replace(/https?:\/\/[^\s]+/g, ' ').trim();
    if (sns && isIg && !extra) {
      // インスタは投稿の中身をサーバーから読めない
      $('#fResults').innerHTML = '<span class="hint">インスタの投稿は中身を読めませんでした。投稿のスクショを撮って 共有から「おみせ帖（スクショ）」を選ぶか「スクショから探す」を押してください</span>';
    } else if (sns) {
      // X・TikTok の投稿：本文と写真を AI が読んで お店を探す（お店の公式でない投稿でも）
      $('#fResults').innerHTML = '<span class="hint"><i class="ti ti-loader-2 spin"></i>投稿を読んでいます…（10秒ほど）</span>';
      findPlace({ action: 'post', url: isIg ? '' : sh.link, text: extra, ...near() })
        .then((d) => {
          if (d.unreadable) { $('#fResults').innerHTML = '<span class="hint">投稿を読めませんでした。スクショを撮って「スクショから探す」を押してください</span>'; return; }
          showFound(d, 'お店が見つかりませんでした。店名で探すか 写真のスクショで「スクショから探す」を使ってください');
          if (!$('#fName').value.trim() && d.found?.[0]?.name) $('#fName').value = d.found[0].name;
        })
        .catch(() => { $('#fResults').innerHTML = '<span class="hint">投稿を読めませんでした。スクショを撮って「スクショから探す」を押してください</span>'; });
    } else if (!sh.gmaps && sh.link && isShopLink(sh.link)) fromShopLink(sh.link, sh.query || '');
    else if (sh.query) { $('#fSearch').value = sh.query; $('#fName').value = sh.query; doSearch(true); }
    else if (sh.gmaps) {
      // 店名のないリンクだけ届いたときは リンク先の題名から店名を読む
      $('#fResults').innerHTML = '<span class="hint"><i class="ti ti-loader-2 spin"></i>リンクを読んでいます…</span>';
      findPlace({ action: 'peek', url: sh.gmaps || sh.link }).then((d) => {
        let name = '';
        if (sh.gmaps) {
          const g = parseGmaps(d.final || '');
          if (d.final) { $('#fGm').value = d.final; onGm(); }
          name = g.name || (d.title || '').replace(/\s*[-–]\s*Google\s*マップ.*$/i, '').replace(/^Google\s*マップ$/i, '');
        } else {
          name = (d.title || '').split(/\s*[（(]|\s+[-–|｜]\s+/)[0];
        }
        if (name) { $('#fSearch').value = name.slice(0, 60); $('#fName').value = name.slice(0, 60); doSearch(true); } else noName();
      }).catch(noName);
    } else noName();
  }

  $('#fSave').onclick = async () => {
    const name = $('#fName').value.trim();
    if (!name) { $('#fErr').textContent = '店名を入れてください'; $('#fErr').hidden = false; $('#fName').focus(); return; }
    const row = {
      name, status: f.status, want_level: f.status === 'want' ? f.want_level : place?.want_level ?? null,
      budget: f.budget, genre: $('#fGenre').value.trim() || null, closed_days: f.closed_days, reservation: f.reservation,
      hours: $('#fHours').value.trim() || null,
      tags: $('#fTags').value.split(/[、,，\s]+/).map((s) => s.trim()).filter(Boolean),
      url: $('#fUrl').value.trim() || null, gmaps_url: $('#fGm').value.trim() || null,
      memo: $('#fMemo').value.trim() || null, address: f.address || null, lat: f.lat, lng: f.lng,
      via: $('#fVia').value.trim().replace(/さん$/, '') || null,
      ...(f.tabelog_url != null && f.tabelog_url !== place?.tabelog_url ? { tabelog_url: f.tabelog_url, tabelog_score: f.tabelog_score ?? null } : {}),
    };
    $('#fSave').disabled = true;
    let res;
    if (editing) res = await sb.from('places').update(row).eq('id', place.id).select().single();
    else res = await sb.from('places').insert({ ...row, found_by: S.user.id }).select().single();
    $('#fSave').disabled = false;
    if (res.error) { console.error(res.error); $('#fErr').textContent = errText(res.error); $('#fErr').hidden = false; return; }
    if (!editing) photoNow(res.data);
    await loadAll();
    if (needScore()) {
      const p2 = placeById(res.data.id) || res.data;
      if (editing && placeVisits(p2.id).some((x) => x.score == null) && !fv.files.length) scoreNow(p2.id);
      else openCompare(p2, { visited_on: dateValue('fvDate'), dishes: $('#fvDishes').value, comment: $('#fvComment').value, files: fv.files }, fv.bucket);
      toast(editing ? '保存しました。点数をつけましょう' : '追加しました。点数をつけましょう');
    }
    else { openPlace(res.data.id); toast(editing ? '保存しました' : '追加しました'); }
    if (res.data.lat != null && !editing) S.map.setView([res.data.lat, res.data.lng], Math.max(S.map.getZoom(), 15));
  };
}

/* ---------- 記録をつける ---------- */
// 写真の撮影日（JPEG の Exif）を 'YYYY-MM-DD' で返す。読めなければ null
async function photoDate(file) { return (await photoExif(file)).date; }
// 写真の撮影日と撮影場所 { date, lat, lng }（無いものは null）
async function photoExif(file) {
  const out = { date: null, lat: null, lng: null };
  try {
    const b = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
    if (b.getUint16(0) !== 0xFFD8) return out;
    let o = 2;
    while (o + 4 < b.byteLength) {
      const mk = b.getUint16(o), len = b.getUint16(o + 2);
      if (mk === 0xFFE1 && b.getUint32(o + 4) === 0x45786966) {   // "Exif"
        const t = o + 10, le = b.getUint16(t) === 0x4949;
        const u16 = (x) => b.getUint16(t + x, le), u32 = (x) => b.getUint32(t + x, le);
        const tags = (ifd) => { const n = u16(ifd), m = {}; for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; m[u16(e)] = e; } return m; };
        const str = (e) => { const off = u32(e + 8); let s = ''; for (let i = 0; i < 19; i++) s += String.fromCharCode(b.getUint8(t + off + i)); return s; };
        const ifd0 = tags(u32(4));
        let s = '';
        if (ifd0[0x8769]) { const ex = tags(u32(ifd0[0x8769] + 8)); if (ex[0x9003]) s = str(ex[0x9003]); }
        if (!s && ifd0[0x0132]) s = str(ifd0[0x0132]);
        const m = s.match(/^(\d{4}):(\d{2}):(\d{2})/);
        if (m && m[1] !== '0000') out.date = `${m[1]}-${m[2]}-${m[3]}`;
        // 撮影場所（GPS）：度・分・秒の分数3つ
        if (ifd0[0x8825]) {
          const g = tags(u32(ifd0[0x8825] + 8));
          const dms = (e) => { const off = u32(e + 8); let v = 0; for (let i = 0; i < 3; i++) { const n = u32(off + i * 8), dd = u32(off + i * 8 + 4); v += (dd ? n / dd : 0) / [1, 60, 3600][i]; } return v; };
          const ref = (e) => String.fromCharCode(b.getUint8(t + e + 8));
          if (g[2] && g[4]) {
            const lat = dms(g[2]) * (g[1] && ref(g[1]) === 'S' ? -1 : 1), lng = dms(g[4]) * (g[3] && ref(g[3]) === 'W' ? -1 : 1);
            if (lat || lng) { out.lat = lat; out.lng = lng; }
          }
        }
        return out;
      }
      if ((mk & 0xFF00) !== 0xFF00) return out;
      o += 2 + len;
    }
  } catch { /* 読めない写真 */ }
  return out;
}

// すぐ点数をつける（記録の画面を飛ばして くらべる画面へ。写真やひとことは あとから「なおす」で足せる）
// 点数のない記録があれば それに点数をつける
function scoreNow(pid) {
  const p = placeById(pid); if (!p) return;
  const open = placeVisits(pid).find((x) => x.score == null);
  const v = open
    ? { id: open.id, visited_on: open.visited_on, dishes: (open.dishes || []).join(' '), comment: open.comment || '', files: [], score: null }
    : { visited_on: today(), dishes: '', comment: '', files: [] };
  openCompare(p, v);
}

// 前の記録をなおす（点数・日付・食べたもの・ひとこと・写真の追加）
function editVisit(rec) {
  if (!rec) return;
  openVisitForm(rec.place_id, { id: rec.id, visited_on: rec.visited_on, dishes: (rec.dishes || []).join(' '), comment: rec.comment || '', files: [], score: rec.score });
}

function openVisitForm(pid, existing = null) {
  const p = placeById(pid); if (!p) return;
  const v = existing || { visited_on: today(), dishes: '', comment: '', files: [] };

  const render = () => {
    openSheet(`
      <div class="sheet-title"><h2>${v.id ? '記録をなおす' : '記録をつける'}</h2>${closeBtn}</div>
      <p class="muted" style="margin-top:-6px">${esc(p.name)}</p>
      <div class="form">
        ${dateField('vDate', v.visited_on)}
        <div class="field"><span>写真</span>
          <div class="pick-grid" id="vPhotos">
            ${v.files.map((x, i) => `<div class="ph" style="background-image:url('${x.preview}')"><button type="button" data-rm="${i}" aria-label="写真を外す"><i class="ti ti-x"></i></button></div>`).join('')}
            <label class="pick-add"><i class="ti ti-camera-plus"></i><input type="file" accept="image/*" multiple hidden id="vFile"></label>
          </div></div>
        <label class="field"><span>食べたもの</span><input id="vDishes" value="${esc(v.dishes)}" placeholder="例：つくね 親子丼"></label>
        <label class="field"><span>ひとこと</span><textarea id="vComment" placeholder="どうだった？">${esc(v.comment)}</textarea></label>
        ${v.id && v.score != null ? `<div class="field"><span>点数</span>
          <div class="row gap8"><input type="range" min="0" max="100" value="${v.score}" id="vScore" class="grow" aria-label="点数"><b class="score" style="font-size:26px;min-width:64px;text-align:right"><span id="vScoreVal">${v.score}</span><small>点</small></b></div></div>` : ''}
        ${v.id ? `<button class="btn primary block" id="vKeep"><i class="ti ti-check"></i>${v.score != null ? 'この点数で保存' : '点数なしのまま保存'}</button>
        <button class="btn line block" id="vNext"><i class="ti ti-arrows-left-right"></i>くらべて点数をつけ直す</button>`
        : `<button class="btn primary block" id="vNext"><i class="ti ti-arrows-left-right"></i>くらべて点数をつける</button>
        <button class="btn ghost block" id="vNoScore">点数なしで保存</button>`}
      </div>`, { type: 'visit', id: pid });
    if ($('#vScore')) $('#vScore').oninput = (e) => { v.score = Number(e.target.value); $('#vScoreVal').textContent = v.score; };
    if ($('#vKeep')) $('#vKeep').onclick = () => { keep(); saveVisit(p, v, v.score ?? null, $('#vKeep')); };
    const keep = () => { v.visited_on = dateValue('vDate'); v.dishes = $('#vDishes').value; v.comment = $('#vComment').value; };
    $('#vDate').onchange = () => { v.dateTouched = true; };
    bindDateField('vDate', () => { v.dateTouched = true; });
    $('#vFile').onchange = async (e) => {
      keep();
      const files = [...e.target.files];
      files.forEach((file) => v.files.push({ file, preview: URL.createObjectURL(file) }));
      // 新しい記録で 日付を自分で変えていなければ 写真の撮影日（いちばん古いもの）にする
      let note = '';
      if (!v.id && !v.dateTouched) {
        const ds = (await Promise.all(files.map(photoDate))).filter((d) => d && d <= today()).sort();
        if (ds[0] && ds[0] !== v.visited_on) { v.visited_on = ds[0]; note = `写真の撮影日（${fmtDate(ds[0])}）にしました`; }
      }
      render();
      if (note) $('#vDate').closest('.field').insertAdjacentHTML('beforeend', `<span class="hint ok"><i class="ti ti-camera"></i>${esc(note)}</span>`);
    };
    $$('[data-rm]', $('#sheetBody')).forEach((b) => b.onclick = () => { keep(); v.files.splice(Number(b.dataset.rm), 1); render(); });
    $('#vNext').onclick = () => { keep(); openCompare(p, v); };
    if ($('#vNoScore')) $('#vNoScore').onclick = () => { keep(); saveVisit(p, v, null, $('#vNoScore')); };
  };
  render();
}

/* ---------- くらべて点数 ---------- */
function openCompare(p, v, startBucket = null) {
  const C = { bucket: null, list: [], lo: 0, hi: 0, steps: 0, total: 0, score: null, tie: null };
  const useBucket = (k) => {
    C.bucket = BUCKETS[k];
    C.list = visiblePlaces().filter((x) => x.id !== p.id && x.score != null && x.score >= C.bucket.min && x.score <= C.bucket.max)
      .sort((a, c) => c.score - a.score);
    C.lo = 0; C.hi = C.list.length; C.steps = 0;
    C.total = Math.max(1, Math.ceil(Math.log2(C.list.length + 1)));
    next();
  };

  const stepBucket = () => {
    openSheet(`
      <div class="sheet-title"><button class="icon-btn" id="cBack" aria-label="戻る"><i class="ti ti-chevron-left"></i></button><h2 class="grow">点数をつける</h2>${closeBtn}</div>
      <p class="cmp-q">${esc(p.name)}はどうだった？</p>
      <div class="bucket">${Object.entries(BUCKETS).map(([k, b]) => `
        <button data-b="${k}"><i class="ti ${b.icon}" style="color:${b.color}"></i><span><b>${b.label}</b><span class="small muted">${b.min}〜${b.max}点のあたり</span></span></button>`).join('')}
      </div>`, { type: 'compare' });
    $('#cBack').onclick = () => openVisitForm(p.id, v);
    $$('[data-b]', $('#sheetBody')).forEach((b) => b.onclick = () => useBucket(b.dataset.b));
  };

  const next = () => {
    if (C.tie == null && C.lo < C.hi) return stepVs();
    finish();
  };

  const stepVs = () => {
    const mid = (C.lo + C.hi) >> 1; const o = C.list[mid];
    const newThumb = v.files[0]
      ? `<div class="thumb" style="background-image:url('${v.files[0].preview}')"></div>` : thumb({ ...p, status: 'went' });
    openSheet(`
      <div class="sheet-title"><button class="icon-btn" id="cBack" aria-label="戻る"><i class="ti ti-chevron-left"></i></button><h2 class="grow">どっちが良かった？</h2>${closeBtn}</div>
      <div class="progress"><div style="width:${Math.min(100, (C.steps / C.total) * 100)}%"></div></div>
      <div class="vs">
        <button class="vs-card new" id="cNew">${newThumb}<b>${esc(p.name)}</b><span class="badge went">今回</span></button>
        <span class="vs-mid">VS</span>
        <button class="vs-card" id="cOld">${thumb(o)}<b>${esc(o.name)}</b><span class="small muted">${o.score}点</span></button>
      </div>
      <button class="btn ghost block" id="cTie" style="margin-top:12px">同じくらい</button>`, { type: 'compare' });
    $('#cBack').onclick = stepBucket;
    $('#cNew').onclick = () => { C.hi = mid; C.steps++; next(); };
    $('#cOld').onclick = () => { C.lo = mid + 1; C.steps++; next(); };
    $('#cTie').onclick = () => { C.tie = o.score; next(); };
  };

  const finish = () => {
    const b = C.bucket, n = C.list.length, pos = C.lo;
    let s;
    if (C.tie != null) s = C.tie;
    else {
      const upper = pos > 0 ? C.list[pos - 1].score : b.max;
      const lower = pos < n ? C.list[pos].score : b.min;
      s = Math.round((upper + lower) / 2);
    }
    C.score = Math.max(b.min, Math.min(b.max, s));
    const above = C.tie == null && pos > 0 ? C.list[pos - 1] : null;
    const below = C.tie == null && pos < n ? C.list[pos] : null;
    const nb = above && below ? `「${esc(above.name)}」（${above.score}）と「${esc(below.name)}」（${below.score}）のあいだ`
      : above ? `「${esc(above.name)}」（${above.score}）のすぐ下`
      : below ? `「${esc(below.name)}」（${below.score}）より上`
      : C.tie != null ? '同じくらいのお店と同じ点数' : 'くらべるお店がまだないので真ん中の点数';
    openSheet(`
      <div class="sheet-title"><button class="icon-btn" id="cBack" aria-label="やり直す"><i class="ti ti-chevron-left"></i></button><h2 class="grow">ふたりの点数</h2>${closeBtn}</div>
      <div class="big-score"><span id="cVal">${C.score}</span><small>点</small></div>
      <p class="neighbors">${nb}</p>
      <input type="range" min="0" max="100" value="${C.score}" id="cRange" aria-label="点数の微調整">
      <p class="hint" style="text-align:center">スライダーで微調整できます。ほかのお店の点数は変わりません。</p>
      <button class="btn primary block" id="cSave" style="margin-top:12px"><i class="ti ti-check"></i>この点数で保存</button>`, { type: 'compare' });
    $('#cRange').oninput = (e) => { C.score = Number(e.target.value); $('#cVal').textContent = C.score; };
    $('#cBack').onclick = () => { C.tie = null; stepBucket(); };
    $('#cSave').onclick = () => saveVisit(p, v, C.score, $('#cSave'));
  };

  if (startBucket && BUCKETS[startBucket]) useBucket(startBucket); else stepBucket();
}


async function compress(file, max = 1600, q = 0.82) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
    return { blob, w, h };
  } finally { URL.revokeObjectURL(url); }
}

async function saveVisit(p, v, score, btn) {
  btn.disabled = true; const label = btn.innerHTML;
  const set = (t) => { btn.innerHTML = `<i class="ti ti-loader-2"></i>${t}`; };
  set('保存中…');
  const dishes = v.dishes.split(/[、,，\s]+/).map((s) => s.trim()).filter(Boolean);
  const fields = { visited_on: v.visited_on, score, dishes, comment: v.comment.trim() || null };
  const { data: visit, error } = v.id
    ? await sb.from('visits').update(fields).eq('id', v.id).select().single()
    : await sb.from('visits').insert({ place_id: p.id, ...fields }).select().single();
  if (error) { console.error(error); btn.disabled = false; btn.innerHTML = label; toast(errText(error), null, null, 5000); return; }
  let failed = 0;
  for (let i = 0; i < v.files.length; i++) {
    set(`写真を保存中… ${i + 1}/${v.files.length}`);
    try {
      const { blob, w, h } = await compress(v.files[i].file);
      const path = `${p.id}/${visit.id}/${crypto.randomUUID()}.jpg`;
      const up = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
      if (up.error) throw up.error;
      const thumb = await uploadThumb(blob, path);
      const ins = await sb.from('photos').insert({ visit_id: visit.id, place_id: p.id, path, width: w, height: h, ...(thumb ? { thumb } : {}) });
      if (ins.error) throw ins.error;
    } catch (e) { console.error(e); failed++; }
  }
  // お店の点数＝点数のある いちばん新しい記録（なおしたときも ここで計算しなおす）
  const upd = { status: 'went' };
  const mine = [...S.visits.filter((x) => x.place_id === p.id && x.id !== visit.id), visit]
    .filter((x) => x.score != null && !S.hidden.has(x.id))
    .sort((a, b) => (b.visited_on || '').localeCompare(a.visited_on || '') || (b.created_at || '').localeCompare(a.created_at || ''));
  if (mine.length) upd.score = mine[0].score;
  else if (v.id) upd.score = null;
  await sb.from('places').update(upd).eq('id', p.id);
  await loadAll();
  openPlace(p.id);
  const done = v.id ? 'なおしました' : '記録しました';
  toast(failed ? `${done}（写真${failed}枚は保存できませんでした）` : score != null ? `${score}点で${done}` : done, null, null, 3500);
}

/* ---------- この辺で探す ---------- */
// エリアで探す：現在地から / いま見ている地図の範囲 / 駅名から。保存したお店を近い順に
const AREA = { src: 'me', radius: 3000, openToday: false, openNow: false, status: 'want', station: '' };
async function openNearby() {
  const N = AREA;
  // 地図の範囲は 開いた瞬間のものを使う（シートの下の地図）
  const view = S.map.getBounds?.() || null;
  let center = null, centerName = '', msg = '';
  const title = `<div class="sheet-title"><h2>エリアで探す</h2>${closeBtn}</div>`;
  const srcHtml = () => `<div class="seg area-src" id="nSrc">${[['me', 'ti-current-location', '現在地'], ['view', 'ti-map-2', '地図の範囲'], ['station', 'ti-train', '駅名']]
    .map(([k, i, l]) => `<button type="button" data-src="${k}" class="${N.src === k ? 'on' : ''}"><i class="ti ${i}"></i>${l}</button>`).join('')}</div>`;

  const locateCenter = async () => {
    center = null; centerName = ''; msg = '';
    if (N.src === 'me') {
      msg = '現在地を調べています…'; render();
      const me = await locate();
      if (S.sheetCtx?.type !== 'nearby' || N.src !== 'me') return;
      if (me) { center = me; centerName = '現在地'; msg = ''; }
      else msg = '現在地がわかりませんでした。iPhoneの「設定 → プライバシー → 位置情報サービス」で許可を確認するか 駅名で探してください';
    } else if (N.src === 'view') {
      if (view) { center = { lat: (view.n + view.s) / 2, lng: (view.e + view.w) / 2 }; centerName = '地図の真ん中'; }
      else msg = '地図の範囲がわかりませんでした。地図を少し動かしてからもう一度どうぞ';
    } else if (N.src === 'station') {
      const name = N.station.trim().replace(/駅$/, '');
      if (!name) { msg = ''; render(); setTimeout(() => $('#nStation')?.focus(), 50); return; }
      msg = `「${name}駅」を探しています…`; render();
      try {
        const c = S.me || S.map.getCenter();
        const d = await findPlace({ action: 'search', q: name + '駅', deep: false, lat: c.lat, lng: c.lng });
        if (N.src !== 'station') return;
        const st = (d.places || []).find((x) => /駅/.test(x.name) && x.lat != null) || (d.places || [])[0];
        if (st) { center = { lat: st.lat, lng: st.lng }; centerName = st.name; msg = ''; }
        else msg = `「${name}駅」が見つかりませんでした`;
      } catch { msg = '駅を探せませんでした。少し待ってもう一度どうぞ'; }
    }
    render();
  };

  const render = () => {
    if (S.sheetCtx?.type !== 'nearby') return;
    if (S.miniMap) { S.miniMap.remove(); S.miniMap = null; }
    const stationBox = N.src === 'station' ? `<div class="row gap8" style="margin-bottom:10px"><input id="nStation" class="grow" type="search" enterkeyhint="search" value="${esc(N.station)}" placeholder="駅名（例：神保町）" style="min-height:46px;border-radius:12px;border:1.5px solid var(--line);padding:10px 12px;background:#fff">
      <button type="button" class="btn line" id="nStationGo" aria-label="探す"><i class="ti ti-search"></i></button></div>` : '';
    const filters = `<div class="row gap8 wrap" style="margin-bottom:8px">
        ${choiceHtml('nstatus', [['want', '行きたい'], ['went', '行った'], ['all', 'すべて']], N.status)}
        <div class="choice honey"><button type="button" id="nNow" class="${N.openNow ? 'on' : ''}">いま開いてる</button><button type="button" id="nOpen" class="${N.openToday ? 'on' : ''}">今日やってる</button></div></div>
      ${N.src !== 'view' ? `<div class="row gap8 wrap" style="margin-bottom:12px">${choiceHtml('radius', [[500, '500m'], [1000, '1km'], [3000, '3km'], [10000, '10km']], N.radius)}</div>` : ''}`;
    if (!center) {
      $('#sheetBody').innerHTML = `${title}${srcHtml()}${stationBox}${msg ? `<p class="muted">${/…$/.test(msg) ? '<i class="ti ti-loader-2 spin"></i>' : ''}${esc(msg)}</p>` : ''}`;
      bind(); return;
    }
    const dow = new Date().getDay();
    const inView = (p) => !view || (p.lat <= view.n && p.lat >= view.s && p.lng <= view.e && p.lng >= view.w);
    let items = visiblePlaces().filter((p) => p.lat != null && (N.status === 'all' || p.status === N.status))
      .map((p) => ({ p, d: distM(center, p) }));
    if (N.openToday) items = items.filter(({ p }) => !(p.closed_days || []).includes(dow));
    items = items.filter((x) => (N.src === 'view' ? inView(x.p) : x.d <= N.radius));
    let unknown = 0;
    if (N.openNow) items = items.filter(({ p }) => { const o = openState(p); if (!o) unknown++; return o?.open; });
    items.sort((a, b) => a.d - b.d);
    const what = { want: '行きたいお店', went: '行ったお店', all: 'お店' }[N.status];
    const list = items.slice(0, 50).map(({ p, d }) => {
      const g = gmapsLinks(p);
      const route = d < 1500 ? g.walk : g.transit;
      const side = p.status === 'went' ? (p.score != null ? `<b class="score" style="font-size:16px">${p.score}<small>点</small></b>` : '') : hearts(p.want_level);
      return `<div class="near-item">
        <button class="info" data-pid="${p.id}"><div class="dist">${fmtDist(d)}</div><div style="font-weight:700">${esc(p.name)}</div><div class="small muted">${esc([p.genre, p.budget ? BUDGET[p.budget] : ''].filter(Boolean).join(' · '))} ${side} ${tbBadge(p)} ${openBadge(p)}</div></button>
        <a class="btn line" href="${esc(route)}" target="_blank" rel="noopener" aria-label="経路"><i class="ti ${d < 1500 ? 'ti-walk' : 'ti-train'}"></i>経路</a>
      </div>`;
    }).join('');
    $('#sheetBody').innerHTML = `${title}${srcHtml()}${stationBox}
      <div class="minimap near-map" id="nMini"></div>
      ${filters}
      <p class="small muted" style="margin:0 0 8px">${esc(centerName)}から近い順 · ${what} ${items.length}件${unknown ? `<br>営業時間がわからない${unknown}件は出していません` : ''}</p>
      ${list || `<div class="empty"><i class="ti ti-map-pin-off"></i>${N.src === 'view' ? `この地図の範囲には${what}がありません` : `この範囲には${what}がありません。範囲を広げてみてください`}</div>`}
      ${items.length ? '<button class="btn line block" id="nMap" style="margin-top:8px"><i class="ti ti-map-2"></i>大きい地図で見る</button>' : ''}`;
    bind();

    // 小さい地図：中心・範囲・お店のピン
    const mm = MapKit.create($('#nMini'), { center: [center.lat, center.lng], zoom: 15 });
    S.miniMap = mm;
    if (N.src !== 'view') mm.circle([center.lat, center.lng], N.radius);
    if (N.src === 'me') mm.me(center);
    else if (N.src === 'station') mm.pin([center.lat, center.lng], '<div class="st-pin"><i class="ti ti-train"></i></div>', { title: centerName, z: 900 });
    items.slice(0, 50).forEach(({ p }) => mm.pin([p.lat, p.lng], pinHtml(p), { onClick: () => openPlace(p.id), title: p.name }));
    const fit = () => {
      mm.resize();
      if (N.src === 'view') mm.fit([[view.n, view.e], [view.s, view.w]], { padding: 4 });
      else mm.fitCircle([center.lat, center.lng], N.radius);
    };
    fit(); setTimeout(fit, 300);
    $$('.near-item [data-pid]').forEach((b) => b.onclick = () => openPlace(b.dataset.pid));
    if ($('#nMap')) $('#nMap').onclick = () => {
      closeSheet();
      $$('.tab[data-view]')[0].click();
      const pts = [[center.lat, center.lng], ...items.slice(0, 50).map(({ p }) => [p.lat, p.lng])];
      setTimeout(() => S.map.fit(pts, { padding: 60, maxZoom: 16 }), 50);
    };
  };

  function bind() {
    $('#nSrc').onclick = (e) => { const b = e.target.closest('[data-src]'); if (!b || b.dataset.src === N.src) return; N.src = b.dataset.src; locateCenter(); };
    if ($('#nStation')) {
      const go = () => { N.station = $('#nStation').value; locateCenter(); };
      $('#nStationGo').onclick = go;
      $('#nStation').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#nStation').blur(); go(); } };
    }
    if ($('[data-choice="radius"]')) $('[data-choice="radius"]').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; N.radius = Number(b.dataset.v); render(); };
    if ($('[data-choice="nstatus"]')) $('[data-choice="nstatus"]').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; N.status = b.dataset.v; render(); };
    if ($('#nOpen')) $('#nOpen').onclick = () => { N.openToday = !N.openToday; if (N.openToday) N.openNow = false; render(); };
    if ($('#nNow')) $('#nNow').onclick = () => { N.openNow = !N.openNow; if (N.openNow) N.openToday = false; render(); };
  }

  openSheet(title, { type: 'nearby' });
  locateCenter();
}

/* ---------- おすすめ ---------- */
function renderRecs() {
  const rs = S.recs;
  $('#recsSub').innerHTML = rs.length ? `<span style="white-space:nowrap">毎朝7時ごろに届きます · ${rs.length}軒</span> <span style="white-space:nowrap">←見送る →行きたい</span>` : '毎朝7時ごろに届きます';
  $('#recsBody').innerHTML = rs.length ? rs.map((r) => `
    <div class="card rec" data-rid="${r.id}">
      <span class="swipe-tag yes"><i class="ti ti-bookmark-plus"></i>行きたい</span><span class="swipe-tag no">見送る</span>
      ${r.photo_url ? `<div class="rec-photo"><img loading="lazy" src="${esc(r.photo_url)}" alt="" onerror="this.parentNode.remove()">${r.photo_by ? `<small>写真：${esc(r.photo_by)}（Google）</small>` : ''}</div>` : ''}
      <div class="row gap8"><h3 class="grow" style="font-size:18px">${esc(r.name)}</h3>${r.via ? `<span class="badge hall"><i class="ti ti-heart"></i>${esc(r.via)}さん</span>` : r.source ? `<span class="badge want">${esc(r.source)}</span>` : ''}</div>
      <div class="small muted">${esc([r.area, r.genre, r.budget ? BUDGET[r.budget] : '', r.week_of ? r.week_of.slice(5).replace('-', '/').replace(/^0/, '').replace('/0', '/') + 'に届いた' : ''].filter(Boolean).join(' · '))}</div>
      ${tbScore(r) ? `<div class="row gap8" style="margin-top:6px">${tbBadge(r, true)}</div>` : ''}
      ${r.reason ? `<div class="reason"><i class="ti ti-sparkles want-c"></i> ${esc(r.reason)}</div>` : ''}
      <div class="row gap8 rec-links">
        ${r.url ? `<a class="small" href="${esc(r.url)}" target="_blank" rel="noopener"><i class="ti ti-map-pin"></i>Googleマップ</a>` : ''}
        ${r.ref_url ? `<a class="small" href="${esc(r.ref_url)}" target="_blank" rel="noopener"><i class="ti ti-brand-youtube"></i>動画を見る</a>` : ''}
      </div>
      <div class="row gap8" style="margin-top:10px">
        ${recButtons(r.id)}
      </div>
    </div>`).join('')
    : '<div class="empty"><i class="ti ti-sparkles"></i>いまはおすすめがありません<br>「もっと探す」を押すとその場で探します</div>';
}
$('#recsArea').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  $$('#recsArea button').forEach((x) => x.classList.toggle('on', x === b));
});
$('#recsMore').addEventListener('click', async () => {
  const btn = $('#recsMore'); if (btn.disabled) return;
  const area = $('#recsArea button.on')?.dataset.a || '';
  btn.disabled = true; btn.innerHTML = '<i class="ti ti-loader-2 spin"></i>探しています';
  try {
    const { data, error } = await sb.functions.invoke('recommend', { body: { action: 'more', area } });
    let msg = data?.error;
    if (error) { try { msg = (await error.context.json()).error; } catch { msg = null; } msg = msg || '探せませんでした。少しあとでもう一度どうぞ'; }
    if (msg) toast(msg);
    else { toast(data.made ? `${data.made}軒見つかりました` : '新しいお店が見つかりませんでした。場所を変えてみてください'); await loadAll(); }
  } finally {
    btn.disabled = false; btn.innerHTML = '<i class="ti ti-sparkles"></i>もっと探す';
  }
});
// おすすめのボタン（カードと詳細で共通）：行きたい / 行った / 見送る
function recButtons(id) {
  // スワイプと向きをそろえる：左＝見送る 右＝行きたい
  return `<button class="btn line" data-skip="${id}">見送る</button>
        <button class="btn line" data-went="${id}"><i class="ti ti-circle-check"></i>行った</button>
        <button class="btn honey grow" data-add="${id}"><i class="ti ti-bookmark-plus"></i>行きたい</button>`;
}
const recAbout = {};   // 詳細で取ってきた情報（営業時間など）を 追加のときにも使う
async function recAdd(r, status) {
  const ab = recAbout[r.id] || {}, tb = tbCache[r.id] || {};
  const hrs = ab.hours || ab.closed_days?.length ? ab : tb;
  const { data, error } = await sb.from('places').insert({
    name: r.name, address: r.address, lat: r.lat, lng: r.lng, genre: r.genre, budget: r.budget,
    ...(/google\.|goo\.gl/.test(r.url || '') ? { gmaps_url: r.url, url: r.ref_url || null } : { url: r.url }),
    via: r.via || null, ref_url: r.ref_url || null, photo_url: r.photo_url || null, photo_by: r.photo_by || null,
    closed_days: hrs.closed_days || [], hours: hrs.hours || null, reservation: tb.reservation || null,
    tabelog_url: r.tabelog_url ?? null, tabelog_score: r.tabelog_score ?? null,
    status, want_level: status === 'want' ? 2 : null, memo: r.reason ? `おすすめより：${r.reason}` : null, found_by: S.user.id,
  }).select().single();
  if (error) { toast('追加できませんでした'); renderRecs(); return; }
  photoNow(data);
  await sb.from('recommendations').update({ status: 'added', place_id: data.id }).eq('id', r.id);
  await loadAll();
  if (status === 'went') { scoreNow(data.id); toast('行ったに入れました。点数をつけましょう'); }
  else { closeSheet(); toast(`「${r.name}」を行きたいに追加しました`); }
}
function recSkip(r) {
  S.recs = S.recs.filter((x) => x.id !== r.id); renderRecs(); closeSheet();
  toast(`「${r.name}」を見送りました`, '元に戻す', () => { loadAll(); }, 5000, async () => {
    await sb.from('recommendations').update({ status: 'skipped' }).eq('id', r.id);
  });
}
async function recAction(e) {
  const b = e.target.closest('[data-add],[data-went],[data-skip]'); if (!b) return false;
  const id = b.dataset.add || b.dataset.went || b.dataset.skip;
  const r = S.recs.find((x) => x.id === id); if (!r) return true;
  if (b.dataset.skip) recSkip(r);
  else { b.disabled = true; await recAdd(r, b.dataset.went ? 'went' : 'want'); }
  return true;
}
let recDragged = 0;
$('#recsBody').addEventListener('click', async (e) => {
  if (await recAction(e)) return;
  if (e.target.closest('a') || Date.now() - recDragged < 400) return;
  const c = e.target.closest('.card.rec'); if (c) openRec(c.dataset.rid);
});
$('#sheetBody').addEventListener('click', (e) => { if (S.sheetCtx === 'rec') recAction(e); });

// おすすめのお店の詳細：Google の評価・営業時間・口コミ・写真
function openRec(id) {
  const r = S.recs.find((x) => x.id === id); if (!r) return;
  const g = gmapsLinks({ name: r.name, address: r.address, lat: r.lat, lng: r.lng, gmaps_url: /google\.|goo\.gl/.test(r.url || '') ? r.url : '' });
  const draw = (ab) => {
    const tb = tbCache[id] || {};
    const hrs = ab?.hours || ab?.closed_days?.length ? ab : tb;
    const photos = [...(r.photo_url ? [{ url: r.photo_url, by: r.photo_by }] : []), ...((ab?.photos) || [])].filter((p, i, a) => a.findIndex((x) => x.url === p.url) === i);
    const rows = [
      r.address && ['住所', esc(r.address)],
      hrs?.hours && ['営業時間', esc(hrs.hours)],
      hrs?.closed_days?.length ? ['定休日', hrs.closed_days.map((d) => DAYS[d]).join('・')] : null,
      tb.reserve && ['予約', esc(tb.reserve) + '（食べログ）'],
      r.via && ['紹介', `${esc(r.via)}さん${r.ref_url ? ` <a href="${esc(r.ref_url)}" target="_blank" rel="noopener">動画を見る</a>` : ''}`],
    ].filter(Boolean);
    openSheet(`
      <div class="sheet-title" style="margin-bottom:4px"><span></span>${closeBtn}</div>
      ${photos.length ? `<div class="rec-gallery">${photos.map((p) => `<div class="rec-photo"><img src="${esc(p.url)}" alt="" onerror="this.parentNode.remove()">${p.by ? `<small>写真：${esc(p.by)}（Google）</small>` : ''}</div>`).join('')}</div>` : ''}
      <h2 class="rec-name" style="margin:10px 0 6px">${esc(r.name)}</h2>
      <div class="d-meta">
        ${ab?.rating ? `<span class="badge want"><i class="ti ti-star-filled"></i>Google ${ab.rating.toFixed(1)}${ab.count ? `（${ab.count}件）` : ''}</span>` : r.source ? `<span class="badge want">${esc(r.source)}</span>` : ''}
        ${tbBadge(r, true)}
        ${r.genre ? `<span class="badge plain">${esc(r.genre)}</span>` : ''}
        ${r.budget ? `<span class="badge plain">${BUDGET[r.budget]}</span>` : ''}
        ${r.area ? `<span class="badge plain">${esc(r.area)}</span>` : ''}
      </div>
      ${r.reason ? `<div class="reason"><i class="ti ti-sparkles want-c"></i> ${esc(r.reason)}</div>` : ''}
      ${ab?.summary ? `<p style="margin:10px 0 0">${esc(ab.summary)}</p>` : ''}
      ${gmRow({ ...g, page: ab?.gmaps_url || g.page }, r.tabelog_url)}
      <div class="row gap8" style="margin-top:4px">${recButtons(r.id)}</div>
      ${rows.length ? `<dl class="kv" style="margin-top:14px">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` : ''}
      ${ab?.reviews?.length ? `<h3 style="margin:18px 0 8px">Googleの口コミ</h3>${ab.reviews.map((v) => `<div class="rec-review"><div class="small muted">${v.rating ? '★'.repeat(Math.round(v.rating)) : ''} ${esc(v.when || '')}</div><div>${esc(v.text)}${v.text.length >= 220 ? '…' : ''}</div></div>`).join('')}` : ''}
      ${ab === undefined ? '<p class="hint" style="margin-top:14px"><i class="ti ti-loader-2 spin"></i>Googleの情報を読んでいます…</p>' : ''}
    `, 'rec');
  };
  draw(recAbout[id]);
  const redraw = () => { if (S.sheetCtx === 'rec' && $('#sheetBody .rec-name')?.textContent === r.name) { const st = $('#sheetBody').scrollTop; draw(recAbout[id]); $('#sheetBody').scrollTop = st; } };
  // 食べログ：まだなら取る。保存済みでも予約可否は手元に無いので もう一度読む
  if (!tbCache[id]) {
    const job = r.tabelog_url == null ? tbOne('recommendations', r) : (r.tabelog_url ? tbGet(r).then((d) => { tbCache[id] = d || {}; }) : null);
    job?.then(() => { redraw(); renderRecs(); }).catch(() => {});
  }
  if (recAbout[id] === undefined) {
    findPlace({ action: 'about', name: r.name, lat: r.lat, lng: r.lng })
      .then((ab) => { recAbout[id] = ab || {}; })
      .catch(() => { recAbout[id] = {}; })
      .finally(() => {
        // まだ同じお店の詳細を開いていれば 書きなおす
        if (S.sheetCtx === 'rec' && $('#sheetBody .rec-name')?.textContent === r.name) { const st = $('#sheetBody').scrollTop; draw(recAbout[id]); $('#sheetBody').scrollTop = st; }
      });
  }
}

// おすすめのカードを左右にスワイプ：右＝行きたいに追加 左＝見送る
(() => {
  let card = null, x0 = 0, y0 = 0, dx = 0, mode = '';   // mode: '' まだ / 'x' 横 / 'y' 縦（スクロール）
  const body = $('#recsBody');
  const tags = (c, v) => { c.querySelector('.swipe-tag.yes').style.opacity = Math.max(0, Math.min(1, v / 90)); c.querySelector('.swipe-tag.no').style.opacity = Math.max(0, Math.min(1, -v / 90)); };
  body.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const c = e.target.closest('.card.rec'); if (!c || e.target.closest('a,button')) return;
    card = c; x0 = e.clientX; y0 = e.clientY; dx = 0; mode = '';
  });
  body.addEventListener('pointermove', (e) => {
    if (!card) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (!mode) { if (Math.abs(mx) < 10 && Math.abs(my) < 10) return; mode = Math.abs(mx) > Math.abs(my) ? 'x' : 'y'; if (mode === 'x') { card.classList.add('dragging'); card.setPointerCapture?.(e.pointerId); } }
    if (mode !== 'x') return;
    dx = mx; card.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg)`; tags(card, dx);
  });
  const end = () => {
    if (!card) return;
    const c = card; card = null; c.classList.remove('dragging');
    if (mode !== 'x') return;
    recDragged = Date.now();   // スワイプのあとに 詳細が開かないように
    if (Math.abs(dx) > 90) {
      const yes = dx > 0;
      c.classList.add('flying'); c.style.transform = `translateX(${yes ? 120 : -120}vw) rotate(${yes ? 12 : -12}deg)`; c.style.opacity = '0';
      setTimeout(() => c.querySelector(yes ? '[data-add]' : '[data-skip]')?.click(), 220);
    } else {
      c.classList.add('back'); c.style.transform = ''; tags(c, 0);
      setTimeout(() => c.classList.remove('back'), 220);
    }
  };
  body.addEventListener('pointerup', end);
  body.addEventListener('pointercancel', end);
})();

/* ---------- 思い出 ---------- */
/* ---------- きろく（レシピ帖と同じカレンダー：外食＋レシピ帖の家ごはん） ---------- */
$$('#logTab button').forEach((b) => b.addEventListener('click', () => {
  S.logTab = b.dataset.v; $$('#logTab button').forEach((x) => x.classList.toggle('on', x === b)); renderLog();
}));
function renderLog() {
  $('#calBody').hidden = S.logTab !== 'cal'; $('#memBody').hidden = S.logTab !== 'mem'; $('#hallBody').hidden = S.logTab !== 'hall';
  if (S.logTab === 'cal') renderCal(); else if (S.logTab === 'mem') renderMemories(); else renderHall();
}
function mealsByDay() {
  const m = {};
  const add = (d, x) => { if (!d) return; (m[d] = m[d] || []).push(x); };   // 日付なしの記録はカレンダーに出さない
  for (const v of S.visits) {
    if (S.hidden.has(v.id)) continue;
    const p = placeById(v.place_id); if (!p || S.hidden.has(p.id)) continue;
    const ph = visitPhotos(v.id)[0];
    add(v.visited_on, { type: 'out', title: p.name, pid: p.id, sub: [p.genre, (v.dishes || []).join('・')].filter(Boolean).join(' · '), score: v.score, photo: ph ? smallOf(ph) : coverSmall(p.id) });
  }
  const rById = Object.fromEntries(S.recipes.map((r) => [r.id, r]));
  for (const c of S.cooks) {
    const r = rById[c.recipe_id]; if (!r) continue;
    const path = S.cookPhoto[c.id];
    add(c.cooked_on, { type: 'home', title: r.title, rid: r.id, score: c.score, photo: (path && S.photoUrls[path]) || r.thumb_url || '' });
  }
  return m;
}
function renderCal() {
  const now = new Date();
  if (!S.calMonth) S.calMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const y = S.calMonth.getFullYear(), mo = S.calMonth.getMonth();
  const meals = mealsByDay();
  const ds = (d) => `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const first = new Date(y, mo, 1).getDay(), days = new Date(y, mo + 1, 0).getDate();
  if (!S.calDay || !S.calDay.startsWith(ds(1).slice(0, 7))) S.calDay = (y === now.getFullYear() && mo === now.getMonth()) ? today() : null;
  let home = 0, out = 0;
  const cells = [];
  for (let i = 0; i < first; i++) cells.push('<div class="cal-cell blank"></div>');
  for (let d = 1; d <= days; d++) {
    const key = ds(d), list = meals[key] || [];
    home += list.filter((x) => x.type === 'home').length; out += list.filter((x) => x.type === 'out').length;
    const pic = (list.find((x) => x.type === 'out' && x.photo) || list.find((x) => x.photo))?.photo;
    cells.push(`<button class="cal-cell${key === today() ? ' today' : ''}${key === S.calDay ? ' sel' : ''}" data-day="${key}" aria-label="${mo + 1}月${d}日 ${list.length ? list.map((x) => (x.type === 'home' ? '家 ' : '外食 ') + x.title).join('、') : 'きろくなし'}">
      <span class="d">${d}</span>${pic ? `<span class="pic" style="background-image:url('${esc(pic)}')"></span>` : ''}
      <span class="dots">${list.slice(0, 4).map((x) => `<i class="${x.type}"></i>`).join('')}</span></button>`);
  }
  const sel = S.calDay ? (meals[S.calDay] || []) : null;
  $('#calBody').innerHTML = `
    <div class="cal-wrap"><div><div class="cal-head">
      <button class="icon-btn" id="calPrev" aria-label="前の月"><i class="ti ti-chevron-left"></i></button>
      <b>${y}年${mo + 1}月</b>
      <button class="icon-btn" id="calNext" aria-label="次の月"><i class="ti ti-chevron-right"></i></button>
      <span class="grow"></span>
      <span class="cal-legend"><span><i class="out"></i>外食 ${out}</span><span><i class="home"></i>家 ${home}</span></span>
    </div>
    <div class="cal-grid">${'日月火水木金土'.split('').map((w) => `<div class="cal-w">${w}</div>`).join('')}${cells.join('')}</div></div>
    <div class="cal-side">${sel ? `<div class="section-h">${fmtDate(S.calDay)}</div>
      <div class="stack">${sel.length ? sel.map((x) => x.type === 'out'
        ? `<button class="rcard" data-pid="${x.pid}"><div class="thumb went" ${x.photo ? `style="background-image:url('${esc(x.photo)}')"` : ''}>${x.photo ? '' : '<i class="ti ti-building-store"></i>'}</div><div class="info"><div class="name">${esc(x.title)}</div><div class="meta">外食${x.sub ? ' · ' + esc(x.sub) : ''}</div></div>${x.score != null ? `<span class="score">${x.score}<small>点</small></span>` : ''}</button>`
        : `<a class="rcard" href="recipe/?r=${encodeURIComponent(x.rid)}"><div class="thumb home" ${x.photo ? `style="background-image:url('${esc(x.photo)}')"` : ''}>${x.photo ? '' : '<i class="ti ti-tools-kitchen-2"></i>'}</div><div class="info"><div class="name">${esc(x.title)}</div><div class="meta">家ごはん（レシピ帖）</div></div>${x.score != null ? `<span class="score home">${x.score}<small>点</small></span>` : ''}</a>`).join('')
        : '<p class="muted small">この日のきろくはありません。お店に行ったら、お店の画面の「行った！記録する」から残せます。</p>'}</div>` : ''}</div></div>`;
  $('#calPrev').onclick = () => { S.calMonth = new Date(y, mo - 1, 1); S.calDay = null; renderCal(); };
  $('#calNext').onclick = () => { S.calMonth = new Date(y, mo + 1, 1); S.calDay = null; renderCal(); };
  $$('[data-day]', $('#calBody')).forEach((b) => b.onclick = () => { S.calDay = b.dataset.day; renderCal(); });
  $$('[data-pid]', $('#calBody')).forEach((b) => b.onclick = () => openPlace(b.dataset.pid));
}
// 百名店と点数ランキング（レシピ帖の殿堂と同じ並び）
function renderHall() {
  const all = visiblePlaces();
  const hall = all.filter((p) => p.hall_at).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const rank = all.filter((p) => p.status === 'went' && p.score != null).sort((a, b) => b.score - a.score).slice(0, 30);
  const sc = (p) => `<div class="score">${p.score ?? ''}<small>${p.score != null ? '点' : ''}</small></div>`;
  $('#hallBody').innerHTML = `
    <div class="hall-head"><i class="ti ti-crown"></i><div><b style="font-family:var(--head)">${HALL_NAME}</b><div class="small muted">何度でも行きたい、ふたりの名店。お店の画面から入れられます。</div></div><b style="margin-left:auto;font-size:26px;font-family:var(--head);white-space:nowrap;flex:none">${hall.length}<small style="font-size:13px;color:var(--muted)"> / ${HALL_MAX}</small></b></div>
    <div class="cards" style="padding:12px 0 0">${hall.map((p) => placeCard(p, sc(p))).join('') || '<div class="empty" style="grid-column:1/-1">まだありません</div>'}</div>
    <div class="section-h">点数ランキング</div>
    <div class="cards" style="padding:0">${rank.map((p, i) => `<div class="rank"><span class="no">${i + 1}</span>${placeCard(p, sc(p))}</div>`).join('') || '<div class="empty" style="grid-column:1/-1"><i class="ti ti-trophy"></i>行ったお店に点数をつけると、ここに並びます。</div>'}</div>`;
  $$('[data-pid]', $('#hallBody')).forEach((b) => b.onclick = () => openPlace(b.dataset.pid));
}

function renderMemories() {
  const vs = S.visits.filter((v) => !S.hidden.has(v.id) && !S.hidden.has(v.place_id) && placeById(v.place_id))
    .sort((a, b) => (b.visited_on || '').localeCompare(a.visited_on || '') || b.created_at.localeCompare(a.created_at));
  if (!vs.length) { $('#memBody').innerHTML = '<div class="empty"><i class="ti ti-photo-heart"></i>行ったお店を記録するとここに思い出が並びます</div>'; return; }
  const groups = {};
  vs.forEach((v) => { const k = v.visited_on ? (([y, m]) => `${y}年${Number(m)}月`)(v.visited_on.split('-')) : '日付なし'; (groups[k] ||= []).push(v); });
  $('#memBody').innerHTML = Object.entries(groups).map(([k, list]) => `
    <div class="month"><h3>${k}</h3>${list.map((v) => {
      const p = placeById(v.place_id); const phs = visitPhotos(v.id).slice(0, 6);
      return `<button class="mem" data-pid="${p.id}">
        <div class="row gap8"><div class="grow"><b>${esc(p.name)}</b><div class="small muted">${v.visited_on ? fmtDate(v.visited_on) : '日付なし'}${p.genre ? ' · ' + esc(p.genre) : ''}</div></div>
        ${v.score != null ? `<div class="score">${v.score}<small>点</small></div>` : ''}</div>
        ${v.comment ? `<div style="margin-top:4px">${esc(v.comment)}</div>` : ''}
        ${phs.length ? `<div class="photos">${phs.map((ph) => `<img loading="lazy" src="${esc(smallOf(ph))}" alt="">`).join('')}</div>` : ''}
      </button>`;
    }).join('')}</div>`).join('');
}
$('#memBody').addEventListener('click', (e) => { const c = e.target.closest('[data-pid]'); if (c) openPlace(c.dataset.pid); });

/* ---------- 設定 ---------- */
function openSettings() {
  const pr = S.profiles.find((x) => x.id === S.user.id) || {};
  openSheet(`
    <div class="sheet-title"><h2>設定</h2>${closeBtn}</div>
    <div class="form">
      <label class="field"><span>表示名（相手の画面に出る名前）</span><input id="sName" value="${esc(pr.display_name || '')}" placeholder="例：ひとちゃん"></label>
      <button class="btn primary block" id="sSave">保存</button>
      <div class="field"><span>通知</span><div id="sPush" class="push-box"><p class="small muted">確認しています…</p></div></div>
      <div class="field"><span>家族用のリンク</span><div id="sGuest" class="form"><p class="hint">確認しています…</p></div></div>
      <div class="field"><span>料理の写真</span><div id="sPics"></div></div>
      <div class="field"><span>バックアップ</span><div id="sBackup"><button class="btn line block" id="bMake"><i class="ti ti-archive"></i>バックアップを作る</button>
        <p class="hint">お店・記録・写真とレシピ帖の内容を1つのファイルにまとめます。月に1回くらいがおすすめです${readJson('omise-backup-at', '') ? `<br>前回：${fmtDate(readJson('omise-backup-at', ''))}` : ''}</p></div></div>
      <div class="field"><span>実家の帖</span><div id="sJikka" class="form"><p class="hint">確認しています…</p></div><a class="btn line block" href="jikka/"><i class="ti ti-home-heart"></i>実家の帖を見る</a><p class="hint">見るだけの画面です。ふたりのお店は両親には見えません</p></div>
      <p class="small muted">ログイン中：${esc(S.user.email)}</p>
      <button class="btn line block" id="sOut"><i class="ti ti-logout"></i>ログアウト</button>
      <p class="hint">おみせ帖 v0.1</p>
    </div>`, { type: 'settings' });
  $('#sSave').onclick = async () => {
    const { error } = await sb.from('profiles').upsert({ id: S.user.id, display_name: $('#sName').value.trim() });
    if (error) return toast('保存できませんでした');
    await loadAll(); closeSheet(); toast('保存しました');
  };
  $('#sOut').onclick = async () => { await sb.auth.signOut(); };
  $('#bMake').onclick = makeBackup;
  renderPushBox(); renderGuest(); renderJikkaLinks(); renderPics();
}

// 料理の写真がどこまで入ったか。うまくいかないときは理由も出す
function renderPics(note = '') {
  const box = $('#sPics'); if (!box) return;
  const n = S.places.filter((p) => p.photo_food).length, w = readJson(PWHY, null), left = photoTodo().length;
  box.innerHTML = `<p class="small" style="margin:0 0 8px">${S.places.length}軒のうち ${n}軒に入っています</p>
    <button class="btn line block" id="picGo" ${left ? '' : 'disabled'}><i class="ti ti-photo-search"></i>${left ? 'いま探す' : '探し終わりました'}</button>
    ${note ? `<p class="hint">${esc(note)}</p>` : ''}${w ? `<p class="hint" style="word-break:break-word">最後にうまくいかなかったお店：${esc(w.name)}<br>${esc(w.why)}</p>` : ''}`;
  $('#picGo').onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true;
    const r = await photoFill(true, (i, m) => { b.innerHTML = `<i class="ti ti-loader-2 spin"></i>探しています ${i}/${m}`; });
    renderPics(!r ? 'いま別の写真を探しています。少し待ってもう一度どうぞ' : r.busy ? 'AIの無料枠がいっぱいのようです。時間をおいて続けます' : `料理の写真が${r.food}軒で見つかりました`);
  };
}

/* ---------- 家族用のリンク（見る・お店を追加する。感想や日付は渡さない） ---------- */
const guestUrl = (token) => new URL('guest/?openExternalBrowser=1', location.origin + location.pathname.replace(/[^/]*$/, '')).href + '#k=' + token;
async function renderGuest() {
  const { data, error } = await sb.from('omise_guest').select('token').maybeSingle();
  const box = $('#sGuest'); if (!box) return;
  if (error) { console.error(error); box.innerHTML = '<p class="hint">確認できませんでした。通信を確認して設定を開き直してください</p>'; return; }
  const about = `<p class="hint">家族がログインなしで お店と点数を見たり 行きたいお店を追加したりできます。感想・メモ・行った日・自分たちの写真は見えません。</p><a class="btn line block" href="guest/"><i class="ti ti-eye"></i>家族の画面を見る</a>`;
  box.innerHTML = data ? `${about}
      <button class="btn primary block" id="gSend" type="button"><i class="ti ti-share"></i>リンクを送る</button>
      <div class="btn-pair"><button class="btn line" id="gRenew" type="button"><i class="ti ti-refresh"></i>作り直す</button><button class="btn line" id="gStop" type="button"><i class="ti ti-link-off"></i>やめる</button></div>
      <p class="hint">リンクを知っている人は誰でも使えます。広まってしまったら「作り直す」で前のリンクを使えなくできます。</p>`
    : `${about}<button class="btn line block" id="gMake" type="button"><i class="ti ti-link-plus"></i>リンクを作る</button>`;
  const make = async (msg) => {
    const token = [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, '0')).join('');
    const { error: e } = await sb.from('omise_guest').upsert({ id: 1, token, created_at: new Date().toISOString() });
    if (e) { console.error(e); toast('リンクを作れませんでした'); return; }
    toast(msg); renderGuest();
  };
  if (!data) { $('#gMake').onclick = (e) => { const b = e.currentTarget; b.disabled = true; make('リンクを作りました').finally(() => { b.disabled = false; }); }; return; }
  const url = guestUrl(data.token);
  $('#gSend').onclick = async () => {
    if (navigator.share) { try { await navigator.share({ title: 'おみせ帖', url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); toast('リンクをコピーしました'); } catch { prompt('このリンクをコピーしてください', url); }
  };
  $('#gRenew').onclick = () => { if (confirm('リンクを作り直しますか？前に送ったリンクは使えなくなります。')) make('作り直しました。新しいリンクを送ってください'); };
  $('#gStop').onclick = async () => {
    if (!confirm('家族用のリンクをやめますか？送ったリンクは使えなくなります。')) return;
    const { error: e } = await sb.from('omise_guest').delete().eq('id', 1);
    if (e) { console.error(e); toast('やめられませんでした'); return; }
    toast('やめました'); renderGuest();
  };
}

/* ---------- 実家の帖：お父さん・お母さん用のリンク ---------- */
// 1人に1本。開くだけで その人として使える（作るのは jikka-recs の invite）
const jikkaUrl = (token) => new URL('jikka/?openExternalBrowser=1', location.origin + location.pathname.replace(/[^/]*$/, '')).href + '#k=' + token;   // LINE から押しても Safari でひらく
// 自分たちの入り口：お店帖とは別に ホーム画面へ置く。置けるのは Safari だけなので、アイコンからひらいているときは Safari へ渡す
const jikkaOwn = (token) => jikkaUrl(token).replace('#', '&me=1&home=1#');
async function jikkaDoor(token) {
  const url = jikkaOwn(token), alone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (!(alone && /iPhone|iPad|iPod/.test(navigator.userAgent))) { location.href = url; return; }
  try { await navigator.clipboard.writeText(url); toast('Safari がひらかないときは、アドレス欄に貼り付けてください', null, null, 6000); } catch { /* コピーできなくても Safari はひらける */ }
  location.href = url.replace(/^https:/, 'x-safari-https:');
}
async function renderJikkaLinks() {
  const { data, error } = await sb.from('book_links').select('label,token,used_at');
  const box = $('#sJikka'); if (!box) return;
  if (error) { console.error(error); box.innerHTML = '<p class="hint">確認できませんでした。通信を確認して設定を開き直してください</p>'; return; }
  const who = ['お父さん', 'お母さん', 'ふたり'].map((label) => ({ label, n: { お父さん: '父', お母さん: '母' }[label] || label, ...(data.find((x) => x.label === label && x.token) || {}) }));
  box.innerHTML = who.map((w, i) => `<div class="form" data-i="${i}"><p class="small" style="margin:0"><b>${w.n}用</b>${w.label === 'ふたり' ? '（自分たちも書きこむ）' : ''}　${w.token ? (w.used_at ? 'ひらいて使っています' : 'まだひらいていません') : 'リンクはまだありません'}</p>
      ${w.token ? `${w.label === 'ふたり' ? `<button class="btn primary block" data-do="door" type="button"><i class="ti ti-device-mobile-plus"></i>入り口をホーム画面に置く</button><a class="btn line block" href="${esc(jikkaUrl(w.token))}"><i class="ti ti-pencil"></i>このままひらく</a><button class="btn line block" data-do="send" type="button"><i class="ti ti-share"></i>リンクを送る</button>` : `<button class="btn primary block" data-do="send" type="button"><i class="ti ti-share"></i>${w.n}に送る</button>`}
      <div class="btn-pair"><button class="btn line" data-do="renew" type="button"><i class="ti ti-refresh"></i>作り直す</button><button class="btn line" data-do="stop" type="button"><i class="ti ti-link-off"></i>やめる</button></div>`
    : `<button class="btn line block" data-do="make" type="button"><i class="ti ti-link-plus"></i>${w.n}用のリンクを作る</button>`}</div>`).join('')
    + '<p class="hint">ひらくだけで使えます。リンクを知っている人は誰でもその人として使えるので、本人だけに送ってください。</p>';
  const call = async (b, body, msg) => {
    b.disabled = true;
    const { data: d, error: e } = await sb.functions.invoke('jikka-recs', { body: { action: 'invite', ...body } });
    if (e || d?.error) { console.error(e || d.error); toast('うまくいきませんでした。もう一度お願いします'); b.disabled = false; return; }
    toast(msg); renderJikkaLinks();
  };
  box.onclick = async (ev) => {
    const b = ev.target.closest('[data-do]'); if (!b) return;
    const w = who[b.closest('[data-i]').dataset.i], label = w.label;
    if (b.dataset.do === 'make') return call(b, { label }, `${w.n}用のリンクを作りました`);
    if (b.dataset.do === 'renew') { if (confirm(`${w.n}用のリンクを作り直しますか？前のリンクは使えなくなります。記録は残ります。`)) call(b, { label }, '作り直しました。新しいリンクを送ってください'); return; }
    if (b.dataset.do === 'stop') { if (confirm(`${w.n}用のリンクをやめますか？送ったリンクは使えなくなります。記録は残ります。`)) call(b, { label, stop: true }, 'やめました'); return; }
    if (b.dataset.do === 'door') return jikkaDoor(w.token);
    const url = w.label === 'ふたり' ? jikkaOwn(w.token) : jikkaUrl(w.token);
    if (navigator.share) { try { await navigator.share({ title: 'おみせ帖', url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); toast('リンクをコピーしました'); } catch { prompt('このリンクをコピーしてください', url); }
  };
}

/* ---------- バックアップ ----------
   表はぜんぶ data.json に、写真は photos/ に入れて zip にする（圧縮なしの zip。写真はもともと圧縮済み） */
const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c; } return t; })();
const crc32 = (u8) => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipBlob(files) {   // files: [{ name, data: Uint8Array }]
  const enc = new TextEncoder(), parts = [], dir = []; let off = 0;
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const common = (v, o, crc, size, nlen) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 4, 0, true); v.setUint16(o + 6, time, true); v.setUint16(o + 8, date, true); v.setUint32(o + 10, crc, true); v.setUint32(o + 14, size, true); v.setUint32(o + 18, size, true); v.setUint16(o + 22, nlen, true); };
  for (const f of files) {
    const n = enc.encode(f.name), crc = crc32(f.data);
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); common(h, 4, crc, f.data.length, n.length);
    parts.push(h.buffer, n, f.data);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); common(c, 6, crc, f.data.length, n.length); c.setUint32(42, off, true);
    dir.push(c.buffer, n); off += 30 + n.length + f.data.length;
  }
  const size = dir.reduce((s, x) => s + x.byteLength, 0);
  const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...dir, e.buffer], { type: 'application/zip' });
}
async function makeBackup() {
  const box = $('#sBackup');
  const say = (t) => { box.innerHTML = `<p class="small muted"><i class="ti ti-loader-2 spin"></i> ${t}</p>`; };
  try {
    say('お店と記録をまとめています…');
    const data = {}, miss = [];
    for (const t of ['places', 'visits', 'photos', 'recommendations', 'profiles', 'recipes', 'cooks', 'recipe_photos', 'recipe_chats', 'shopping', 'pantry']) {
      const rows = []; let bad = false;
      for (let i = 0; ; i += 1000) {
        const { data: d, error } = await sb.from(t).select('*').range(i, i + 999);
        if (error) { bad = true; if (isNetErr(error)) throw error; break; }
        rows.push(...d); if (d.length < 1000) break;
      }
      if (bad) miss.push(t); else data[t] = rows;
    }
    if (!data.places || !data.visits || !data.photos) throw new Error('読み込めない表があります');
    const enc = new TextEncoder();
    const paths = [...new Set([...data.photos, ...(data.recipe_photos || [])].map((x) => x.path).filter(Boolean))];
    const files = []; let lost = 0;
    for (let i = 0; i < paths.length; i++) {
      if (!box.isConnected) return;
      say(`写真をまとめています… ${i + 1}/${paths.length}`);
      const { data: b, error } = await sb.storage.from('photos').download(paths[i]);
      if (error) { if (isNetErr(error)) throw error; lost++; continue; }
      files.push({ name: 'photos/' + paths[i], data: new Uint8Array(await b.arrayBuffer()) });
    }
    files.unshift({ name: 'data.json', data: enc.encode(JSON.stringify({ app: 'omise-cho', made_at: new Date().toISOString(), tables: data }, null, 1)) });
    const name = `omise-backup-${today()}.zip`, blob = zipBlob(files), file = new File([blob], name, { type: 'application/zip' });
    if (!box.isConnected) return;
    const note = [miss.length ? `入らなかった表：${miss.join(' ')}` : '', lost ? `読めなかった写真：${lost}枚` : ''].filter(Boolean).join('<br>');
    box.innerHTML = `<button class="btn primary block" id="bSave"><i class="ti ti-download"></i>ファイルに保存する</button>
      <p class="hint">お店${data.places.length}軒 · 記録${data.visits.length}件 · 写真${files.length - 1}枚（${(blob.size / 1048576).toFixed(1)}MB）${note ? '<br>' + note : ''}</p>`;
    $('#bSave').onclick = async () => {
      const done = () => { localStorage.setItem('omise-backup-at', JSON.stringify(today())); toast('バックアップを渡しました'); };
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file] }); done(); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000); done();
    };
  } catch (e) {
    console.error(e);
    if (!box.isConnected) return;
    box.innerHTML = `<p class="small err">${isNetErr(e) ? '電波がないので作れませんでした' : 'バックアップを作れませんでした'}</p><button class="btn line block" id="bMake">もう一度</button>`;
    $('#bMake').onclick = makeBackup;
  }
}

/* ---------- 通知 ----------
   iPhone はホーム画面に追加したおみせ帖からだけ通知を受け取れる。
   相手がお店や思い出を追加したときと おすすめが届いたときに知らせる（送るのはサーバーの notify 関数）。 */
const pushOK = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const swReady = 'serviceWorker' in navigator ? navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).catch(() => null) : Promise.resolve(null);
// 圏外でもひらけるように いま使っているファイルを残してもらう
window.addEventListener('load', () => setTimeout(async () => {
  const reg = await swReady; if (!reg?.active) return;
  const urls = performance.getEntriesByType('resource').map((x) => x.name).filter((u) => /^https?:/.test(u));
  reg.active.postMessage({ type: 'warm', urls: [...new Set(urls)] });
}, 4000));

function b64ToBytes(s) {
  const b = atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function currentSub() {
  const reg = await swReady;
  return reg ? reg.pushManager.getSubscription() : null;
}

async function renderPushBox() {
  const box = $('#sPush');
  if (!box) return;
  if (!pushOK()) {
    const ios = /iPhone|iPad/.test(navigator.userAgent);
    box.innerHTML = `<p class="small muted">${ios ? 'ホーム画面に追加したおみせ帖から開くと 通知をオンにできます' : 'このブラウザでは通知を使えません'}</p>`;
    return;
  }
  if (Notification.permission === 'denied') {
    box.innerHTML = /iPhone|iPad/.test(navigator.userAgent)
      ? '<p class="small muted">通知が止められています。iPhone の「設定」→「通知」→「おみせ帖」で許可してください</p>'
      : '<p class="small muted">通知が止められています。ブラウザの設定でこのページの通知を許可してください</p>';
    return;
  }
  const sub = await currentSub();
  if (sub) {
    box.innerHTML = `<p class="small">オンになっています（相手の追加とおすすめをお知らせ）</p>
      <div class="row-btns"><button class="btn line" id="pTest"><i class="ti ti-bell-ringing"></i>試しに送る</button>
      <button class="btn line" id="pOff"><i class="ti ti-bell-off"></i>オフにする</button></div>`;
    $('#pTest').onclick = async () => {
      const { data, error } = await sb.functions.invoke('notify', { body: { action: 'test' } });
      toast(error || !data?.ok ? '送れませんでした' : '送りました');
    };
    $('#pOff').onclick = async () => {
      await sb.from('push_subs').delete().eq('endpoint', sub.endpoint);
      await sub.unsubscribe();
      toast('通知をオフにしました'); renderPushBox();
    };
  } else {
    box.innerHTML = '<button class="btn primary block" id="pOn"><i class="ti ti-bell"></i>通知をオンにする</button>';
    $('#pOn').onclick = pushOn;
  }
}

async function pushOn() {
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { toast('通知が許可されませんでした'); return renderPushBox(); }
    const { data, error } = await sb.functions.invoke('notify', { body: { action: 'key' } });
    if (error || !data?.key) throw new Error('key');
    const reg = await swReady;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(data.key) });
    const j = sub.toJSON();
    const { error: e2 } = await sb.from('push_subs').upsert({ endpoint: j.endpoint, user_id: S.user.id, p256dh: j.keys.p256dh, auth: j.keys.auth });
    if (e2) throw e2;
    toast('通知をオンにしました');
  } catch (e) {
    console.error(e);
    toast('通知をオンにできませんでした');
  }
  renderPushBox();
}

/* ---------- 日本語の改行を自然に ----------
   文節の切れ目にだけ改行の候補（<wbr>）を入れる。CSS の word-break: keep-all と組み合わせて、
   「有楽|町店」のような単語の途中での改行を防ぐ。 */
const SEG = window.Intl?.Segmenter ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;
const phraseDone = new WeakSet();
const NO_BREAK_BEFORE = /^[ぁ-ゟ]{1,2}$|^[、。，．・：！？!?）」』】〕…ー〜~\-\s]+$/; // 助詞・句読点・閉じかっこの前では切らない
function phrasify(node) {
  if (!SEG) return;
  const tw = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {
    acceptNode: (t) => {
      if (phraseDone.has(t) || t.textContent.length < 8 || !/[぀-ヿ一-鿿]/.test(t.textContent)) return NodeFilter.FILTER_REJECT;
      const el = t.parentElement;
      if (!el || el.closest('input, textarea, script, style, .leaflet-container, .ti')) return NodeFilter.FILTER_REJECT;
      // ボタンなど flex/grid の箱の中の文字を分けると、ばらばらに並んでしまうので触らない
      if (/flex|grid/.test(getComputedStyle(el).display)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const list = []; let t;
  while ((t = tw.nextNode())) list.push(t);
  list.forEach((text) => {
    const segs = [...SEG.segment(text.textContent)].map((s) => s.segment);
    const parts = [];
    segs.forEach((s, i) => {
      if (i > 0 && !NO_BREAK_BEFORE.test(s) && !/^[（「『【〔(]$/.test(segs[i - 1])) parts.push(null);
      parts.push(s);
    });
    if (!parts.includes(null)) { phraseDone.add(text); return; }
    const frag = document.createDocumentFragment();
    let buf = '';
    parts.forEach((x) => {
      if (x === null) { if (buf) { const tn = document.createTextNode(buf); phraseDone.add(tn); frag.appendChild(tn); buf = ''; } frag.appendChild(document.createElement('wbr')); }
      else buf += x;
    });
    if (buf) { const tn = document.createTextNode(buf); phraseDone.add(tn); frag.appendChild(tn); }
    text.replaceWith(frag);
  });
}
if (SEG) {
  document.documentElement.classList.add('phrase');
  phrasify(document.body);
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => {
    if (n.nodeType === 1 && n.tagName !== 'WBR') phrasify(n);
    else if (n.nodeType === 3 && !phraseDone.has(n) && n.parentElement) phrasify(n.parentElement);
  }))).observe(document.body, { childList: true, subtree: true });
}

init();
