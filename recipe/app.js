/* レシピ帖 v0.1 */
'use strict';

const cfg = window.GOHAN_CONFIG;
const sb = supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);

const S = {
  user: null, recipes: [], cooks: [], photos: [], pantry: [], profiles: [], visits: [], places: [],
  logTab: 'cal', calMonth: null, calDay: null,
  listFilter: 'all', listSort: 'new', q: '', photoUrls: {}, hidden: new Set(), sheetCtx: null,
  shop: [], dirty: false, scale: (() => { try { return JSON.parse(localStorage.getItem('recipe-scale')) || {}; } catch { return {}; } })(),
};

const BUCKETS = {
  top: { min: 70, max: 100, label: '最高だった', icon: 'ti-mood-heart', color: 'var(--green)' },
  mid: { min: 40, max: 69, label: 'よかった', icon: 'ti-mood-smile', color: 'var(--honey)' },
  low: { min: 0, max: 39, label: 'いまいち', icon: 'ti-mood-empty', color: 'var(--muted)' },
};
const HALL_NAME = 'ふたりの殿堂';

/* ---------- 小さな道具 ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const fmtDate = (s) => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return `${y}年${m}月${d}日`; };
const isEnter = (e) => e.key === 'Enter' && !e.isComposing && e.keyCode !== 229;
const uniq = (a) => [...new Set(a)];

const visibleRecipes = () => S.recipes.filter((r) => !S.hidden.has(r.id));
const recipeById = (id) => S.recipes.find((r) => r.id === id);
const recipeCooks = (rid) => S.cooks.filter((c) => c.recipe_id === rid && !S.hidden.has(c.id))
  .sort((a, b) => (b.cooked_on || '').localeCompare(a.cooked_on || '') || b.created_at.localeCompare(a.created_at));
const cookPhotos = (cid) => S.photos.filter((p) => p.cook_id === cid);
const recipePhotos = (rid) => S.photos.filter((p) => p.recipe_id === rid && !S.hidden.has(p.cook_id));
// サムネ：選んだもの（r.cover = 'video' / 'art' / 写真の path）→ いちばん新しい完成写真 → 描いた絵 → 動画のサムネ
// 元の動画・投稿の画像。写真置き場に写したものは 'photos:' + path で入っている
const thumbPath = (r) => (r.thumb_url?.startsWith('photos:') ? r.thumb_url.slice(7) : '');
const thumbUrl = (r) => (thumbPath(r) ? S.photoUrls[thumbPath(r)] || '' : r.thumb_url || '');
const coverUrl = (r) => {
  if (r.cover === 'video' && thumbUrl(r)) return thumbUrl(r);
  if (r.cover === 'art' && r.art_cover && S.photoUrls[r.art_cover]) return S.photoUrls[r.art_cover];
  if (r.cover?.startsWith('yt:') && r.video_id) return `https://i.ytimg.com/vi/${r.video_id}/${r.cover.slice(3)}.jpg`;
  if (r.cover && S.photoUrls[r.cover] && recipePhotos(r.id).some((p) => p.path === r.cover)) return S.photoUrls[r.cover];
  // 写真がなければ、ChatGPT で描いたサムネの絵 → 動画のサムネ
  const ph = recipePhotos(r.id).slice(-1)[0]; return (ph && S.photoUrls[ph.path]) || (r.art_cover && S.photoUrls[r.art_cover]) || thumbUrl(r);
};
const lastCooked = (rid) => recipeCooks(rid)[0]?.cooked_on || '';
function personName(uid) {
  if (!uid) return '';
  const pr = S.profiles.find((x) => x.id === uid);
  if (pr && pr.display_name) return pr.display_name;
  return uid === S.user?.id ? 'あなた' : 'あいて';
}
function thumb(r, cls = '') {
  const url = coverUrl(r);
  return url ? `<div class="thumb ${cls}" style="background-image:url('${esc(url)}')"></div>`
    : `<div class="thumb ${cls}"><i class="ti ti-${r.status === 'made' ? 'tools-kitchen-2' : 'bowl-chopsticks'}"></i></div>`;
}

const pantryKeys = () => S.pantry.map((p) => nk(p.name)).filter(Boolean);

/* ---------- 何人分にするか ---------- */
const scaled = (r) => scaleRecipe(r, S.scale[r.id]);
function setScale(r, n) {
  const base = servingsOf(r.servings); n = clampServ(n);
  if (n === base) delete S.scale[r.id]; else S.scale[r.id] = n;
  localStorage.setItem('recipe-scale', JSON.stringify(S.scale));
}
function servHtml(r) {
  const base = servingsOf(r.servings); if (!base) return `<span class="muted small">${esc(r.servings || '')}</span>`;
  return servButtons(r, S.scale[r.id] || base);
}
const servNote = (r) => (scaled(r) === r ? '' : `<p class="serv-note">もとは${esc(r.servings)}。${SERV_NOTE}</p>`);
function bindServ(root, r, after) { $$('[data-serv]', root).forEach((b) => b.onclick = () => { setScale(r, Number(b.dataset.serv)); after(); }); }

/* ---------- トースト・シート ---------- */
let toastTimer = null, toastExpire = null;
function toast(msg, actionLabel, onAction, ms = 3000, onExpire) {
  const el = $('#toast');
  if (toastExpire) { const f = toastExpire; toastExpire = null; f(); }
  clearTimeout(toastTimer);
  el.innerHTML = `<span>${esc(msg)}</span>${actionLabel ? `<button>${esc(actionLabel)}</button>` : ''}`;
  el.hidden = false;
  toastExpire = onExpire || null;
  if (actionLabel) el.querySelector('button').onclick = () => { clearTimeout(toastTimer); toastExpire = null; el.hidden = true; onAction && onAction(); };
  toastTimer = setTimeout(() => { el.hidden = true; const f = toastExpire; toastExpire = null; f && f(); }, ms);
}
window.addEventListener('pagehide', () => { if (toastExpire) { const f = toastExpire; toastExpire = null; f(); } });

// 書きかけがあるシート（レシピの編集・作った記録・点数つけ・文章の貼り付け）は、うっかり閉じる前に確かめる
const GUARD = { edit: 'レシピ', cook: '記録', compare: '記録', paste: '文章' };
const guardGroup = (ctx) => (ctx?.type === 'compare' ? 'cook' : ctx?.type);
function userClose() {
  const g = GUARD[S.sheetCtx?.type];
  if (g && S.dirty && !confirm(`書きかけの${g}を保存せずに閉じますか？`)) return;
  closeSheet();
}
function openSheet(html, ctx = null) {
  if (guardGroup(ctx) !== guardGroup(S.sheetCtx)) S.dirty = false;
  S.sheetCtx = ctx;
  $('#sheetBody').innerHTML = html;
  $('#sheet').hidden = false; $('#sheetBackdrop').hidden = false;
  $('#sheetBody').scrollTop = 0;
}
function closeSheet() { S.sheetCtx = null; S.dirty = false; $('#sheet').hidden = true; $('#sheetBackdrop').hidden = true; }
const closeBtn = '<button class="icon-btn" data-close aria-label="閉じる"><i class="ti ti-x"></i></button>';
$('#sheetBackdrop').addEventListener('click', userClose);
$('#sheetBody').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) userClose(); });
['input', 'change'].forEach((ev) => $('#sheetBody').addEventListener(ev, () => { S.dirty = true; }));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#sheet').hidden && $('#cook').hidden) userClose(); });

/* ---------- ログイン ---------- */
function showLogin() { $('#app').hidden = true; $('#login').hidden = false; }
$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const btn = e.target.querySelector('button'); btn.disabled = true;
  $('#loginErr').hidden = true;
  const { data, error } = await sb.auth.signInWithPassword({ email: fd.get('email').trim(), password: fd.get('password') });
  btn.disabled = false;
  if (error) { $('#loginErr').textContent = 'メールアドレスかパスワードが違うようです。'; $('#loginErr').hidden = false; return; }
  e.target.reset();
  start(data.user);
});

async function init() {
  const { data: { session } } = await sb.auth.getSession();
  sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') location.reload(); });
  if (session) start(session.user); else showLogin();
}

let started = false;
async function start(user) {
  S.user = user;
  $('#login').hidden = true; $('#app').hidden = false;
  if (started) return; started = true;
  await sb.from('profiles').upsert({ id: user.id }, { onConflict: 'id', ignoreDuplicates: true });
  await loadAll();
  subscribe();
  const share = sessionStorage.getItem('recipe-share');
  sessionStorage.removeItem('recipe-share');
  if (share) openAdd(share);
  const want = sessionStorage.getItem('recipe-open'); sessionStorage.removeItem('recipe-open');
  if (want && recipeById(want)) openRecipe(want);
}

// 共有ボタンから ?share=… で開かれたら 中身をとっておく
(() => {
  const q = new URLSearchParams(location.search);
  const share = [q.get('share'), q.get('text'), q.get('url')].filter(Boolean).join('\n').trim();
  const open = (q.get('r') || '').trim();
  if (/^[\w-]{8,}$/.test(open)) sessionStorage.setItem('recipe-open', open);
  if (share) sessionStorage.setItem('recipe-share', share.slice(0, 3000));
  if (share || open) history.replaceState(null, '', location.pathname);
})();

/* ---------- データ ---------- */
async function loadAll() {
  const [r, c, ph, pa, pr, vi, pl, sh] = await Promise.all([
    sb.from('recipes').select('*').neq('status', 'skipped').order('created_at', { ascending: false }),
    sb.from('cooks').select('*').order('cooked_on', { ascending: false }),
    sb.from('recipe_photos').select('*').order('created_at', { ascending: true }),
    sb.from('pantry').select('*').order('created_at', { ascending: true }),
    sb.from('profiles').select('*'),
    sb.from('visits').select('id,place_id,visited_on,dishes,score').order('visited_on', { ascending: false }).limit(1000),
    sb.from('places').select('id,name,genre'),
    sb.from('shopping').select('*').order('created_at', { ascending: true }),
  ]);
  const err = [r, c, ph, pa, pr].find((x) => x.error);
  if (err) { console.error(err.error); toast('データを読み込めませんでした。通信を確認してください。', null, null, 5000); return; }
  S.recipes = r.data; S.cooks = c.data; S.photos = ph.data; S.pantry = pa.data; S.profiles = pr.data;
  S.visits = vi.error ? [] : vi.data; S.places = pl.error ? [] : pl.data;   // おみせ帖の外食の記録（カレンダー用）
  if (sh.error) console.error(sh.error); else S.shop = sh.data;
  await signPhotos();
  renderAll();
  keepThumbs();
}
// インスタなどの画像のリンクは数日で切れるので、写真置き場に写しておく（取れなかったものは10分おいて また試す）
let keeping = false;
async function keepThumbs() {
  if (keeping) return;
  let tried = {}; try { tried = JSON.parse(localStorage.getItem('recipe-thumb-tried')) || {}; } catch { /* なし */ }
  const list = S.recipes.filter((r) => /^https?:/.test(r.thumb_url || '') && !/ytimg\.com/.test(r.thumb_url) && !(Date.now() - tried[r.id] < 600000)).slice(0, 5);
  if (!list.length) return;
  keeping = true;
  let got = 0;
  for (const { id } of list) {
    tried[id] = Date.now(); try { localStorage.setItem('recipe-thumb-tried', JSON.stringify(tried)); } catch { /* 保存できなくても動く */ }
    try {
      const res = await ai({ action: 'thumb', id }), r = recipeById(id);
      if (r && res.thumb_url) { r.thumb_url = res.thumb_url; got++; }
    } catch (e) { console.warn('thumb', e); }
  }
  keeping = false;
  if (got) { await signPhotos(); renderHome(); renderList(); renderLog(); }
}
async function signPhotos() {
  const need = [...S.photos.map((x) => x.path), ...S.recipes.flatMap((r) => [...(r.step_images?.p || []), r.art_cover, thumbPath(r)].filter(Boolean))].filter((p) => !S.photoUrls[p]);
  for (let i = 0; i < need.length; i += 100) {
    const { data } = await sb.storage.from('photos').createSignedUrls(need.slice(i, i + 100), 60 * 60 * 24 * 7);
    (data || []).forEach((d) => { if (d.signedUrl) S.photoUrls[d.path] = d.signedUrl; });
  }
}
let reloadTimer = null;
function subscribe() {
  const onChange = (payload) => {
    if (payload.table === 'recipes' && payload.eventType === 'INSERT' && payload.new.created_by && payload.new.created_by !== S.user.id && payload.new.status !== 'inbox') {
      toast(`${personName(payload.new.created_by)}が「${payload.new.title}」を追加しました`);
    }
    clearTimeout(reloadTimer); reloadTimer = setTimeout(loadAll, 1200);
  };
  sb.channel('recipe-db')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'recipes' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cooks' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'pantry' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'shopping' }, onChange)
    .subscribe();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && $('#cook').hidden) loadAll(); });
}

function renderAll() {
  renderHome(); renderList(); renderLog();
  const ctx = S.sheetCtx;
  if (ctx?.type === 'shop') renderShop();
  if (ctx?.type === 'recipe') {
    if (recipeById(ctx.id) && !S.hidden.has(ctx.id)) { const st = $('#sheetBody').scrollTop; openRecipe(ctx.id); $('#sheetBody').scrollTop = st; }
    else closeSheet();
  }
}

/* ---------- AI ---------- */
async function ai(body) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(cfg.supabaseUrl + '/functions/v1/recipe-ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: cfg.supabaseKey, authorization: 'Bearer ' + (session?.access_token || cfg.supabaseKey) },
    body: JSON.stringify(body),
  });
  let d = null; try { d = await r.json(); } catch { /* 空 */ }
  if (!r.ok || d?.error) throw new Error(d?.error || ('通信エラー ' + r.status));
  return d;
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
function blobToBase64(blob) {
  return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(blob); });
}
async function fileForAI(file) { const { blob } = await compress(file, 1280, 0.8); return { mime: 'image/jpeg', data: await blobToBase64(blob) }; }
const loadingHtml = (title, text) => `<div class="sheet-title"><h2>${esc(title)}</h2>${closeBtn}</div>
  <div class="loading"><i class="ti ti-loader-2 spin"></i><b>${esc(text)}</b><span class="small">動画なら30秒〜1分ほどかかります</span></div>`;

/* ---------- タブ ---------- */
let currentView = 'home';
function showView(v) {
  currentView = v;
  $$('.tab[data-view]').forEach((x) => x.classList.toggle('on', x.dataset.view === v));
  $$('.view').forEach((el) => { el.hidden = el.id !== 'view-' + v; });
}
$$('.tab[data-view]').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
$('#addBtn').addEventListener('click', () => openAdd());
$('#settingsBtn').addEventListener('click', openSettings);
$('#homeSearch').addEventListener('click', () => { showView('list'); setTimeout(() => $('#q').focus(), 50); });

/* ---------- ホーム ---------- */
function renderHome() {
  const d = new Date(); const h = d.getHours();
  renderDecide();
  $('#homeDate').textContent = `${d.getMonth() + 1}月${d.getDate()}日（${'日月火水木金土'[d.getDay()]}）・${h < 10 ? '朝ごはん' : h < 15 ? 'お昼ごはん' : '夜ごはん'}`;
  $('#pantryChips').innerHTML = S.pantry.length
    ? S.pantry.map((p) => `<span class="pchip">${esc(p.name)}<button data-rmp="${p.id}" aria-label="${esc(p.name)}を外す"><i class="ti ti-x"></i></button></span>`).join('')
    : '<span class="muted small">入れておくと、いま作れるレシピが出ます。調味料は入れなくて大丈夫です。</span>';
  $$('[data-rmp]').forEach((b) => b.onclick = () => removePantry(b.dataset.rmp));
  $('#pantrySum').textContent = S.pantry.length ? S.pantry.map((p) => p.name).join('・') : '入れると、作れる料理が出ます';

  const buy = S.shop.filter((x) => !x.done).length;
  $('#shopCount').textContent = buy ? `あと${buy}つ` : S.shop.length ? '全部買いました' : '空です';

  const keys = pantryKeys();
  const pool = visibleRecipes().filter((r) => (r.status === 'want' || r.status === 'made') && (r.ingredients || []).length);
  const cut = new Date(Date.now() - 3 * 86400000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);   // 3日以内に作ったものは出さない
  const can = pool.map((r) => ({ r, ...matchRecipe(r, keys) }))
    .filter((x) => x.main.length && x.missing.length <= 2 && x.main.length > x.missing.length && !(lastCooked(x.r.id) > cut))
    .sort((a, b) => a.missing.length - b.missing.length || (b.r.score ?? -1) - (a.r.score ?? -1));
  $('#canSub').textContent = pool.length ? `保存した ${pool.length} 品から` : '';
  $('#canBody').innerHTML = !S.pantry.length ? '' : can.length
    ? can.slice(0, 6).map(({ r, missing }) => rcard(r, missing.length ? `<span class="badge need">あと${missing.length}品</span>` : '<span class="badge ok">全部ある</span>',
      missing.length ? `買うもの：${missing.map((i) => i.name).join('・')}` : '')).join('')
    : `<div class="empty"><i class="ti ti-fridge"></i>${pool.length ? '家にあるものだけで作れるレシピは見つかりませんでした。AI にほかの案を聞いてみてください。' : 'まだレシピがありません。＋から YouTube やインスタのリンクを入れてみてください。'}</div>`;

  const inbox = visibleRecipes().filter((r) => r.status === 'inbox').slice(0, 12);
  $('#inboxBody').innerHTML = inbox.length ? inbox.map((r) => `
    <button class="icard" data-open="${r.id}">
      <div class="ph" style="${thumbUrl(r) ? `background-image:url('${esc(thumbUrl(r))}')` : ''}"></div>
      <b>${esc(r.title)}</b>${r.why ? `<span class="why">${esc(r.why)}</span>` : ''}${r.creator ? `<span class="via"><i class="ti ti-brand-youtube"></i>${esc(r.creator)}さんの動画から</span>` : ''}
    </button>`).join('')
    : '<div class="empty" style="grid-column:1/-1"><i class="ti ti-sparkles"></i>だれウマさんの新しい動画や、ふたりの好みに合いそうな動画を見つけると、ここにレシピになって届きます。</div>';
  bindOpen($('#view-home'));
}
function rcard(r, right = '', note = '') {
  const n = recipeCooks(r.id).length, st = wantAvg(r);
  // 知りたい順（時間が先）。点数を右に大きく出しているときは くり返さない
  const meta = [r.minutes ? durLabel(r.minutes * 60) : '', r.score != null && !right.includes('class="score"') ? `${r.score}点` : '', !n && st ? `食べたい★${Math.round(st)}` : '', n > 1 ? `${n}回作った` : '', r.creator].filter(Boolean).join(' · ');
  return `<button class="rcard" data-open="${r.id}">${thumb(r)}<div class="info"><div class="name">${r.hall_at ? '<i class="ti ti-crown" style="color:var(--gold)"></i> ' : ''}${esc(r.title)}</div><div class="meta">${esc(meta)}</div>${note ? `<div class="note">${esc(note)}</div>` : ''}</div>${right}</button>`;
}
// スマホでは「家にあるもの」を1行にたたむ（開いたままにしたら次も開いておく）
function setPantryOpen(on) { $('#pantryCard').classList.toggle('open', on); $('#pantryToggle').setAttribute('aria-expanded', on); }
$('#pantryToggle').onclick = () => { const on = !$('#pantryCard').classList.contains('open'); setPantryOpen(on); try { localStorage.setItem('recipe-pantry-open', on ? '1' : ''); } catch { /* 保存できなくても動く */ } };
try { setPantryOpen(!!localStorage.getItem('recipe-pantry-open')); } catch { /* なし */ }
function bindOpen(root) { $$('[data-open]', root).forEach((b) => b.onclick = () => openRecipe(b.dataset.open)); }

$('#pantryForm').addEventListener('submit', (e) => { e.preventDefault(); addPantry($('#pantryInput').value); $('#pantryInput').value = ''; });
const addPantry = (text) => addPantryNames(String(text).split(/[、,，\s　]+/));
async function addPantryNames(list) {
  const names = uniq(list.map((s) => String(s).trim()).filter(Boolean))
    .filter((n) => !S.pantry.some((p) => nk(p.name) === nk(n)));
  if (!names.length) return true;
  const { data, error } = await sb.from('pantry').upsert(names.map((name) => ({ name })), { onConflict: 'name', ignoreDuplicates: true }).select();
  if (error) { toast('追加できませんでした：' + error.message); return false; }
  S.pantry.push(...data); renderHome(); if (S.sheetCtx?.type === 'recipe') renderAll();
  return true;
}
function removePantry(id) {
  const p = S.pantry.find((x) => x.id === id); if (!p) return;
  S.pantry = S.pantry.filter((x) => x.id !== id); renderHome();
  toast(`「${p.name}」を外しました`, '元に戻す', () => { S.pantry.push(p); renderHome(); }, 3500,
    () => sb.from('pantry').delete().eq('id', id).then(({ error }) => error && console.error(error)));
}

/* ---------- 買い物リスト（ふたりで共有） ---------- */
$('#shopOpen').addEventListener('click', openShop);
async function addShop(items, recipeId = null) {
  const add = [], merge = [];
  for (const it of items) {
    const name = String(it.name || '').trim(), qty = String(it.qty || '').trim(); if (!name) continue;
    const same = S.shop.find((x) => !x.done && nk(x.name) === nk(name));
    if (!same) add.push({ name, qty: qty || null, recipe_id: recipeId });
    else if (qty && !(recipeId && same.recipe_id === recipeId)) merge.push([same, [same.qty, qty].filter(Boolean).join('＋')]);   // 同じレシピから2回入れても増やさない
  }
  try {
    if (add.length) { const { data, error } = await sb.from('shopping').insert(add).select(); if (error) throw error; S.shop.push(...data); }
    for (const [x, qty] of merge) { const { error } = await sb.from('shopping').update({ qty }).eq('id', x.id); if (error) throw error; x.qty = qty; }
  } catch (e) { toast('リストに入れられませんでした：' + e.message, null, null, 5000); return false; }
  renderHome(); renderShop();
  return true;
}
function openShop() {
  openSheet(`<div class="sheet-title"><h2>買い物リスト</h2>${closeBtn}</div>
    <form class="pantry-add" id="shopForm" style="margin-top:0"><input id="shopInput" placeholder="買うもの（例：牛乳 食パン）" enterkeyhint="done" aria-label="買うものを追加"><button class="btn primary sm" type="submit" aria-label="追加"><i class="ti ti-plus"></i></button></form>
    <div id="shopList"></div>`, { type: 'shop' });
  $('#shopForm').onsubmit = (e) => { e.preventDefault(); const v = $('#shopInput').value; $('#shopInput').value = ''; addShop(v.split(/[、,，\s　]+/).map((name) => ({ name }))); };
  renderShop();
}
function renderShop() {
  const el = $('#shopList'); if (!el || S.sheetCtx?.type !== 'shop') return;
  const list = [...S.shop].sort((a, b) => a.done - b.done), done = list.filter((x) => x.done);
  el.innerHTML = list.length ? `
    <div class="ing shop">${list.map((x) => { const r = x.recipe_id && recipeById(x.recipe_id); return `<div class="ing-row${x.done ? ' done' : ''}"><button class="shop-check" data-shop="${x.id}" aria-pressed="${x.done}"><span class="mark ${x.done ? 'have' : 'stap'}"><i class="ti ti-${x.done ? 'check' : 'circle'}"></i></span><span class="nm">${esc(x.name)}${r ? `<span class="from">${esc(r.title)}</span>` : ''}</span><span class="qty">${esc(x.qty || '')}</span></button><button class="icon-btn" data-shoprm="${x.id}" aria-label="${esc(x.name)}をリストから外す"><i class="ti ti-x"></i></button></div>`; }).join('')}</div>
    ${done.length ? `<button class="btn primary block" id="shopMove" style="margin-top:14px"><i class="ti ti-fridge"></i>買った${done.length}つを「家にあるもの」へ</button><p class="hint" style="margin:6px 0 0">リストから消えて、家にあるものに入ります（調味料は消えるだけです）。</p>` : ''}
    <button class="btn ghost block" id="shopCopy" style="margin-top:8px"><i class="ti ti-copy"></i>文字でコピー</button>`
    : '<div class="empty"><i class="ti ti-shopping-cart"></i>レシピの画面の「買い物リストに入れる」で、足りない材料をまとめて入れられます。</div>';
  $$('[data-shop]', el).forEach((b) => b.onclick = async () => {
    const x = S.shop.find((y) => y.id === b.dataset.shop); if (!x) return;
    x.done = !x.done; renderShop(); renderHome();
    const { error } = await sb.from('shopping').update({ done: x.done }).eq('id', x.id);
    if (error) { x.done = !x.done; renderShop(); renderHome(); toast('保存できませんでした：' + error.message); }
  });
  $$('[data-shoprm]', el).forEach((b) => b.onclick = async () => {
    const { error } = await sb.from('shopping').delete().eq('id', b.dataset.shoprm);
    if (error) { toast('消せませんでした：' + error.message); return; }
    S.shop = S.shop.filter((y) => y.id !== b.dataset.shoprm); renderShop(); renderHome();
  });
  if ($('#shopMove')) $('#shopMove').onclick = async (e) => {
    e.currentTarget.disabled = true;
    if (!await addPantryNames(done.filter((x) => !isStaple(x.name)).map((x) => x.name))) { renderShop(); return; }
    const ids = done.map((x) => x.id);
    const { error } = await sb.from('shopping').delete().in('id', ids);
    if (error) { renderShop(); toast('リストから消せませんでした：' + error.message); return; }
    S.shop = S.shop.filter((y) => !ids.includes(y.id)); renderAll(); toast('家にあるものに入れました');
  };
  if ($('#shopCopy')) $('#shopCopy').onclick = async () => {
    const t = S.shop.filter((x) => !x.done).map((x) => `${x.name} ${x.qty || ''}`.trim()).join('\n');
    try { await navigator.clipboard.writeText(t); toast('コピーしました'); } catch { toast(t, null, null, 6000); }
  };
}

// 冷蔵庫の写真から
$('#fridgeFile').addEventListener('change', async (e) => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  openSheet(loadingHtml('冷蔵庫を見ています', '写っている食材を読み取っています'), { type: 'fridge' });
  try {
    const { items } = await ai({ action: 'fridge', image: await fileForAI(file) });
    const fresh = items.filter((n) => !S.pantry.some((p) => nk(p.name) === nk(n)));
    if (!fresh.length) { closeSheet(); toast(items.length ? '写っていた食材はもう入っています' : '食材を読み取れませんでした'); return; }
    openSheet(`<div class="sheet-title"><h2>見つけた食材</h2>${closeBtn}</div>
      <p class="muted small">家にあるものに入れる食材を選んでください。</p>
      <div class="chips" id="frList">${fresh.map((n, i) => `<label class="pchip" style="padding-right:12px"><input type="checkbox" checked value="${esc(n)}" id="fr${i}"> ${esc(n)}</label>`).join('')}</div>
      <button class="btn primary block" id="frAdd" style="margin-top:16px"><i class="ti ti-plus"></i>家にあるものに入れる</button>`, { type: 'fridge' });
    $('#frAdd').onclick = async () => { await addPantry($$('#frList input:checked').map((x) => x.value).join(' ')); closeSheet(); toast('入れました'); };
  } catch (err) { closeSheet(); toast('読み取れませんでした：' + err.message, null, null, 5000); }
});

// 献立を決める：ヘルシー／ガッツリなどの方向と、昼に食べたもの・夜の予定から AI に考えてもらう
const FEELS = ['ヘルシー', 'ガッツリ', 'さっぱり', 'こってり', '野菜多め', '軽め', '時短'];
const PLANS = ['外食', '飲み会', '家で軽く', '家でしっかり', 'まだ決めてない'];
function mealNow() { const h = new Date().getHours(); return h < 10 ? '朝' : h < 15 ? '昼' : '夜'; }
// きょうの記録（家で作った・おみせ帖の外食）
function todayMeals() {
  const t = today(), out = [];
  for (const c of S.cooks) if (c.cooked_on === t && !S.hidden.has(c.id)) { const r = recipeById(c.recipe_id); if (r) out.push(r.title); }
  const pById = Object.fromEntries(S.places.map((p) => [p.id, p]));
  for (const v of S.visits) if (v.visited_on === t && pById[v.place_id]) { const p = pById[v.place_id]; out.push(p.name + ((v.dishes || []).length ? '（' + v.dishes.join('・') + '）' : p.genre ? '（' + p.genre + '）' : '')); }
  return out;
}
function renderDecide() {
  const m = mealNow(), ate = todayMeals();
  $('#decideHint').textContent = ate.length ? 'きょう：' + ate.join('、').slice(0, 24) : (m === '夜' ? '今夜のごはん' : m === '昼' ? 'お昼と夜' : 'きょうのごはん');
  $('#decideChips').innerHTML = FEELS.map((f) => `<button class="chip pick" data-feel="${f}">${f}</button>`).join('')
    + '<button class="chip pick more" data-feel=""><i class="ti ti-adjustments-horizontal"></i>ほかの条件で</button>';
  $$('[data-feel]', $('#decideChips')).forEach((b) => b.onclick = () => askIdeas({ feels: b.dataset.feel ? [b.dataset.feel] : [] }));
}

$('#askIdeas').addEventListener('click', () => askIdeas());
async function askIdeas(opt = {}) {
  if (typeof opt === 'string') opt = { note: opt };
  const st = { meal: mealNow() === '昼' ? '昼' : '夜', feels: new Set(opt.feels || []), plan: '' };
  const ate = todayMeals();
  const chip = (attr, v, on) => `<button class="chip pick${on ? ' on' : ''}" ${attr}="${esc(v)}">${esc(v)}</button>`;
  openSheet(`<div class="sheet-title"><h2>献立を決める</h2>${closeBtn}</div>
    <div class="seg" id="ideaMeal" style="margin-bottom:12px"><button data-v="昼">お昼ごはん</button><button data-v="夜">夜ごはん</button></div>
    <div class="field"><span>どんな感じ？（いくつでも）</span><div class="chips" id="ideaFeels">${FEELS.map((f) => chip('data-f', f, st.feels.has(f))).join('')}</div></div>
    <label class="field" id="ideaLunchF"><span>お昼に食べたもの</span><input id="ideaLunch" value="${esc(ate.join('、'))}" placeholder="例：ラーメン、コンビニのおにぎり"></label>
    <div class="field" id="ideaPlanF"><span>夜の予定</span><div class="chips" id="ideaPlans">${PLANS.map((p) => chip('data-p', p, false)).join('')}</div>
      <input id="ideaPlanText" placeholder="例：焼肉に行く、19時から飲み会" style="margin-top:8px"></div>
    <label class="field"><span>ほかに（なくても大丈夫）</span><input id="ideaMood" value="${esc(opt.note || '')}" placeholder="例：15分で、ひとちゃんは遅く帰る、昨日カレーだった" enterkeyhint="search"></label>
    <button class="btn primary block" id="ideaGo" style="margin-top:10px"><i class="ti ti-sparkles"></i>考えてもらう</button>
    <div id="ideaOut"></div>`, { type: 'ideas' });
  const sync = () => {
    $$('#ideaMeal button').forEach((x) => x.classList.toggle('on', x.dataset.v === st.meal));
    $('#ideaLunchF').hidden = st.meal !== '夜'; $('#ideaPlanF').hidden = st.meal !== '昼';
  };
  $$('#ideaMeal button').forEach((b) => b.onclick = () => { st.meal = b.dataset.v; sync(); });
  $$('#ideaFeels [data-f]').forEach((b) => b.onclick = () => { const f = b.dataset.f; st.feels.has(f) ? st.feels.delete(f) : st.feels.add(f); b.classList.toggle('on'); });
  $$('#ideaPlans [data-p]').forEach((b) => b.onclick = () => { st.plan = st.plan === b.dataset.p ? '' : b.dataset.p; $$('#ideaPlans [data-p]').forEach((x) => x.classList.toggle('on', x.dataset.p === st.plan)); });
  sync();
  const go = async () => {
    const parts = [st.meal + 'ごはんを決めたい'];
    if (st.feels.size) parts.push('方向：' + [...st.feels].join('・'));
    if (st.meal === '夜' && $('#ideaLunch').value.trim()) parts.push('お昼に食べたもの：' + $('#ideaLunch').value.trim() + '（夜はそれとかぶらず、バランスがとれるものに）');
    if (st.meal === '昼' && (st.plan || $('#ideaPlanText').value.trim())) parts.push('夜の予定：' + [st.plan, $('#ideaPlanText').value.trim()].filter(Boolean).join(' ') + '（お昼はそれをふまえて。夜が重いなら昼は軽め、夜が外食ならかぶらないジャンルに）');
    if (st.meal === '昼') parts.push('お昼なので手早く作れるもの、ひと皿で済むものを優先');
    if ($('#ideaMood').value.trim()) parts.push($('#ideaMood').value.trim());
    const m = parts.join('。');
    $('#ideaOut').innerHTML = '<div class="loading"><i class="ti ti-loader-2 spin"></i>保存したレシピと家にあるものから考えています</div>';
    try {
      const recipes = visibleRecipes().filter((r) => r.status !== 'inbox').slice(0, 120)
        .map((r) => ({ id: r.id, title: r.title, ing: (r.ingredients || []).filter((i) => !isStaple(i.name)).map((i) => i.name), score: r.score }));
      const res = await ai({ action: 'suggest', have: S.pantry.map((p) => p.name), recipes, mood: m });
      S.ideas = res.ideas;
      $('#ideaOut').innerHTML = `
        ${res.plan ? `<p class="idea-plan"><i class="ti ti-bulb"></i>${esc(res.plan)}</p>` : ''}
        ${res.picks.length ? `<div class="section-h">保存したレシピから</div><div class="stack">${res.picks.map((p) => { const r = recipeById(p.id); return r ? rcard(r, '') + `<p class="small muted" style="margin:-4px 6px 4px">${esc(p.why)}</p>` : ''; }).join('')}</div>` : ''}
        <div class="section-h">新しい案</div>
        <div class="stack">${res.ideas.map((x, i) => `<div class="card" style="padding:12px 14px">
          <b style="font-family:var(--head)">${esc(x.title)}</b> <span class="muted small">${x.minutes ? x.minutes + '分' : ''}</span>
          <p class="small muted" style="margin:2px 0 6px">${esc(x.why)}</p>
          <p class="small" style="margin:0 0 8px">${esc(x.ingredients.map((g) => g.name).join('、'))}</p>
          <div class="btn-pair"><button class="btn line sm" data-idea-see="${i}">くわしく見る</button><button class="btn soft sm" data-idea-save="${i}"><i class="ti ti-bookmark-plus"></i>作りたいに保存</button></div>
        </div>`).join('')}</div>`;
      bindOpen($('#ideaOut'));
      $$('[data-idea-save]').forEach((b) => b.onclick = async () => { b.disabled = true; await saveDraft({ ...S.ideas[b.dataset.ideaSave], source: 'ai' }); });
      $$('[data-idea-see]').forEach((b) => b.onclick = () => openEdit({ ...S.ideas[b.dataset.ideaSee], source: 'ai' }));
    } catch (err) { $('#ideaOut').innerHTML = `<p class="err">${esc(err.message)}</p>`; }
  };
  $('#ideaGo').onclick = go;
  $('#ideaMood').onkeydown = (e) => { if (isEnter(e)) { e.preventDefault(); go(); } };
  if (opt.feels?.length) go();
}

/* ---------- レシピ一覧 ---------- */
$('#q').addEventListener('input', (e) => { S.q = e.target.value.trim(); renderList(); });
$$('#listFilter button').forEach((b) => b.addEventListener('click', () => {
  S.listFilter = b.dataset.v; $$('#listFilter button').forEach((x) => x.classList.toggle('on', x === b)); renderList();
}));
const SORTS = [['new', '新しい順'], ['stars', '食べたい順'], ['score', '点数が高い順'], ['quick', '早く作れる順'], ['cooked', '最近作った順']];
function renderList() {
  const q = nk(S.q);
  let list = visibleRecipes().filter((r) => S.listFilter === 'all' ? r.status !== 'inbox' : r.status === S.listFilter);
  if (q) list = list.filter((r) => nk([r.title, r.creator, (r.tags || []).join(' '), (r.ingredients || []).map((i) => i.name).join(' '), r.memo].join(' ')).includes(q));
  const by = {
    new: (a, b) => b.created_at.localeCompare(a.created_at),
    score: (a, b) => (b.score ?? -1) - (a.score ?? -1),
    quick: (a, b) => (a.minutes ?? 999) - (b.minutes ?? 999),
    cooked: (a, b) => lastCooked(b.id).localeCompare(lastCooked(a.id)),
    stars: (a, b) => wantAvg(b) - wantAvg(a) || b.created_at.localeCompare(a.created_at),
  }[S.listSort];
  list.sort(by);
  // 「すべて」のときは 作った・作りたい を見出しで分ける（食べたい順なら 作りたいを先に）
  const made = ['作った料理', list.filter((r) => r.status === 'made')], want = ['作りたい料理', list.filter((r) => r.status === 'want')];
  const groups = (S.listSort === 'stars' ? [want, made] : [made, want]).concat([['おすすめ', list.filter((r) => r.status === 'inbox')]]).filter((g) => g[1].length);
  const picker = `<select id="listSort" aria-label="並び順">${SORTS.map(([v, t]) => `<option value="${v}"${v === S.listSort ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  $('#listBody').innerHTML = list.length ? groups.map(([name, rs], i) => `<div class="list-group"><h2>${name}<small>${rs.length}品</small></h2>${i ? '' : picker}</div>${rs.map((r) => rcard(r, r.score != null ? `<span class="score">${r.score}<small>点</small></span>` : '')).join('')}`).join('')
    : `<div class="empty" style="grid-column:1/-1"><i class="ti ti-book-2"></i>${S.q ? '見つかりませんでした' : 'まだありません'}</div>`;
  if ($('#listSort')) $('#listSort').onchange = (e) => { S.listSort = e.target.value; renderList(); };
  bindOpen($('#listBody'));
}

/* ---------- きろく（なにを食べたかカレンダー：家ごはん＋おみせ帖の外食） ---------- */
$$('#logTab button').forEach((b) => b.addEventListener('click', () => {
  S.logTab = b.dataset.v; $$('#logTab button').forEach((x) => x.classList.toggle('on', x === b)); renderLog();
}));
function renderLog() {
  $('#calBody').hidden = S.logTab !== 'cal'; $('#hallBody').hidden = S.logTab !== 'hall';
  if (S.logTab === 'cal') renderCal(); else renderHall();
}
function mealsByDay() {
  const m = {};
  const add = (d, x) => { if (!d) return; (m[d] = m[d] || []).push(x); }; // 日付なしの記録はカレンダーに出さない
  for (const c of S.cooks) {
    if (S.hidden.has(c.id)) continue;
    const r = recipeById(c.recipe_id); if (!r || S.hidden.has(r.id)) continue;
    const ph = cookPhotos(c.id)[0];
    add(c.cooked_on, { type: 'home', title: r.title, rid: r.id, score: c.score, photo: ph ? S.photoUrls[ph.path] : coverUrl(r) });
  }
  const pById = Object.fromEntries(S.places.map((p) => [p.id, p]));
  for (const v of S.visits) {
    const p = pById[v.place_id]; if (!p) continue;
    add(v.visited_on, { type: 'out', title: p.name, pid: p.id, sub: [p.genre, (v.dishes || []).join('・')].filter(Boolean).join(' · '), score: v.score, photo: p.photo_url || '' });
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
    const pic = list.find((x) => x.photo)?.photo;
    cells.push(`<button class="cal-cell${key === today() ? ' today' : ''}${key === S.calDay ? ' sel' : ''}" data-day="${key}" aria-label="${mo + 1}月${d}日 ${list.length ? list.map((x) => (x.type === 'home' ? '家 ' : '外食 ') + x.title).join('、') : 'きろくなし'}">
      <span class="d">${d}</span>${pic ? `<span class="pic" style="background-image:url('${esc(pic)}')"></span>` : ''}
      <span class="dots">${list.slice(0, 4).map((x) => `<i class="${x.type}"></i>`).join('')}</span></button>`);
  }
  const sel = S.calDay ? (meals[S.calDay] || []) : null;
  $('#calBody').innerHTML = `
    <div class="cal-head">
      <button class="icon-btn" id="calPrev" aria-label="前の月"><i class="ti ti-chevron-left"></i></button>
      <b>${y}年${mo + 1}月</b>
      <button class="icon-btn" id="calNext" aria-label="次の月"><i class="ti ti-chevron-right"></i></button>
      <span class="grow"></span>
      <span class="cal-legend"><span><i class="home"></i>家 ${home}</span><span><i class="out"></i>外食 ${out}</span></span>
    </div>
    <div class="cal-grid">${'日月火水木金土'.split('').map((w) => `<div class="cal-w">${w}</div>`).join('')}${cells.join('')}</div>
    ${sel ? `<div class="section-h">${fmtDate(S.calDay)}</div>
      <div class="stack">${sel.length ? sel.map((x) => x.type === 'home'
        ? `<button class="rcard" data-open="${x.rid}"><div class="thumb" ${x.photo ? `style="background-image:url('${esc(x.photo)}')"` : ''}>${x.photo ? '' : '<i class="ti ti-tools-kitchen-2"></i>'}</div><div class="info"><div class="name">${esc(x.title)}</div><div class="meta">家ごはん</div></div>${x.score != null ? `<span class="score">${x.score}<small>点</small></span>` : ''}</button>`
        : `<a class="rcard out" href="../?p=${encodeURIComponent(x.pid)}" style="text-decoration:none;color:inherit"><div class="thumb out" ${x.photo ? `style="background-image:url('${esc(x.photo)}')"` : ''}>${x.photo ? '' : '<i class="ti ti-building-store"></i>'}</div><div class="info"><div class="name">${esc(x.title)}</div><div class="meta">外食${x.sub ? ' · ' + esc(x.sub) : ''}（おみせ帖）</div></div>${x.score != null ? `<span class="score out">${x.score}<small>点</small></span>` : ''}</a>`).join('')
        : '<p class="muted small">この日のきろくはありません。家で作ったら、レシピの画面の「作った！」から残せます。</p>'}</div>` : ''}`;
  $('#calPrev').onclick = () => { S.calMonth = new Date(y, mo - 1, 1); S.calDay = null; renderCal(); };
  $('#calNext').onclick = () => { S.calMonth = new Date(y, mo + 1, 1); S.calDay = null; renderCal(); };
  $$('[data-day]', $('#calBody')).forEach((b) => b.onclick = () => { S.calDay = b.dataset.day; renderCal(); });
  bindOpen($('#calBody'));
}

/* ---------- 殿堂 ---------- */
function renderHall() {
  const all = visibleRecipes();
  const hall = all.filter((r) => r.hall_at).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const rank = all.filter((r) => r.score != null).sort((a, b) => b.score - a.score).slice(0, 30);
  $('#hallBody').innerHTML = `
    <div class="hall-head"><i class="ti ti-crown"></i><div><b style="font-family:var(--head)">${HALL_NAME}</b><div class="small muted">何度でも作りたい、うちの定番。レシピの画面から殿堂入りにできます。</div></div><b style="margin-left:auto;font-size:26px;font-family:var(--head)">${hall.length}</b></div>
    <div class="cards" style="padding:0">${hall.map((r) => rcard(r, `<span class="score">${r.score ?? ''}<small>${r.score != null ? '点' : ''}</small></span>`)).join('') || '<div class="empty" style="grid-column:1/-1">まだありません</div>'}</div>
    <div class="section-h">点数ランキング</div>
    <div class="cards" style="padding:0">${rank.map((r, i) => `<div class="rank"><span class="no">${i + 1}</span>${rcard(r, `<span class="score">${r.score}<small>点</small></span>`)}</div>`).join('') || '<div class="empty" style="grid-column:1/-1"><i class="ti ti-trophy"></i>作った記録に点数をつけると、ここに並びます。</div>'}</div>`;
  bindOpen($('#hallBody'));
}

/* ---------- レシピの詳細 ---------- */
function ingHtml(r, keys = pantryKeys()) {
  let grp = null;
  return (r.ingredients || []).map((i) => {
    const st = isStaple(i.name) ? 'stap' : hasIt(i.name, keys) ? 'have' : 'need';
    const head = i.group && i.group !== grp ? `<div class="ing-grp">${esc(i.group)}</div>` : '';
    grp = i.group || null;
    const icon = st === 'have' ? 'ti-check' : st === 'stap' ? 'ti-salt' : 'ti-plus';
    const label = st === 'have' ? '家にある' : st === 'stap' ? '調味料' : '買うもの';
    return `${head}<div class="ing-row"><span class="mark ${st}" title="${label}"><i class="ti ${icon}" aria-label="${label}"></i></span><span class="nm">${esc(i.name)}</span><span class="qty">${esc(i.qty)}</span></div>`;
  }).join('');
}
function openRecipe(id) {
  const r = recipeById(id); if (!r) return;
  const cooks = recipeCooks(id);
  const keys = pantryKeys();
  const q = scaled(r);
  const { main, missing } = matchRecipe(q, keys);
  const cover = coverUrl(r);
  const srcIcon = r.source === 'youtube' ? 'brand-youtube' : r.source === 'instagram' ? 'brand-instagram' : 'link';
  openSheet(`
    <div class="sheet-title"><span class="muted small">${r.status === 'inbox' ? 'おすすめ' : r.status === 'made' ? '作ったレシピ' : '作りたいレシピ'}</span><span class="row"><button class="icon-btn" id="dMore" aria-label="そのほかの操作" aria-haspopup="true" aria-expanded="false"><i class="ti ti-dots"></i></button>${closeBtn}</span>
      <div class="more-menu" id="dMenu" hidden>
        <button id="dEdit"><i class="ti ti-edit"></i>レシピをなおす</button>
        <button id="dCover"><i class="ti ti-photo-edit"></i>サムネを選ぶ</button>
        ${(r.steps || []).length ? `<button id="dDraw"><i class="ti ti-brush"></i>${stepImgs(r).some(Boolean) ? '絵を作り直す' : 'ChatGPTで絵を作る'}</button>` : ''}
        <button id="dDel" class="danger"><i class="ti ti-trash"></i>このレシピを消す</button>
      </div></div>
    <div class="d-cols"><div>
    <div class="hero" style="${cover ? `background-image:url('${esc(cover)}')` : ''}">${cover ? '' : '<i class="ti ti-bowl-chopsticks"></i>'}${recipePhotos(id).length ? `<span class="tag">写真 ${recipePhotos(id).length}枚</span>` : ''}</div>
    <div class="d-head">
      <div class="grow"><h2>${esc(r.title)}</h2>
        <div class="muted small">${esc([r.creator && `${r.creator}${r.source === 'youtube' ? '（YouTube）' : r.source === 'instagram' ? '（インスタ）' : ''}`, r.minutes && `${r.minutes}分`, r.servings].filter(Boolean).join(' · '))}</div></div>
      ${cooks.length || r.score != null ? `<button class="d-score" id="dScore">${r.score != null ? `<div class="score">${r.score}</div><div class="lbl">ふたりの点数</div>` : `<div class="score" style="font-size:22px;color:var(--muted)">－</div><div class="lbl">まだ点数なし</div>`}</button>` : ''}
    </div>
    <div class="d-meta d-badges">${badgesHtml(r)}</div>
    ${cooks.length ? '' : `<div class="want-stars" id="dStars">${starsHtml(r)}</div>`}
    ${r.why && r.status === 'inbox' ? `<div class="why-box"><i class="ti ti-sparkles"></i> ${esc(r.why)}</div>` : ''}
    ${r.source_url ? `<a class="btn line sm" href="${esc(r.source_url)}" target="_blank" rel="noopener"><i class="ti ti-${srcIcon}"></i>元の${r.source === 'youtube' ? '動画' : '投稿'}を見る</a>` : ''}
    <div class="section-h row between"><span class="row gap8">材料 ${servHtml(r)}</span>${main.length ? `<span class="small" style="color:var(--green-ink);font-weight:700">家にある ${main.length - missing.length} / ${main.length}</span>` : ''}</div>
    ${servNote(r)}
    <div class="ing">${ingHtml(q, keys) || '<p class="muted small">材料が入っていません</p>'}</div>
    ${missing.length ? `<button class="btn soft block" id="dShop" style="margin-top:8px"><i class="ti ti-shopping-cart"></i>足りない${missing.length}つを買い物リストに入れる</button>` : ''}
    </div><div>
    <div class="section-h row between"><span>作り方${stepServ(r, scaled(r), esc)}</span>${(r.steps || []).length && !stepImgs(r).some(Boolean) ? '<button class="btn soft sm" id="dDraw2"><i class="ti ti-brush"></i>絵を入れる</button>' : ''}</div>
    <ol class="steps" id="dSteps">${stepsHtml(r)}</ol>
    ${r.tips ? `<div class="tips"><b>コツ</b> ${esc(r.tips)}</div>` : ''}
    ${r.memo ? `<div class="section-h">メモ</div><div class="cookrec" style="white-space:pre-wrap">${esc(r.memo)}</div>` : ''}
    ${r.status !== 'inbox' && (r.steps || []).length ? '<div class="btn-pair" style="margin-top:14px"><button class="btn line" id="dPair"><i class="ti ti-tools-kitchen-2"></i>合うものを聞く</button><button class="btn line" id="dArr"><i class="ti ti-wand"></i>アレンジする</button></div>' : ''}
    ${r.status === 'inbox' ? `<div class="btn-pair" style="margin-top:16px"><button class="btn line" id="dSkip">見送る</button><button class="btn primary" id="dWant"><i class="ti ti-bookmark-plus"></i>作りたいに入れる</button></div>` : `
    <div class="section-h">作った記録</div>
    ${cooks.map((c) => `<div class="cookrec">
        <div class="row between"><b>${c.cooked_on ? fmtDate(c.cooked_on) : '日付なし'}</b><span class="row gap8">${c.score != null ? `<b style="color:var(--green)">${c.score}点</b>` : ''}<button class="icon-btn" data-editcook="${c.id}" aria-label="この記録をなおす" style="width:36px;height:36px;font-size:18px"><i class="ti ti-pencil"></i></button></span></div>
        ${c.arrange ? `<div class="small muted">変えたところ：${esc(c.arrange)}</div>` : ''}
        ${c.comment ? `<div style="margin-top:2px">${esc(c.comment)}</div>` : ''}
        ${cookPhotos(c.id).length ? `<div class="photos">${cookPhotos(c.id).map((p) => `<img src="${esc(S.photoUrls[p.path] || '')}" alt="" loading="lazy">`).join('')}</div>` : ''}
        <div class="small muted" style="margin-top:4px">${esc(personName(c.created_by))}</div>
      </div>`).join('') || '<p class="muted small">まだありません。作ったら「作った！」から写真と感想を残してください。</p>'}`}
    ${r.status !== 'inbox' ? `<div class="more-row"><button class="btn line sm tog again${r.again ? ' on' : ''}" id="dAgain" aria-pressed="${!!r.again}"><i class="ti ti-repeat"></i><span>${r.again ? 'また作りたい！' : 'また作りたい'}</span></button>
      <button class="btn line sm tog hall${r.hall_at ? ' on' : ''}" id="dHall" aria-pressed="${!!r.hall_at}"><i class="ti ti-crown"></i><span>${r.hall_at ? '殿堂入り中' : '殿堂入りにする'}</span></button></div>` : ''}
    </div></div>
    <div class="d-actions${cooks.length ? '' : ' first'}">
      <button class="btn ${cooks.length ? 'soft' : 'primary'}" id="dCook"><i class="ti ti-chef-hat"></i>作る</button>
      <button class="btn ${cooks.length ? 'primary' : 'soft'}" id="dMade"><i class="ti ti-check"></i>作った！</button>
    </div>`, { type: 'recipe', id });

  if ($('#dScore')) $('#dScore').onclick = () => { const c = cooks.find((x) => x.score != null) || cooks[0]; c ? editCook(c) : openCookForm(id); };
  $('#dCook').onclick = () => openCook(id);
  $('#dMade').onclick = () => openCookForm(id);
  const menu = (on) => { const m = $('#dMenu'); if (!m) return; m.hidden = !on; $('#dMore').setAttribute('aria-expanded', on); };
  $('#dMore').onclick = (e) => { e.stopPropagation(); menu($('#dMenu').hidden); };
  $('#sheetBody').onclick = () => menu(false);   // どこを押しても閉じる
  $('#dEdit').onclick = () => openEdit(r, id);
  $('#dDel').onclick = () => deleteRecipe(r);
  if ($('#dShop')) $('#dShop').onclick = async (e) => { const b = e.currentTarget; b.disabled = true; if (await addShop(missing, id)) toast('買い物リストに入れました', 'リストを見る', openShop, 5000); b.disabled = false; };
  bindServ($('#sheetBody'), r, () => { const st = $('#sheetBody').scrollTop; openRecipe(id); $('#sheetBody').scrollTop = st; });
  if ($('#dWant')) $('#dWant').onclick = () => setRecipe(id, { status: 'want', found_by: S.user.id }, '作りたいに入れました');
  if ($('#dSkip')) $('#dSkip').onclick = async () => { await setRecipe(id, { status: 'skipped' }, '見送りました'); closeSheet(); };
  // 押したらその場でボタンの色と文字を変える（あとから保存）
  const flip = (btn, on, onText, offText) => { btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on); btn.querySelector('span').textContent = on ? onText : offText; btn.classList.remove('pop'); void btn.offsetWidth; if (on) btn.classList.add('pop'); };
  const refreshBadge = () => { const t = $('#sheet .d-badges'); if (t) t.innerHTML = badgesHtml(recipeById(id)); };
  if ($('#dAgain')) $('#dAgain').onclick = async (e) => { const b = e.currentTarget, on = !recipeById(id).again; flip(b, on, 'また作りたい！', 'また作りたい'); await setRecipe(id, { again: on }, on ? '「また作りたい」に入れました' : '「また作りたい」を外しました'); refreshBadge(); };
  if ($('#dArr')) $('#dArr').onclick = () => openArrange(r);
  if ($('#dPair')) $('#dPair').onclick = () => openPair(r);
  if ($('#dDraw')) $('#dDraw').onclick = () => gptArt(r);
  if ($('#dDraw2')) $('#dDraw2').onclick = () => gptArt(r);
  bindStars(r);
  if ($('#dCover')) $('#dCover').onclick = () => pickCover(r);
  S.openId = id;
  $$('[data-vt]', $('#sheetBody')).forEach((b) => b.onclick = () => playVideo(r.video_id, Number(b.dataset.vt)));
  if ($('#dHall')) $('#dHall').onclick = async (e) => { const b = e.currentTarget, on = !recipeById(id).hall_at; flip(b, on, '殿堂入り中', '殿堂入りにする'); await setRecipe(id, { hall_at: on ? new Date().toISOString() : null }, on ? `${HALL_NAME}に入りました` : '殿堂から外しました'); refreshBadge(); };
  $$('[data-editcook]').forEach((b) => b.onclick = () => editCook(S.cooks.find((c) => c.id === b.dataset.editcook)));
}
/* ---------- 手順の絵と動画の場面 ---------- */
// YouTube アプリに移らず、アプリの中の小窓で その場面から再生する
function playVideo(id, t) {
  closeVideo();
  const d = document.createElement('div');
  d.id = 'vidPop'; d.className = 'vid-pop';
  d.innerHTML = `<div class="vid-box"><button class="icon-btn vid-x" aria-label="動画を閉じる"><i class="ti ti-x"></i></button>
    <div class="cook-video" style="max-height:none;margin:0"><iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}?start=${t | 0}&autoplay=1&playsinline=1&rel=0" title="動画" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div></div>`;
  d.onclick = (e) => { if (e.target === d || e.target.closest('.vid-x')) closeVideo(); };
  document.body.appendChild(d);
}
function closeVideo() { const d = $('#vidPop'); if (d) d.remove(); }
// どちらも 手順の中身のハッシュ h と一緒に保存し、手順を書き換えたら使わない
function stepsKey(r) { return yomiHash((r.steps || []).map(String)); }
function stepImgs(r) { const x = r.step_images; return x && x.h === stepsKey(r) ? x.p || [] : []; }
function stepImgUrl(r, i) { const p = stepImgs(r)[i]; return p ? S.photoUrls[p] || '' : ''; }
// v2 = 場面の探し方を見直したあとの位置（それより前のものは探し直す）
function stepTime(r, i) { const x = r.step_times; if (!r.video_id || !x || x.h !== stepsKey(r) || !(x.v >= 2)) return null; const t = x.t?.[i]; return Number.isFinite(t) ? t : null; }
// 場面がまだ見つかっていないときの だいたいの位置（取り込んだときの目安 → なければ動画のはじめ）
function roughTime(r, i) { const x = r.step_times, t = x && x.h === stepsKey(r) ? x.t?.[i] : null; return Number.isFinite(t) ? t : 0; }
function stepsHtml(r) {
  const q = scaled(r), am = stepAmounts(q);
  return (r.steps || []).map((s, i) => {
    const img = stepImgUrl(r, i), t = stepTime(r, i);
    return `<li>${img ? `<img class="step-img" src="${esc(img)}" alt="" loading="lazy">` : ''}<div>${stepWithAmounts(q.steps[i], am[i], esc)}${t != null ? ` <button class="step-vid" data-vt="${t}"><i class="ti ti-player-play"></i>${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}</button>` : ''}</div></li>`;
  }).join('') || '<p class="muted small">手順が入っていません</p>';
}
// YouTube のレシピで 動画の場面がまだなければ AI に探してもらう（1レシピ1回）
const timesBusy = new Map();   // 同じレシピを二重に探さない
function loadTimes(r) {
  if (!r.video_id || r.source !== 'youtube' || stepTime(r, 0) != null) return Promise.resolve();
  if (!timesBusy.has(r.id)) timesBusy.set(r.id, findTimes(r).finally(() => timesBusy.delete(r.id)));
  return timesBusy.get(r.id);
}
async function findTimes(r) {
  try {
    const res = await ai({ action: 'times', video_id: r.video_id, steps: r.steps });
    if (!res.h || res.h !== stepsKey(r)) return;
    r.step_times = { h: res.h, t: res.t, v: 2 };
    await sb.from('recipes').update({ step_times: r.step_times }).eq('id', r.id);
    if (K.r === r) renderCook();
    if ($('#dSteps') && S.openId === r.id) $('#dSteps').innerHTML = stepsHtml(r);
  } catch (e) { console.warn('times', e); }
}
// 手順の絵を AI に描いてもらう（1枚ずつ。途中で閉じても描けた分は残る）
const ART = { soft: 'やわらか手描き', watercolor: '水彩の絵本', line: '線画＋淡い色', photo: '写真風' };
function drawLabel(r) { return `<i class="ti ti-brush"></i>${stepImgs(r).some(Boolean) ? '絵を描き直す' : '手順の絵を描いてもらう'}`; }
function setDrawBtn(r, html, busy) { const b = $('#dDraw'); if (b && S.openId === r.id) { b.innerHTML = html; b.disabled = !!busy; } }
async function drawSteps(r) {
  const steps = r.steps || [], h = stepsKey(r);
  const redo = stepImgs(r).some(Boolean);
  if (redo && !confirm('いまの絵を描き直しますか？')) return;
  let style = localStorage.getItem('recipe-art') || (localStorage.getItem('recipe-art-pick') ? '' : 'soft');
  const paths = redo ? [] : [...stepImgs(r)];
  if (!style) {                       // はじめてのときは 絵のトーンを見比べて選ぶ
    const pick = await chooseArt(r);
    if (!pick) return;
    style = pick.style; paths[0] = pick.path; localStorage.removeItem('recipe-art-pick');
    r.step_images = { h, p: paths, style };
    await sb.from('recipes').update({ step_images: r.step_images }).eq('id', r.id);
    openRecipe(r.id);
  }
  try {
    for (let i = 0; i < steps.length; i++) {
      if (paths[i]) continue;
      setDrawBtn(r, `<i class="ti ti-loader-2 spin"></i>絵を描いています ${i + 1} / ${steps.length}`, true);
      const res = await ai({ action: 'stepimg', recipe_id: r.id, i, step: steps[i], title: r.title, ingredients: (r.ingredients || []).map((x) => x.name), style });
      if (res.error) { toast(res.error, null, null, 6000); break; }
      paths[i] = res.path;
      r.step_images = { h, p: paths, style };
      await sb.from('recipes').update({ step_images: r.step_images }).eq('id', r.id);
      await signPhotos();
      if ($('#dSteps') && S.openId === r.id) $('#dSteps').innerHTML = stepsHtml(r);
    }
  } catch (e) { toast('絵を描けませんでした：' + e.message, null, null, 5000); }
  setDrawBtn(r, drawLabel(r), false);
}
// 1つめの手順を 4つのトーンで描いて見比べる
function chooseArt(r) {
  return new Promise((resolve) => {
    const keys = Object.keys(ART);
    openSheet(`<div class="sheet-title"><h2>絵のトーンを選ぶ</h2>${closeBtn}</div>
      <p class="muted small" style="margin:0 0 10px">1つめの手順を4つのトーンで描いています（30秒ほど）。気に入ったものを押すと、そのトーンで残りの手順も描きます。あとから設定で選び直せます。</p>
      <div class="art-grid">${keys.map((k) => `<button class="art-opt" data-art="${k}" disabled><div class="ph"><i class="ti ti-loader-2 spin"></i></div><b>${ART[k]}</b></button>`).join('')}</div>`, { type: 'art', onClose: () => resolve(null) });
    const got = {};
    keys.forEach(async (k) => {
      const box = $(`[data-art="${k}"]`);
      try {
        const res = await ai({ action: 'stepimg', recipe_id: r.id, i: 0, step: r.steps[0], title: r.title, ingredients: (r.ingredients || []).map((x) => x.name), style: k });
        if (!box) return;
        if (res.error) { box.querySelector('.ph').innerHTML = `<span class="small muted">${esc(res.error)}</span>`; return; }
        got[k] = res.path; S.photos.push({ path: res.path, _tmp: true });
        await signPhotos(); S.photos = S.photos.filter((x) => !x._tmp);
        box.querySelector('.ph').innerHTML = `<img src="${esc(S.photoUrls[res.path])}" alt="${ART[k]}">`;
        box.disabled = false;
        box.onclick = () => { localStorage.setItem('recipe-art', k); resolve({ style: k, path: got[k] }); };
      } catch (e) { if (box) box.querySelector('.ph').innerHTML = `<span class="small muted">${esc(e.message)}</span>`; }
    });
  });
}
/* ---------- ChatGPT で手順の絵を作る ----------
   1) 手順を「コマ割りの1枚絵」にしてもらうプロンプトを作る → コピーして ChatGPT を開く
   2) できた絵をアプリに入れる → コマに切り分けて、手順ごとに保存する */
// 動画と同じ 16:9 にそろえる。いつも2列で、段の数は手順の数しだい（コマが横長になりやすい形）
// mode: 'all' = 手順の絵＋最後のコマに完成した料理（サムネ用）、'steps' = 手順の絵だけ、'cover' = サムネだけ（完成した料理の絵1枚）
function gptGrid(n, withCover = true) { const k = n + (withCover ? 1 : 0), r = Math.max(1, Math.ceil(k / 2)); return { c: 2, r, size: r <= 3 ? '横長（3:2）' : '縦長（2:3）' }; }
const GPT_STYLE = [
  '・絵柄：淡い水彩のやわらかいイラスト。クリーム色の背景に、緑とはちみつ色をアクセントに。',
  '・人や手は描かない。文字・数字・ロゴ・吹き出しは入れない。',
];
function gptPrompt(r, mode) {
  const ing = `材料：${(r.ingredients || []).map((i) => i.name).join('、')}`;
  if (mode === 'cover') return [
    `家庭料理「${r.title}」の、できあがった一皿のイラストを1枚描いてください。`,
    '・画像は横長（16:9）。料理を器に盛りつけて、ななめ上から見た構図。料理が画面の横幅の7〜8割を占めるくらい大きく。',
    '・おいしそうに、湯気やつやも少し。食卓の小物は控えめに。上下のはしは少し切れても困らない構図にする。',
    ...GPT_STYLE, '', ing,
  ].join('\n');
  const steps = (r.steps || []).slice(0, 11), wc = mode !== 'steps', g = gptGrid(steps.length, wc), last = steps.length + 1;
  return [
    `家庭料理「${r.title}」の作り方を、1枚の画像にコマ割りで描いてください。`,
    `・横${g.c}列 × 縦${g.r}段の、同じ大きさのコマに分ける（全部で${g.c * g.r}コマ）。画像は${g.size}。`,
    `・左上から右へ、段が終わったら次の段へ、の順で 手順1、手順2… を1コマずつ描く。${wc ? `${last}コマ目は「できあがった料理を器に盛りつけた絵」（一覧のサムネに使うので、いちばんおいしそうに大きく）。` : ''}${g.c * g.r > (wc ? last : last - 1) ? '残りのコマは白紙でよい。' : ''}`,
    '・コマの間は細い白い余白で区切る。枠線は入れない。',
    '・主役（まな板・鍋・ボウル・器など）は大きく、コマの横幅の8割くらいを使う。余白は少なめに。',
    '・あとで各コマを横長（16:9）に切り抜くので、コマの上下のはし1割くらいは切れても困らない構図にする。',
    ...GPT_STYLE,
    '・全部のコマで同じ絵柄・同じ台所・同じ道具。道具と食材だけで動作をあらわす（包丁が食材に入っている、菜箸が鍋の中にある、ボウルからたれがかかっている、など）。',
    '・ななめ上から見た構図で、いまの動作に使う食材と道具だけを描く。関係ない小物は置かない。',
    '', ing,
    ...steps.map((s, i) => `手順${i + 1}：${s}`),
    ...(wc ? [`${last}コマ目：できあがり`] : []),
  ].join('\n');
}
function gptArt(r, mode) {
  mode = mode || ((r.steps || []).length ? 'all' : 'cover');
  const p = gptPrompt(r, mode), g = mode === 'cover' ? { c: 1, r: 1 } : gptGrid(Math.min(11, (r.steps || []).length), mode === 'all');
  const vid = r.source === 'youtube' && r.video_id ? r.video_id : '';
  openSheet(`<div class="sheet-title"><h2>ChatGPTで絵を作る</h2>${closeBtn}</div>
    ${vid ? `<div class="section-h" style="margin-top:0">まず動画からサムネ案</div><p class="hint" style="margin-top:0">気に入ったものがあれば押すとサムネになり、絵は手順の分だけ頼みます。なければ絵で描いてもらいましょう。</p>
      <div class="cover-grid three" id="gFrames"><p class="small muted"><i class="ti ti-loader-2 spin"></i> 動画の場面を探しています</p></div>` : ''}
    ${(r.steps || []).length ? `<div class="section-h">ChatGPTに頼む絵</div><div class="seg" style="margin-bottom:12px"><button data-gm="all" class="${mode === 'all' ? 'on' : ''}">手順＋サムネ</button><button data-gm="steps" class="${mode === 'steps' ? 'on' : ''}">手順だけ</button><button data-gm="cover" class="${mode === 'cover' ? 'on' : ''}">サムネだけ</button></div>` : ''}
    <ol class="small" style="margin:0 0 12px;padding-left:1.3em;line-height:1.9">
      <li>「ChatGPTを開く」を押す（頼む文は入力済み。入っていなければ貼り付け）</li>
      <li>そのまま送る（${mode === 'cover' ? 'できあがりの絵が1枚できます' : `${g.c}列×${g.r}段のコマ割りの絵が1枚できます${mode === 'all' ? '。最後のコマがサムネになります' : ''}`}）</li>
      <li>できた絵を長押しして「写真に保存」</li>
      <li>ここに戻って「絵を入れる」で、その絵を選ぶ</li>
    </ol>
    <div class="btn-pair"><a class="btn primary" id="gCopy" href="https://chatgpt.com/?q=${encodeURIComponent(p)}" target="_blank" rel="noopener"><i class="ti ti-brand-openai"></i>ChatGPTを開く</a>
      <label class="btn soft"><i class="ti ti-photo-plus"></i>絵を入れる<input type="file" accept="image/*" id="gFile" hidden></label></div>
    <details style="margin-top:12px"><summary class="small muted">プロンプトを見る</summary><pre class="gpt-prompt">${esc(p)}</pre></details>
    <div id="gOut"></div>`, { type: 'gpt' });
  $$('[data-gm]').forEach((b) => b.onclick = () => gptArt(r, b.dataset.gm));
  // ふつうのリンクとして開く（iPhone は ChatGPT アプリが入っていれば アプリで開く）。念のため頼む文もコピーしておく
  $('#gCopy').onclick = () => { navigator.clipboard?.writeText(p).catch(() => {}); };
  $('#gFile').onchange = (e) => { const file = e.target.files[0]; if (file) cutPanels(r, file, g, mode); };
  // 動画の場面（＋元のサムネ）を並べて、気に入れば それをサムネにして 手順の絵だけ頼む形に切り替える
  if (vid) ytFrames(vid).then((fr) => {
    const box = $('#gFrames'); if (!box) return;
    const opts = [...fr.map((k, i) => ['yt:' + k, ytFrame(vid, k), `動画の場面${i + 1}`]), ...(thumbUrl(r) ? [['video', thumbUrl(r), '元の動画']] : [])];
    box.innerHTML = opts.map(([k, u, l]) => `<button class="cover-opt${r.cover === k ? ' on' : ''}" data-fr="${esc(k)}"><img src="${esc(u)}" alt=""><span>${esc(l)}</span></button>`).join('') || '<p class="small muted">動画の場面が見つかりませんでした</p>';
    $$('[data-fr]', box).forEach((b) => b.onclick = async () => {
      const { error } = await sb.from('recipes').update({ cover: b.dataset.fr }).eq('id', r.id);
      if (error) { toast('保存できませんでした：' + error.message); return; }
      r.cover = b.dataset.fr; renderAll(); toast('サムネにしました');
      if ((r.steps || []).length && mode !== 'steps') gptArt(r, 'steps'); else $$('[data-fr]', box).forEach((x) => x.classList.toggle('on', x === b));
    });
  });
}
// コマ割りの絵を切り分けて、手順とサムネに当てる（列・段がずれていたら選び直せる）
async function cutPanels(r, file, g0, mode) {
  const url = URL.createObjectURL(file);
  const img = new Image(); img.src = url; await img.decode();
  const n = mode === 'cover' ? 0 : Math.min(11, (r.steps || []).length), wantCover = mode !== 'steps';
  let g = { c: g0.c, r: g0.r };
  const cell = (k) => {
    const W = img.naturalWidth, H = img.naturalHeight, cw = W / g.c, ch = H / g.r, pad = g.c * g.r > 1 ? 0.035 : 0;
    const x = (k % g.c) * cw, y = Math.floor(k / g.c) * ch;
    // 余白をのぞいたコマの中から、真ん中を 16:9 で切り出す（動画と同じ形）
    let sx = x + cw * pad, sy = y + ch * pad, sw = cw * (1 - pad * 2), sh = ch * (1 - pad * 2);
    if (sw / sh > 16 / 9) { const w = sh * 16 / 9; sx += (sw - w) / 2; sw = w; } else { const h = sw * 9 / 16; sy += (sh - h) / 2; sh = h; }
    const cv = document.createElement('canvas'); cv.width = 960; cv.height = 540;
    cv.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, 960, 540);
    return cv;
  };
  const show = () => {
    const cvs = []; for (let k = 0; k < n && k < g.c * g.r; k++) cvs.push(cell(k));
    const cover = wantCover && n < g.c * g.r ? cell(n) : null;
    $('#gOut').innerHTML = `<div class="section-h">${n ? '手順とサムネに当てはめるとこうなります' : 'サムネはこうなります'}</div>
      ${n ? `<div class="row gap8 wrap small" style="margin-bottom:8px">列 <select id="gC">${[1, 2, 3, 4].map((v) => `<option${v === g.c ? ' selected' : ''}>${v}</option>`).join('')}</select>
        段 <select id="gR">${[1, 2, 3, 4, 5, 6].map((v) => `<option${v === g.r ? ' selected' : ''}>${v}</option>`).join('')}</select><span class="muted">ずれていたら直してください</span></div>` : ''}
      <div class="gpt-panels">${cvs.map((c, i) => `<figure><img src="${c.toDataURL('image/jpeg', 0.7)}" alt=""><figcaption>手順${i + 1}</figcaption></figure>`).join('')}
        ${cover ? `<figure><img src="${cover.toDataURL('image/jpeg', 0.7)}" alt=""><figcaption><b>サムネ</b></figcaption></figure>` : ''}</div>
      <button class="btn primary block" id="gSave" style="margin-top:12px"><i class="ti ti-check"></i>この絵を入れる</button>`;
    if ($('#gC')) $('#gC').onchange = (e) => { g.c = Number(e.target.value); show(); };
    if ($('#gR')) $('#gR').onchange = (e) => { g.r = Number(e.target.value); show(); };
    $('#gSave').onclick = async () => {
      const btn = $('#gSave'); btn.disabled = true; btn.innerHTML = '<i class="ti ti-loader-2 spin"></i>保存しています';
      try {
        const stamp = Date.now();
        const put = async (cv, name) => {
          const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.85));
          const path = `recipes/${r.id}/steps/${stamp}-${name}-gpt.jpg`;
          const up = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' });
          if (up.error) throw up.error;
          return path;
        };
        const patch = {};
        if (cvs.length) { const paths = []; for (let i = 0; i < cvs.length; i++) paths.push(await put(cvs[i], i)); patch.step_images = { h: stepsKey(r), p: paths, style: 'chatgpt' }; }
        if (cover) { patch.art_cover = await put(cover, 'cover'); if (r.cover && r.cover !== 'art' && !recipePhotos(r.id).some((p) => p.path === r.cover)) patch.cover = 'art'; }
        const { error } = await sb.from('recipes').update(patch).eq('id', r.id);
        if (error) throw error;
        Object.assign(r, patch);
        await signPhotos(); URL.revokeObjectURL(url);
        renderAll(); openRecipe(r.id); toast(cvs.length ? (cover ? '手順の絵とサムネを入れました' : '手順の絵を入れました') : 'サムネを入れました');
      } catch (e) { btn.disabled = false; btn.textContent = 'この絵を入れる'; toast('保存できませんでした：' + e.message, null, null, 5000); }
    };
  };
  show();
}

// サムネを選ぶ：完成写真 / 絵・画像 / 動画の場面（YouTube が用意している 動画の1/4・半分・3/4 あたりの3コマ）/ 元の動画のサムネ
const ytFrame = (vid, k) => `https://i.ytimg.com/vi/${vid}/${k}.jpg`;
async function ytFrames(vid) {
  // 高画質（maxres1〜3）がない動画は hq1〜3 を使う
  const ok = (u) => new Promise((res) => { const i = new Image(); i.onload = () => res(i.naturalWidth > 200); i.onerror = () => res(false); i.src = u; });
  const out = [];
  for (const n of [1, 2, 3]) { if (await ok(ytFrame(vid, 'maxres' + n))) out.push('maxres' + n); else if (await ok(ytFrame(vid, 'hq' + n))) out.push('hq' + n); }
  return out;
}
async function pickCover(r) {
  const photos = recipePhotos(r.id).slice().reverse();
  const vid = r.source === 'youtube' && r.video_id ? r.video_id : '';
  const cur = r.cover || (photos[0] ? photos[0].path : r.art_cover ? 'art' : 'video');
  const opt = (key, url, label) => `<button class="cover-opt${key === cur ? ' on' : ''}" data-cover="${esc(key)}"><img src="${esc(url)}" alt="">${label ? `<span>${esc(label)}</span>` : ''}</button>`;
  const draw = (frames) => openSheet(`<div class="sheet-title"><h2>サムネを選ぶ</h2>${closeBtn}</div>
    <p class="hint" style="margin-top:0">一覧やカレンダーに出る写真です。選ばなければ、完成写真 → 絵・画像 → 動画のサムネ の順で使います。</p>
    <div class="cover-grid">${photos.map((p) => opt(p.path, S.photoUrls[p.path] || '', p.cook_id && S.cooks.find((c) => c.id === p.cook_id)?.cooked_on ? fmtDate(S.cooks.find((c) => c.id === p.cook_id).cooked_on) : '完成写真')).join('')}
      ${r.art_cover && S.photoUrls[r.art_cover] ? opt('art', S.photoUrls[r.art_cover], '絵・画像') : ''}
      ${(frames || []).map((k, i) => opt('yt:' + k, ytFrame(vid, k), `動画の場面${i + 1}`)).join('')}
      ${thumbUrl(r) ? opt('video', thumbUrl(r), r.source === 'youtube' ? '元の動画' : '元の画像') : ''}</div>
    ${vid && frames === null ? '<p class="small muted"><i class="ti ti-loader-2 spin"></i> 動画の場面を探しています</p>' : ''}
    <div class="btn-pair" style="margin-top:12px"><label class="btn line"><i class="ti ti-photo-plus"></i>画像を選ぶ<input type="file" accept="image/*" id="cvFile" hidden></label>
      <button class="btn line" id="cvArt"><i class="ti ti-brush"></i>ChatGPTで絵に</button></div>
    <p class="hint">動画の好きな場面をサムネにしたいときは、その場面でスクリーンショットを撮って「画像を選ぶ」から入れてください。</p>`, { type: 'cover' });
  const bind = () => {
    $('#cvArt').onclick = () => gptArt(r, 'cover');
    $('#cvFile').onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try {
        const { blob } = await compress(file, 1280, 0.85);
        const path = `recipes/${r.id}/steps/${Date.now()}-cover-pick.jpg`;
        const up = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' });
        if (up.error) throw up.error;
        const { error } = await sb.from('recipes').update({ art_cover: path, cover: 'art' }).eq('id', r.id);
        if (error) throw error;
        r.art_cover = path; r.cover = 'art'; await signPhotos(); renderAll(); openRecipe(r.id); toast('サムネを変えました');
      } catch (err) { toast('保存できませんでした：' + err.message, null, null, 5000); }
    };
    $$('[data-cover]').forEach((b) => b.onclick = async () => {
      const key = b.dataset.cover;
      const { error } = await sb.from('recipes').update({ cover: key }).eq('id', r.id);
      if (error) { toast('保存できませんでした：' + error.message); return; }
      r.cover = key; renderAll(); openRecipe(r.id); toast('サムネを変えました');
    });
  };
  draw(vid ? null : []); bind();
  if (vid) { const frames = await ytFrames(vid); if (S.sheetCtx?.type === 'cover') { draw(frames); bind(); } }
}
// 食べたいレベル：まだ作っていないレシピに ふたりで1つの星1〜5（どちらが押しても同じ星。同じ星をもう一度押すと消える）
// 保存は want_stars = { _: 星 }（前に ひとりずつ付けた星は平均して引き継ぐ）
function wantAvg(r) { const v = Object.values(r.want_stars || {}).map(Number).filter((n) => n > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; }
function starsHtml(r) {
  const cur = Math.round(wantAvg(r));
  return `<div class="ws-label">ふたりの食べたいレベル</div>
    <div class="ws-row" role="radiogroup" aria-label="食べたいレベル">${[1, 2, 3, 4, 5].map((n) => `<button class="ws-star${n <= cur ? ' on' : ''}" data-star="${n}" role="radio" aria-checked="${n === cur}" aria-label="星${n}"><i class="ti ti-star${n <= cur ? '-filled' : ''}"></i></button>`).join('')}
      <span class="ws-me">${cur ? ['', 'ちょっと', 'まあまあ', '食べたい', 'かなり食べたい', 'すごく食べたい！'][cur] : '星を押してね'}</span></div>`;
}
function bindStars(r) {
  $$('[data-star]', $('#dStars') || document.createElement('div')).forEach((b) => b.onclick = async () => {
    const n = Number(b.dataset.star), ws = Math.round(wantAvg(r)) === n ? {} : { _: n };
    r.want_stars = ws; $('#dStars').innerHTML = starsHtml(r); bindStars(r);
    const { error } = await sb.from('recipes').update({ want_stars: ws }).eq('id', r.id);
    if (error) toast('保存できませんでした：' + error.message); else renderAll();
  });
}
function badgesHtml(r) {
  const n = S.cooks.filter((c) => c.recipe_id === r.id && !S.hidden.has(c.id)).length;
  return [
    n ? `<span class="badge ok">作った ${n}回</span>` : '',
    r.hall_at ? `<span class="badge hall"><i class="ti ti-crown"></i>${HALL_NAME}</span>` : '',
    r.again ? '<span class="badge plain"><i class="ti ti-repeat"></i>また作りたい</span>' : '',
    r.found_by ? `<span class="badge plain">${esc(personName(r.found_by))}が見つけた</span>` : '',
    ...(r.tags || []).map((t) => `<span class="badge plain">${esc(t)}</span>`),
  ].join('');
}
async function setRecipe(id, patch, msg) {
  const { error } = await sb.from('recipes').update(patch).eq('id', id);
  if (error) { toast('保存できませんでした：' + error.message); return; }
  Object.assign(recipeById(id), patch);
  renderAll();
  if (msg) toast(msg);
}
function deleteRecipe(r) {
  S.hidden.add(r.id); closeSheet(); renderAll();
  toast(`「${r.title}」を消しました`, '元に戻す', () => { S.hidden.delete(r.id); renderAll(); }, 4000,
    async () => {
      const paths = [...recipePhotos(r.id).map((p) => p.path), thumbPath(r)].filter(Boolean);
      if (paths.length) await sb.storage.from('photos').remove(paths);
      const { error } = await sb.from('recipes').delete().eq('id', r.id);
      if (error) { S.hidden.delete(r.id); toast('消せませんでした'); } else S.recipes = S.recipes.filter((x) => x.id !== r.id);
      renderAll();
    });
}

/* ---------- 追加 ---------- */
function openAdd(prefill = '') {
  const url = (String(prefill).match(/https?:\/\/\S+/) || [''])[0];
  openSheet(`<div class="sheet-title"><h2>レシピを追加</h2>${closeBtn}</div>
    <div class="form">
      <label class="field"><span>YouTube・インスタ・レシピサイトのリンク</span>
        <input id="aUrl" type="url" inputmode="url" value="${esc(url)}" placeholder="https://" enterkeyhint="go"></label>
      <div class="btn-pair"><button class="btn line" id="aPaste"><i class="ti ti-clipboard"></i>貼り付け</button><button class="btn primary" id="aGo"><i class="ti ti-sparkles"></i>読み取る</button></div>
      <p class="hint">レシピ動画でなくても大丈夫です。食べ歩きの動画なら、食べていた料理を家で作るレシピにします。</p>
    </div>
    <div class="section-h">ほかの入れ方</div>
    <div class="add-opts">
      <label class="add-opt"><i class="ti ti-photo-scan"></i><span><b>スクショ・写真から</b><span>インスタの投稿のスクショや、料理の写真</span></span><input type="file" accept="image/*" multiple id="aShot" hidden></label>
      <button class="add-opt" id="aText"><i class="ti ti-clipboard-text"></i><span><b>文章を貼り付ける</b><span>ChatGPT と相談したレシピなど</span></span></button>
      <button class="add-opt" id="aOwn"><i class="ti ti-pencil"></i><span><b>自分で書く</b><span>うちのレシピを手で入れる</span></span></button>
    </div>
    <p class="hint" style="margin-top:14px">iPhone の共有ボタンから入れたいときは、ショートカット「レシピ帖に追加」を作ると、YouTube やインスタからそのまま送れます（設定に作り方があります）。</p>`, { type: 'add' });
  const go = () => { const u = $('#aUrl').value.trim(); if (!u) { $('#aUrl').focus(); return; } runImport({ url: u, text: prefill && prefill !== u ? prefill : '' }); };
  $('#aGo').onclick = go;
  $('#aUrl').onkeydown = (e) => { if (isEnter(e)) { e.preventDefault(); go(); } };
  $('#aPaste').onclick = async () => { try { $('#aUrl').value = (await navigator.clipboard.readText()).trim(); } catch { $('#aUrl').focus(); toast('長押しして「ペースト」してください'); } };
  $('#aShot').onchange = async (e) => {
    const files = [...e.target.files].slice(0, 4); if (!files.length) return;
    openSheet(loadingHtml('読み取っています', '写真を準備しています'), { type: 'add' });
    try { runImport({ images: await Promise.all(files.map(fileForAI)) }); } catch (err) { toast(err.message); }
  };
  $('#aText').onclick = () => {
    openSheet(`<div class="sheet-title"><h2>文章から</h2>${closeBtn}</div>
      <label class="field"><span>レシピの文章</span><textarea id="aTxt" style="min-height:220px" placeholder="材料と作り方を貼り付けてください"></textarea></label>
      <button class="btn primary block" id="aTxtGo" style="margin-top:12px"><i class="ti ti-sparkles"></i>読み取る</button>`, { type: 'paste' });
    $('#aTxtGo').onclick = () => { const t = $('#aTxt').value.trim(); if (t) runImport({ text: t }); };
  };
  $('#aOwn').onclick = () => openEdit({ title: '', ingredients: [], steps: [], source: 'own' });
  if (url && prefill) setTimeout(go, 150);
}
function pickDraft(list, title, note) {
  openSheet(`<div class="sheet-title"><h2>${esc(title)}</h2>${closeBtn}</div>
    <p class="muted small">${esc(note)}保存したいものを開いてください。</p>
    <div class="stack">${list.map((x, i) => `<button class="rcard" data-pick="${i}"><div class="thumb"><i class="ti ti-bowl-chopsticks"></i></div><div class="info"><div class="name">${esc(x.title)}</div><div class="meta">${esc(x.why || '')}</div></div><i class="ti ti-chevron-right muted"></i></button>`).join('')}</div>`, { type: 'add' });
  $$('[data-pick]').forEach((b) => b.onclick = () => openEdit(list[b.dataset.pick]));
}
async function runImport(body) {
  // 決まった形の文章なら AI に頼まず そのまま読む（分量を読みちがえない）
  const direct = body.text && !body.url && !body.images ? parseRecipeTexts(body.text) : [];
  if (direct.length === 1) { openEdit({ source: 'own', ...direct[0], from: body.from }); return; }
  if (direct.length) { pickDraft(direct.map((x) => ({ source: 'own', ...x, from: body.from })), 'どれを入れますか？', '答えに、いくつかのレシピが入っていました。'); return; }
  openSheet(loadingHtml('読み取っています', body.url && /youtu/.test(body.url) ? 'AI が動画を見て、材料と手順を書き出しています' : 'AI が材料と手順を書き出しています'), { type: 'add' });
  try {
    const { from, ...ask } = body, res = await ai({ action: 'import', ...ask });
    if (!res.recipes?.length) {
      openSheet(`<div class="sheet-title"><h2>読み取れませんでした</h2>${closeBtn}</div>
        <p>${esc(res.error || (res.kind === 'none' ? '料理が見つからない内容のようです。' : 'レシピを読み取れませんでした。'))}</p>
        <button class="btn primary block" id="aBack">ほかの入れ方にする</button>`, { type: 'add' });
      $('#aBack').onclick = () => (askOf(body.from) ? askOf(body.from).open() : openAdd()); return;
    }
    const base = { source: res.source, source_url: res.source_url, video_id: res.video_id, creator: res.creator, thumb_url: res.thumb_url, from, ...(askOf(from) ? { memo: `「${askOf(from).r.title}」${askOf(from).pair ? 'に合わせて' : 'のアレンジ'}` } : {}) };
    if (res.recipes.length === 1) { openEdit({ ...base, ...res.recipes[0] }); return; }
    pickDraft(res.recipes.map((x) => ({ ...base, ...x })), res.kind === 'eat' ? '家で作れそうなもの' : 'どれを入れますか？', res.kind === 'eat' ? '動画で食べていたものを、家で作るレシピにしました。' : '動画にいくつかの料理が出てきました。');
  } catch (err) {
    openSheet(`<div class="sheet-title"><h2>うまくいきませんでした</h2>${closeBtn}</div><p class="err">${esc(err.message)}</p>
      <button class="btn primary block" id="aBack">もどる</button>`, { type: 'add' });
    $('#aBack').onclick = () => (askOf(body.from) ? askOf(body.from).open() : openAdd(body.url || ''));
  }
}

/* ---------- 自分の AI に頼む（頼む文を作る → ChatGPT など → 答えを貼る → 新しいレシピ） ---------- */
// q があるものは 頼む文を入力済みで開ける。ないものは コピーした文を貼り付けてもらう
const AIS = { chatgpt: { n: 'ChatGPT', url: 'https://chatgpt.com/', q: 'https://chatgpt.com/?q=' }, claude: { n: 'Claude', url: 'https://claude.ai/new', q: 'https://claude.ai/new?q=' }, gemini: { n: 'Gemini', url: 'https://gemini.google.com/app' } };
const myAI = () => AIS[localStorage.getItem('recipe-ai-app')] || AIS.chatgpt;
const pairKey = (id) => 'pair:' + id;
// 書きかけの目印（レシピの id、または pair:id）から、元のレシピと開き直し方を出す
function askOf(key) {
  if (!key) return null;
  const pair = String(key).startsWith('pair:'), r = recipeById(pair ? String(key).slice(5) : key);
  return r ? { r, pair, open: () => (pair ? openPair(r) : openArrange(r)) } : null;
}
const pickChips = (list, on, attr) => `<div class="chips">${list.map((w, i) => `<button type="button" class="chip pick ${on.includes(w) ? 'on' : ''}" data-${attr}="${i}" aria-pressed="${on.includes(w)}">${esc(w)}</button>`).join('')}</div>`;
function askHtml(a, answerHint) {
  const m = myAI();
  return `<div class="section-h">2. AIに頼む</div>
      <div class="seg" style="margin-bottom:10px">${Object.entries(AIS).map(([k, v]) => `<button type="button" data-ai="${k}" class="${v === m ? 'on' : ''}" aria-pressed="${v === m}">${v.n}</button>`).join('')}</div>
      <p class="hint" id="arHow" style="margin-top:0"></p>
      <a class="btn primary block" id="arGo" target="_blank" rel="noopener"><i class="ti ti-external-link"></i>${m.n}を開く</a>
      <details style="margin-top:10px"><summary class="small muted">頼む文を見る</summary><pre class="gpt-prompt" id="arText"></pre></details>
      <div class="section-h">3. 答えを貼り付ける</div>
      <p class="hint" style="margin-top:0">${answerHint}</p>
      <label class="field"><textarea id="arAns" aria-label="AIの答え" style="min-height:120px" placeholder="料理名：…">${esc(a.answer)}</textarea></label>
      <div class="btn-pair" style="margin-top:10px"><button class="btn line" id="arPaste"><i class="ti ti-clipboard"></i>貼り付け</button><button class="btn primary" id="arRead"><i class="ti ti-check"></i>レシピにする</button></div>`;
}
// 戻り値の sync() は 書いた内容が変わるたびに呼ぶ（頼む文とリンクを作り直して 端末に残す）
function bindAsk(key, a, prompt, any, need, render) {
  const m = myAI();
  const sync = () => {
    const p = prompt(), q = encodeURIComponent(p), fill = m.q && q.length <= 14000;   // 長すぎるリンクは開けないことがあるので 貼り付けてもらう
    arrStore(key, any() || a.answer ? a : null);
    $('#arText').textContent = p; $('#arGo').href = fill ? m.q + q : m.url;
    $('#arHow').textContent = fill ? '頼む文は入力済みで開きます。入っていなければ、貼り付けて送ってください（コピー済みです）' : `押すと頼む文がコピーされます。${m.n}に貼り付けて送ってください`;
  };
  $$('[data-ai]').forEach((b) => b.onclick = () => { localStorage.setItem('recipe-ai-app', b.dataset.ai); render(); });
  $('#arAns').oninput = (e) => { a.answer = e.target.value; sync(); };
  $('#arGo').onclick = (e) => {
    if (need && !any()) { e.preventDefault(); toast(need); return; }
    navigator.clipboard?.writeText(prompt()).catch(() => {});
  };
  $('#arPaste').onclick = async () => { try { a.answer = await navigator.clipboard.readText(); $('#arAns').value = a.answer; sync(); } catch { $('#arAns').focus(); toast('長押しして「ペースト」してください'); } };
  $('#arRead').onclick = () => {
    const t = a.answer.trim(); if (!t) { $('#arAns').focus(); toast('AIの答えを貼り付けてください'); return; }
    if (/【お願い】[\s\S]*【(元のレシピ|合わせる料理)】/.test(t)) { toast('これは頼む文です。AIの答えのほうをコピーしてください', null, null, 5000); return; }
    runImport({ text: t, from: key });
  };
  sync();
  return sync;
}

/* ---------- 合うものを聞く（献立のもう一品） ---------- */
const PAIR_KIND = ['副菜', '汁物', 'サラダ', 'もう一品おかず', 'ご飯もの・麺', 'デザート'];
const PAIR_WISH = ['さっぱり', '野菜たっぷり', '10分以内', '火を使わない', '作り置きできる', '洗い物を少なく'];
function pairPrompt(r, a) {
  const serv = scaled(r).servings || '2人分', others = S.recipes.filter((x) => x.id !== r.id && /^(want|made)$/.test(x.status) && !S.hidden.has(x.id)).map((x) => x.title).slice(0, 60);
  return [
    `「${r.title}」と一緒に食べる献立を考えています。合うものを教えてください。`, '',
    '【ほしいもの】', ...(a.kind.length ? a.kind.map((k) => `・${k}`) : ['・合うものなら何でも']),
    ...(a.wish.length || a.note.trim() ? ['', '【希望】', ...a.wish.map((w) => `・${w}`), ...(a.note.trim() ? [`・${a.note.trim()}`] : [])] : []),
    ...(a.have && S.pantry.length ? ['', '【家にあるもの】（なるべく使う）', S.pantry.map((p) => p.name).join('、')] : []),
    ...(a.own && others.length ? ['', '【うちのレシピ帖にある料理】（合うものがあれば候補に入れて「うちのレシピ」と書く）', others.join('、')] : []),
    '', '【お願い】',
    '・まず候補を3つ、番号をつけて、料理名・合う理由・だいたいの時間を1〜2行ずつで教えてください。',
    '・味つけ、食感、使う食材、使うコンロや道具が、合わせる料理となるべく重ならないようにする。家の台所で作れるものにする。',
    `・そのあと私が番号で選んだら、そのレシピ（${serv}）を、次の形のまま1つのコードブロックに入れて書いてください（アプリに貼り付けるため）。見出しの言葉は変えない。材料は1行に1つ「・名前｜分量」、合わせ調味料は「・名前｜分量｜A」。`,
    '', '料理名：', '何人分：', '時間：◯分', '材料：', '・材料名｜分量', '作り方：', '1. （1〜2文。火加減と時間、使う調味料の分量も書く）', 'コツ：', 'タグ：（3つまで、「、」で区切る）', `合わせる料理：${r.title}`,
    '', '【合わせる料理】', r.title, `材料：${uniq((r.ingredients || []).map((i) => i.name)).join('、')}`, ...(r.minutes ? [`時間：${r.minutes}分`] : []),
  ].join('\n');
}
function openPair(r) {
  const key = pairKey(r.id), a = { kind: [], wish: [], note: '', have: false, own: false, answer: '', ...(arrStore(key) || {}) };
  const any = () => a.kind.length || a.wish.length || a.note.trim() || a.have || a.own;
  const render = () => {
    const st = S.sheetCtx?.type === 'pair' ? $('#sheetBody').scrollTop : 0;
    openSheet(`<div class="sheet-title"><h2>合うものを聞く</h2>${closeBtn}</div>
      <p class="muted" style="margin-top:-6px">${esc(r.title)}（${esc(scaled(r).servings || '')}）</p>
      <div class="section-h">1. 何がほしい？</div>
      <p class="hint" style="margin-top:0">選ばなければ、合うものを何でも聞きます</p>
      ${pickChips(PAIR_KIND, a.kind, 'pk')}
      <div style="margin-top:14px">${pickChips(PAIR_WISH, a.wish, 'pw')}</div>
      <div class="chips" style="margin-top:14px">${S.pantry.length ? `<button type="button" class="chip pick ${a.have ? 'on' : ''}" data-pt="have" aria-pressed="${a.have}"><i class="ti ti-fridge"></i>家にあるものを使う</button>` : ''}<button type="button" class="chip pick ${a.own ? 'on' : ''}" data-pt="own" aria-pressed="${a.own}"><i class="ti ti-book"></i>うちのレシピからも選ぶ</button></div>
      <label class="field" style="margin-top:14px"><span>ほかの希望</span><textarea id="arNote" placeholder="例：トマトを使いたい 子どもも食べる">${esc(a.note)}</textarea></label>
      ${askHtml(a, '候補から番号で選ぶと、AIがレシピを書いてくれます。それをコピーして貼り付けると、レシピに保存できます')}`, { type: 'pair' });
    $('#sheetBody').scrollTop = st;
    const sync = bindAsk(key, a, () => pairPrompt(r, a), any, '', render);
    const tog = (attr, list, k) => $$(`[data-${attr}]`).forEach((b) => b.onclick = () => { const w = list[b.dataset[attr]]; a[k] = a[k].includes(w) ? a[k].filter((x) => x !== w) : [...a[k], w]; render(); });
    tog('pk', PAIR_KIND, 'kind'); tog('pw', PAIR_WISH, 'wish');
    $$('[data-pt]').forEach((b) => b.onclick = () => { a[b.dataset.pt] = !a[b.dataset.pt]; render(); });
    $('#arNote').oninput = (e) => { a.note = e.target.value; sync(); };
  };
  render();
}

/* ---------- アレンジ版 ---------- */
const ARR_WISH = ['ヘルシーに', 'がっつり', '野菜を増やす', '辛めに', '辛くしない', 'もっと時短', 'レンジだけで', '洗い物を少なく'];
// ChatGPT に行っているあいだにアプリが閉じても残るように、書いたことは端末に置く
const arrStore = (id, v) => { try { const a = JSON.parse(localStorage.getItem('recipe-arrange')) || {}; if (v === undefined) return a[id]; if (v) a[id] = v; else delete a[id]; localStorage.setItem('recipe-arrange', JSON.stringify(a)); } catch { /* 残せなくても使える */ } return undefined; };
function arrangePrompt(r, a) {
  const swaps = a.swap.map((x) => (x.to.trim() ? `・${x.from} → ${x.to.trim()} に変える` : `・${x.from} は使わない（なくてもおいしくなるように調整する）`));
  return [
    '下のレシピのアレンジ版を考えてください。', '', '【アレンジの希望】',
    ...swaps, ...a.wish.map((w) => `・${w}`), ...(a.note.trim() ? [`・${a.note.trim()}`] : []), '',
    '【お願い】',
    '・変えた食材に合わせて、分量・切り方・加熱時間・味つけも見直す。肉や魚は中まで火が通る時間にする。',
    '・希望と関係ないところは、元のレシピのまま変えない。家の台所で作れるものにする。',
    '・答えは、次の形のまま、1つのコードブロックに入れて書く（アプリに貼り付けるため）。見出しの言葉は変えない。材料は1行に1つ「・名前｜分量」、合わせ調味料は「・名前｜分量｜A」。',
    '', '料理名：（変えたところがわかる短い名前）', '何人分：', '時間：◯分', '材料：', '・材料名｜分量', '作り方：', '1. （1〜2文。火加減と時間、使う調味料の分量も書く）', 'コツ：', 'タグ：（3つまで、「、」で区切る）', '変えたところ：（1行で）', `アレンジ元：${r.title}`,
    '', '【元のレシピ】', recipeText(scaled(r)),
  ].join('\n');
}
function openArrange(r) {
  const a = { swap: [], wish: [], note: '', answer: '', ...(arrStore(r.id) || {}) };
  const names = uniq((r.ingredients || []).map((i) => i.name)), main = names.filter((n) => !isStaple(n));
  const list = main.length ? main : names, any = () => a.swap.length || a.wish.length || a.note.trim();
  const render = () => {
    const st = S.sheetCtx?.type === 'arrange' ? $('#sheetBody').scrollTop : 0;
    openSheet(`<div class="sheet-title"><h2>アレンジ版を作る</h2>${closeBtn}</div>
      <p class="muted" style="margin-top:-6px">${esc(r.title)}（${esc(scaled(r).servings || '')}）</p>
      <div class="section-h">1. どう変える？</div>
      <p class="hint" style="margin-top:0">変えたい食材を押して、代わりの食材を書いてください</p>
      <div class="chips">${list.map((n, i) => `<button type="button" class="chip pick ${a.swap.some((x) => x.from === n) ? 'on' : ''}" data-as="${i}" aria-pressed="${a.swap.some((x) => x.from === n)}">${esc(n)}</button>`).join('')}</div>
      ${a.swap.map((x, i) => `<label class="arr-row"><span>${esc(x.from)}<i class="ti ti-arrow-right"></i></span><input data-at="${i}" value="${esc(x.to)}" placeholder="空なら抜く"></label>`).join('')}
      <div style="margin-top:16px">${pickChips(ARR_WISH, a.wish, 'aw')}</div>
      <label class="field" style="margin-top:14px"><span>ほかの希望</span><textarea id="arNote" placeholder="例：和風にしたい 卵が余っているので使いたい">${esc(a.note)}</textarea></label>
      ${askHtml(a, 'AIの答えをコピーして、ここに貼り付けてください')}`, { type: 'arrange' });
    $('#sheetBody').scrollTop = st;
    const sync = bindAsk(r.id, a, () => arrangePrompt(r, a), any, '変えたい食材か希望を、1つ入れてください', render);
    $$('[data-as]').forEach((b) => b.onclick = () => {
      const n = list[b.dataset.as], k = a.swap.findIndex((x) => x.from === n);
      if (k >= 0) a.swap.splice(k, 1); else a.swap.push({ from: n, to: '' });
      render(); if (k < 0) $$('[data-at]').slice(-1)[0].focus();
    });
    $$('[data-at]').forEach((i) => i.oninput = () => { a.swap[i.dataset.at].to = i.value; sync(); });
    $$('[data-aw]').forEach((b) => b.onclick = () => { const w = ARR_WISH[b.dataset.aw]; a.wish = a.wish.includes(w) ? a.wish.filter((x) => x !== w) : [...a.wish, w]; render(); });
    $('#arNote').oninput = (e) => { a.note = e.target.value; sync(); };
  };
  render();
}

/* ---------- レシピを書く・なおす ---------- */
function openEdit(src, id = null) {
  const d = {
    title: src.title || '', creator: src.creator || '', source_url: src.source_url || '', servings: src.servings || '',
    minutes: src.minutes ?? '', tags: (src.tags || []).join(' '), tips: src.tips || '', memo: src.memo || '',
    ingredients: (src.ingredients || []).map((i) => ({ ...i })), steps: [...(src.steps || [])],
  };
  if (!d.ingredients.length) d.ingredients.push({ name: '', qty: '' });
  if (!d.steps.length) d.steps.push('');
  const keep = () => {
    S.dirty = true;
    d.title = $('#eTitle').value; d.creator = $('#eCreator').value; d.source_url = $('#eUrl').value; d.servings = $('#eServ').value;
    d.minutes = $('#eMin').value; d.tags = $('#eTags').value; d.tips = $('#eTips').value; d.memo = $('#eMemo').value;
    d.ingredients = $$('.ing-edit .r').map((row) => ({ name: row.querySelector('[data-n]').value, qty: row.querySelector('[data-q]').value, group: row.dataset.g || '' }));
    d.steps = $$('.step-edit textarea').map((t) => t.value);
  };
  const render = () => {
    openSheet(`<div class="sheet-title"><h2>${id ? 'レシピをなおす' : 'レシピを保存'}</h2>${closeBtn}</div>
      ${src.why && !id ? `<div class="why-box"><i class="ti ti-sparkles"></i> ${esc(src.why)}</div>` : ''}
      <div class="form">
        <label class="field"><span>料理名</span><input id="eTitle" value="${esc(d.title)}" placeholder="例：鶏ももとキャベツのうま塩炒め"></label>
        <div class="btn-pair">
          <label class="field"><span>何人分</span><input id="eServ" value="${esc(d.servings)}" placeholder="2人分"></label>
          <label class="field"><span>時間（分）</span><input id="eMin" type="number" inputmode="numeric" value="${esc(d.minutes)}" placeholder="20"></label>
        </div>
        <div class="field"><span>材料</span><div class="ing-edit">${d.ingredients.map((i, k) => `<div class="r" data-g="${esc(i.group || '')}"><input data-n value="${esc(i.name)}" placeholder="${i.group ? esc(i.group) + '：' : ''}材料" aria-label="材料名"><input data-q value="${esc(i.qty)}" placeholder="分量" aria-label="分量"><button class="icon-btn" data-rmi="${k}" aria-label="この材料を消す"><i class="ti ti-x"></i></button></div>`).join('')}</div>
          <button class="btn ghost sm" id="eAddIng"><i class="ti ti-plus"></i>材料を足す</button></div>
        <div class="field"><span>作り方</span><div class="step-edit">${d.steps.map((s, k) => `<div class="r"><span class="n">${k + 1}</span><textarea aria-label="手順${k + 1}">${esc(s)}</textarea><button class="icon-btn" data-rms="${k}" aria-label="この手順を消す"><i class="ti ti-x"></i></button></div>`).join('')}</div>
          <button class="btn ghost sm" id="eAddStep"><i class="ti ti-plus"></i>手順を足す</button></div>
        <label class="field"><span>コツ</span><textarea id="eTips">${esc(d.tips)}</textarea></label>
        <label class="field"><span>タグ（空白で区切る）</span><input id="eTags" value="${esc(d.tags)}" placeholder="鶏肉 レンジ おつまみ"></label>
        <label class="field"><span>料理人・紹介してくれた人</span><input id="eCreator" value="${esc(d.creator)}" placeholder="だれウマ"></label>
        <label class="field"><span>元のリンク</span><input id="eUrl" type="url" value="${esc(d.source_url)}" placeholder="https://"></label>
        <label class="field"><span>メモ</span><textarea id="eMemo" placeholder="うちの分量、アレンジなど">${esc(d.memo)}</textarea></label>
        <button class="btn primary block" id="eSave"><i class="ti ti-check"></i>${id ? '保存' : '作りたいに保存'}</button>
        ${!id ? '<button class="btn line block" id="eSaveMade"><i class="ti ti-chef-hat"></i>もう作った（記録もつける）</button>' : ''}
      </div>`, { type: 'edit' });
    $('#eAddIng').onclick = () => { keep(); d.ingredients.push({ name: '', qty: '' }); render(); $$('.ing-edit [data-n]').slice(-1)[0].focus(); };
    $('#eAddStep').onclick = () => { keep(); d.steps.push(''); render(); $$('.step-edit textarea').slice(-1)[0].focus(); };
    $$('[data-rmi]').forEach((b) => b.onclick = () => { keep(); d.ingredients.splice(Number(b.dataset.rmi), 1); render(); });
    $$('[data-rms]').forEach((b) => b.onclick = () => { keep(); d.steps.splice(Number(b.dataset.rms), 1); render(); });
    const save = async (made) => {
      keep();
      if (!d.title.trim()) { $('#eTitle').focus(); toast('料理名を入れてください'); return; }
      const row = {
        title: d.title.trim(), creator: d.creator.trim() || null, source_url: d.source_url.trim() || null, servings: d.servings.trim() || null,
        minutes: Number(d.minutes) > 0 ? Math.round(Number(d.minutes)) : null,
        tags: uniq(d.tags.split(/[\s　、,]+/).map((t) => t.replace(/^#/, '').trim()).filter(Boolean)),
        tips: d.tips.trim() || null, memo: d.memo.trim() || null,
        ingredients: d.ingredients.map((i) => ({ name: i.name.trim(), qty: i.qty.trim(), group: i.group || '' })).filter((i) => i.name),
        steps: d.steps.map((s) => s.trim()).filter(Boolean),
      };
      if (id) {
        const { error } = await sb.from('recipes').update(row).eq('id', id);
        if (error) { toast('保存できませんでした：' + error.message); return; }
        Object.assign(recipeById(id), row); renderAll(); openRecipe(id); toast('保存しました');
      } else {
        const rid = await saveDraft({ ...src, ...row }, made);
        if (rid && made) openCookForm(rid);
      }
    };
    $('#eSave').onclick = () => save(false);
    if ($('#eSaveMade')) $('#eSaveMade').onclick = () => save(true);
  };
  render();
  if (!id && src.title) S.dirty = true;   // AI が書き出したばかりの まだ保存していないレシピも守る
}
async function saveDraft(x, quiet = false) {
  const row = {
    title: x.title, status: 'want', source: x.source || 'own', source_url: x.source_url || null, creator: x.creator || null,
    video_id: x.video_id || null, thumb_url: x.thumb_url || null, servings: x.servings || null, minutes: x.minutes || null,
    ingredients: x.ingredients || [], steps: x.steps || [], tips: x.tips || null, tags: x.tags || [], why: x.why || null,
    memo: x.memo || null, found_by: S.user.id, step_times: x.step_times || null,
  };
  const { data, error } = await sb.from('recipes').insert(row).select().single();
  if (error) { toast('保存できませんでした：' + error.message, null, null, 5000); return null; }
  if (x.from) arrStore(x.from, null);
  S.recipes.unshift(data); renderAll(); keepThumbs();
  if (!quiet) { openRecipe(data.id); toast('作りたいに保存しました。手順の絵とサムネも作れます', '絵を作る', () => gptArt(recipeById(data.id) || data), 8000); }
  return data.id;
}

/* ---------- 作った記録 ---------- */
function editCook(c) {
  if (!c) return;
  openCookForm(c.recipe_id, { id: c.id, cooked_on: c.cooked_on, comment: c.comment || '', arrange: c.arrange || '', files: [], score: c.score });
}
function openCookForm(rid, existing = null) {
  const r = recipeById(rid); if (!r) return;
  const v = existing || { cooked_on: today(), comment: '', arrange: '', files: [] };
  const render = () => {
    openSheet(`<div class="sheet-title"><h2>${v.id ? '記録をなおす' : '作った！'}</h2>${closeBtn}</div>
      <p class="muted" style="margin-top:-6px">${esc(r.title)}</p>
      <div class="form">
        <div class="field"><span>作った日</span>
          <div class="seg date-seg" role="radiogroup" aria-label="作った日"><button type="button" data-dmode="day" class="${v.cooked_on ? 'on' : ''}" aria-pressed="${!!v.cooked_on}"><i class="ti ti-calendar"></i>日付を入れる</button><button type="button" data-dmode="none" class="${v.cooked_on ? '' : 'on'}" aria-pressed="${!v.cooked_on}"><i class="ti ti-calendar-question"></i>覚えていない</button></div>
          <input type="date" id="cDate" value="${v.cooked_on || ''}" max="${today()}" ${v.cooked_on ? '' : 'hidden'}>${v.cooked_on ? '' : '<p class="small muted" id="cNoDateNote" style="margin:0">日付なしで残します（カレンダーには出ません）</p>'}</div>
        <div class="field"><span>写真</span><div class="pick-grid">
          ${v.files.map((x, i) => `<div class="ph" style="background-image:url('${x.preview}')"><button type="button" data-rm="${i}" aria-label="写真を外す"><i class="ti ti-x"></i></button></div>`).join('')}
          <label class="pick-add"><i class="ti ti-camera-plus"></i><input type="file" accept="image/*" multiple hidden id="cFile"></label></div></div>
        <label class="field"><span>感想</span><textarea id="cComment" placeholder="どうだった？ 次はどうする？">${esc(v.comment)}</textarea></label>
        <label class="field"><span>変えたところ（アレンジ）</span><input id="cArrange" value="${esc(v.arrange)}" placeholder="例：鶏むねで代用 レモンを足した"></label>
        ${v.id && v.score != null ? `<div class="field"><span>点数</span><div class="row gap8"><input type="range" min="0" max="100" value="${v.score}" id="cScore" class="grow" aria-label="点数"><b class="score" style="min-width:64px;text-align:right"><span id="cScoreVal">${v.score}</span><small>点</small></b></div></div>
          <button class="btn primary block" id="cKeep"><i class="ti ti-check"></i>この点数で保存</button>
          <button class="btn line block" id="cNext"><i class="ti ti-arrows-left-right"></i>くらべて点数をつけ直す</button>`
        : `<button class="btn primary block" id="cNext"><i class="ti ti-arrows-left-right"></i>くらべて点数をつける</button>
          <button class="btn ghost block" id="cNoScore">点数なしで保存</button>`}
        ${v.id ? '<button class="btn ghost block" id="cDel"><i class="ti ti-trash"></i>この記録を消す</button>' : ''}
      </div>`, { type: 'cook', id: rid });
    const keep = () => { S.dirty = true; v.cooked_on = $('[data-dmode="none"]').classList.contains('on') ? null : ($('#cDate').value || today()); v.comment = $('#cComment').value; v.arrange = $('#cArrange').value; };
    $$('[data-dmode]').forEach((b) => b.onclick = () => { S.dirty = true; const none = b.dataset.dmode === 'none'; $$('[data-dmode]').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); const d = $('#cDate'); d.hidden = none; if (!none && !d.value) d.value = today(); const n = $('#cNoDateNote'); if (none && !n) d.insertAdjacentHTML('afterend', '<p class="small muted" id="cNoDateNote" style="margin:0">日付なしで残します（カレンダーには出ません）</p>'); if (!none && n) n.remove(); });
    if ($('#cScore')) $('#cScore').oninput = (e) => { v.score = Number(e.target.value); $('#cScoreVal').textContent = v.score; };
    if ($('#cKeep')) $('#cKeep').onclick = () => { keep(); saveCook(r, v, v.score ?? null, $('#cKeep')); };
    $('#cFile').onchange = (e) => { keep(); [...e.target.files].forEach((file) => v.files.push({ file, preview: URL.createObjectURL(file) })); render(); };
    $$('[data-rm]', $('#sheetBody')).forEach((b) => b.onclick = () => { keep(); v.files.splice(Number(b.dataset.rm), 1); render(); });
    $('#cNext').onclick = () => { keep(); openCompare(r, v); };
    if ($('#cNoScore')) $('#cNoScore').onclick = () => { keep(); saveCook(r, v, null, $('#cNoScore')); };
    if ($('#cDel')) $('#cDel').onclick = () => deleteCook(v.id);
  };
  render();
}
function openCompare(r, v) {
  const C = { bucket: null, list: [], lo: 0, hi: 0, steps: 0, total: 0, score: null, tie: null };
  const useBucket = (k) => {
    C.bucket = BUCKETS[k];
    C.list = visibleRecipes().filter((x) => x.id !== r.id && x.score != null && x.score >= C.bucket.min && x.score <= C.bucket.max).sort((a, b) => b.score - a.score);
    C.lo = 0; C.hi = C.list.length; C.steps = 0; C.tie = null;
    C.total = Math.max(1, Math.ceil(Math.log2(C.list.length + 1)));
    next();
  };
  const stepBucket = () => {
    openSheet(`<div class="sheet-title"><button class="icon-btn" id="kBack" aria-label="戻る"><i class="ti ti-chevron-left"></i></button><h2 class="grow">点数をつける</h2>${closeBtn}</div>
      <p class="cmp-q">${esc(r.title)}はどうだった？</p>
      <div class="bucket">${Object.entries(BUCKETS).map(([k, b]) => `<button data-b="${k}"><i class="ti ${b.icon}" style="color:${b.color}"></i><span><b>${b.label}</b><span class="small muted">${b.min}〜${b.max}点のあたり</span></span></button>`).join('')}</div>`, { type: 'compare' });
    $('#kBack').onclick = () => openCookForm(r.id, v);
    $$('[data-b]', $('#sheetBody')).forEach((b) => b.onclick = () => useBucket(b.dataset.b));
  };
  const next = () => (C.tie == null && C.lo < C.hi ? stepVs() : finish());
  const stepVs = () => {
    const mid = (C.lo + C.hi) >> 1; const o = C.list[mid];
    const newThumb = v.files[0] ? `<div class="thumb" style="background-image:url('${v.files[0].preview}')"></div>` : thumb(r);
    openSheet(`<div class="sheet-title"><button class="icon-btn" id="kBack" aria-label="戻る"><i class="ti ti-chevron-left"></i></button><h2 class="grow">どっちがおいしかった？</h2>${closeBtn}</div>
      <div class="progress"><div style="width:${Math.min(100, (C.steps / C.total) * 100)}%"></div></div>
      <div class="vs">
        <button class="vs-card new" id="kNew">${newThumb}<b>${esc(r.title)}</b><span class="badge ok">今回</span></button>
        <span class="vs-mid">VS</span>
        <button class="vs-card" id="kOld">${thumb(o)}<b>${esc(o.title)}</b><span class="small muted">${o.score}点</span></button>
      </div>
      <button class="btn ghost block" id="kTie" style="margin-top:12px">同じくらい</button>`, { type: 'compare' });
    $('#kBack').onclick = stepBucket;
    $('#kNew').onclick = () => { C.hi = mid; C.steps++; next(); };
    $('#kOld').onclick = () => { C.lo = mid + 1; C.steps++; next(); };
    $('#kTie').onclick = () => { C.tie = o.score; next(); };
  };
  const finish = () => {
    const b = C.bucket, n = C.list.length, pos = C.lo;
    let s;
    if (C.tie != null) s = C.tie;
    else { const upper = pos > 0 ? C.list[pos - 1].score : b.max; const lower = pos < n ? C.list[pos].score : b.min; s = Math.round((upper + lower) / 2); }
    C.score = Math.max(b.min, Math.min(b.max, s));
    const above = C.tie == null && pos > 0 ? C.list[pos - 1] : null;
    const below = C.tie == null && pos < n ? C.list[pos] : null;
    const nb = above && below ? `「${esc(above.title)}」（${above.score}）と「${esc(below.title)}」（${below.score}）のあいだ`
      : above ? `「${esc(above.title)}」（${above.score}）のすぐ下` : below ? `「${esc(below.title)}」（${below.score}）より上`
      : C.tie != null ? '同じくらいの料理と同じ点数' : 'くらべる料理がまだないので真ん中の点数';
    openSheet(`<div class="sheet-title"><button class="icon-btn" id="kBack" aria-label="やり直す"><i class="ti ti-chevron-left"></i></button><h2 class="grow">ふたりの点数</h2>${closeBtn}</div>
      <div class="big-score"><span id="kVal">${C.score}</span><small>点</small></div>
      <p class="neighbors">${nb}</p>
      <input type="range" min="0" max="100" value="${C.score}" id="kRange" aria-label="点数の微調整">
      <p class="hint" style="text-align:center">スライダーで微調整できます。ほかの料理の点数は変わりません。</p>
      <button class="btn primary block" id="kSave" style="margin-top:12px"><i class="ti ti-check"></i>この点数で保存</button>`, { type: 'compare' });
    $('#kRange').oninput = (e) => { C.score = Number(e.target.value); $('#kVal').textContent = C.score; };
    $('#kBack').onclick = stepBucket;
    $('#kSave').onclick = () => saveCook(r, v, C.score, $('#kSave'));
  };
  stepBucket();
}
async function saveCook(r, v, score, btn) {
  btn.disabled = true; const label = btn.innerHTML;
  const set = (t) => { btn.innerHTML = `<i class="ti ti-loader-2 spin"></i>${t}`; };
  set('保存中…');
  const fields = { cooked_on: v.cooked_on, score, comment: v.comment.trim() || null, arrange: v.arrange.trim() || null };
  const { data: cook, error } = v.id
    ? await sb.from('cooks').update(fields).eq('id', v.id).select().single()
    : await sb.from('cooks').insert({ recipe_id: r.id, ...fields }).select().single();
  if (error) { btn.disabled = false; btn.innerHTML = label; toast('保存できませんでした：' + error.message, null, null, 5000); return; }
  let failed = 0;
  for (let i = 0; i < v.files.length; i++) {
    set(`写真を保存中… ${i + 1}/${v.files.length}`);
    try {
      const { blob, w, h } = await compress(v.files[i].file);
      const path = `recipes/${r.id}/${cook.id}/${crypto.randomUUID()}.jpg`;
      const up = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' });
      if (up.error) throw up.error;
      const ins = await sb.from('recipe_photos').insert({ recipe_id: r.id, cook_id: cook.id, path, width: w, height: h });
      if (ins.error) throw ins.error;
    } catch (e) { console.error(e); failed++; }
  }
  await recalc(r.id, cook);
  await loadAll();
  openRecipe(r.id);
  const done = v.id ? 'なおしました' : '記録しました';
  toast(failed ? `${done}（写真${failed}枚は保存できませんでした）` : score != null ? `${score}点で${done}` : done, null, null, 3500);
}
// レシピの点数＝点数のある いちばん新しい記録
async function recalc(rid, changed = null) {
  const list = [...S.cooks.filter((x) => x.recipe_id === rid && x.id !== changed?.id && !S.hidden.has(x.id)), ...(changed ? [changed] : [])]
    .sort((a, b) => (b.cooked_on || '').localeCompare(a.cooked_on || '') || (b.created_at || '').localeCompare(a.created_at || ''));
  const scored = list.filter((x) => x.score != null);
  const upd = { status: list.length ? 'made' : 'want', score: scored.length ? scored[0].score : null };
  await sb.from('recipes').update(upd).eq('id', rid);
}
function deleteCook(cid) {
  const c = S.cooks.find((x) => x.id === cid); if (!c) return;
  S.hidden.add(cid); renderAll(); openRecipe(c.recipe_id);
  toast('記録を消しました', '元に戻す', () => { S.hidden.delete(cid); renderAll(); openRecipe(c.recipe_id); }, 4000, async () => {
    const paths = cookPhotos(cid).map((p) => p.path);
    if (paths.length) await sb.storage.from('photos').remove(paths);
    await sb.from('cooks').delete().eq('id', cid);
    S.cooks = S.cooks.filter((x) => x.id !== cid); S.hidden.delete(cid);
    await recalc(c.recipe_id);
    loadAll();
  });
}

// 料理中に声で聞いたときの やりとり
function msgHtml(m) { return `<div class="msg ${m.role}${m.wait ? ' wait' : ''}">${esc(m.text)}</div>`; }

/* ---------- 料理モード（iPad の横向き・音声操作） ---------- */
const K = { r: null, i: 0, done: new Set(), voice: false, rec: null, speaking: false, wake: null, fold: true };
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;


async function keepAwake() {
  try { if ('wakeLock' in navigator && !K.wake) { K.wake = await navigator.wakeLock.request('screen'); K.wake.addEventListener('release', () => { K.wake = null; }); } } catch { /* 使えない端末もある */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && K.r) keepAwake(); });

function openCook(rid) {
  const r = recipeById(rid); if (!r || !(r.steps || []).length) { toast('手順が入っていません'); return; }
  closeSheet();
  Object.assign(K, { r, i: 0, done: new Set(), fold: true, talk: [], yomi: new Map(), video: false });
  $('#cook').hidden = false;
  // 画面のどこかを触ったときに まだ消音なら音を出す（iPhone は指で触った瞬間しか音を出させてくれない）
  $('#cook').onpointerdown = () => { if (K.yt && K.muted !== false) wantSound(); };
  keepAwake(); unlockAudio();
  renderCook(); renderTimers();
  loadYomi(r);
}
// 読み上げ用の読みがな。レシピごとに AI に1回だけ作ってもらい、recipes.yomi に保存して ふたりで使い回す
function yomiSource(r) { return [...(r.steps || []), ...(r.ingredients || []).map((i) => i.name)].map(String); }
function yomiHash(list) { let h = 0; for (const c of list.join('\n')) h = (h * 31 + c.codePointAt(0)) | 0; return String(h); }
async function loadYomi(r) {
  const src = yomiSource(r), h = yomiHash(src);
  const use = (texts) => { K.yomi = new Map(); src.forEach((t, i) => { if (texts[i] && texts[i] !== t) K.yomi.set(t, texts[i]); }); };
  if (r.yomi && r.yomi.h === h) { use(r.yomi.texts || []); return; }
  try {
    const res = await ai({ action: 'yomi', texts: src });
    if (K.r !== r) return;
    use(res.texts || []);
    r.yomi = { h, texts: res.texts || [] };
    await sb.from('recipes').update({ yomi: r.yomi }).eq('id', r.id);
  } catch (e) { console.warn('yomi', e); }
}
function renderCook() {
  const r = K.r, steps = r.steps || [], q = scaled(r), s = q.steps?.[K.i] || '';
  const durs = durations(s).slice(0, 3);
  let grp = null;
  const ings = (q.ingredients || []).map((it, k) => {
    const head = it.group && it.group !== grp ? `<div class="ing-grp">${esc(it.group)}</div>` : ''; grp = it.group || null;
    return `${head}<button class="ing-row ${K.done.has(k) ? 'done' : ''}" data-ck="${k}" style="width:100%;text-align:left"><span class="mark ${K.done.has(k) ? 'have' : 'stap'}"><i class="ti ti-${K.done.has(k) ? 'check' : 'circle'}"></i></span><span class="nm">${esc(it.name)}</span><span class="qty">${esc(it.qty)}</span></button>`;
  }).join('');
  $('#cook').innerHTML = `
    <div class="cook-top">
      <button class="icon-btn" id="kClose" aria-label="料理モードを終わる"><i class="ti ti-x"></i></button>
      <h2>${esc(r.title)}</h2>

      ${SR ? `<button class="btn ${K.voice ? 'primary' : 'line'} sm" id="kVoice" aria-pressed="${K.voice}"><i class="ti ti-microphone${K.voice ? '' : '-off'}"></i>${K.voice ? '音声オン' : '音声で操作'}</button>` : ''}
      <button class="btn line sm" id="kSpeak" aria-label="読み上げる"><i class="ti ti-volume"></i></button>
    </div>
    <div class="timers" id="kTimers" hidden></div>
    ${K.voice ? '<p class="hint" style="margin:4px 0 0">「次」「戻って」「もう一回」「材料は？」「タイマー3分」「動画見せて」で操作。「みりんないけど何で代用できる？」のように聞けば答えます</p>' : ''}
    <div class="cook-body">
      <div class="cook-ing ${K.fold ? 'fold' : ''}" id="kIng"><div class="section-h row gap8 wrap" style="margin-top:4px">材料 ${servHtml(r)}<span class="muted small">使ったら押して印を</span></div>${servNote(r)}${ings}</div>
      <div class="cook-step">
        <div class="row between"><span class="count">手順 ${K.i + 1} / ${steps.length}${stepServ(r, q, esc)}</span><button class="btn ghost sm cook-ing-toggle" id="kIngT"><i class="ti ti-list"></i>${K.fold ? '材料を見る' : '材料を隠す'}</button></div>
        <div class="cook-dots">${steps.map((_, k) => `<span class="${k <= K.i ? 'on' : ''}"></span>`).join('')}</div>
        <div class="k-stage"><div class="k-media">${K.video ? `<div class="cook-video" id="kVideoSlot"></div><div class="row gap8" style="margin:-4px 0 10px"><button class="btn line sm" id="kReplay"><i class="ti ti-rotate"></i>もう一度</button>${stepTime(r, K.i) != null ? '<button class="btn line sm" id="kHere"><i class="ti ti-pin"></i>ここから始める</button>' : ''}${K.muted !== false ? '<button class="btn soft sm" id="kUnmute"><i class="ti ti-volume"></i>音を出す</button>' : ''}</div>` : stepImgUrl(r, K.i) ? `<img class="cook-img" src="${esc(stepImgUrl(r, K.i))}" alt="">` : ''}</div><div class="k-side">
        <div class="txt" aria-live="polite">${stepWithAmounts(s, stepAmounts(q)[K.i], esc)}</div>
        ${r.video_id && r.source === 'youtube' ? `<button class="btn line sm" id="kVideo" style="margin-bottom:10px"><i class="ti ti-${K.video ? 'player-stop' : 'brand-youtube'}"></i>${K.video ? '動画を閉じる' : 'この場面を動画で見る'}</button>` : ''}
        <button class="cook-hush" id="kHush" hidden><i class="ti ti-hand-stop"></i>止めて話す</button><div class="cook-talk" id="kTalk" hidden></div>
        ${durs.length ? `<div class="row gap8 wrap" style="margin-bottom:10px">${durs.map((d) => { const on = T.list.some((x) => x.key === stepKey(d)); return `<button class="btn ${on ? 'line' : 'soft'}" data-tset="${d}"><i class="ti ti-alarm${on ? '-off' : ''}"></i>${on ? `${durLabel(d)}を止める` : `タイマー ${durLabel(d)}`}</button>`; }).join('')}</div>` : ''}
        </div></div>
        <div class="cook-nav">
          <button class="btn line" id="kPrev" ${K.i === 0 ? 'disabled' : ''}><i class="ti ti-chevron-left"></i>戻る</button>
          ${K.i < steps.length - 1 ? '<button class="btn primary" id="kNext">次へ<i class="ti ti-chevron-right"></i></button>' : '<button class="btn honey" id="kDone"><i class="ti ti-check"></i>できた！記録する</button>'}
        </div>
      </div>
    </div>`;
  $('#kClose').onclick = closeCook;
  $('#kPrev').onclick = () => go(-1);
  if ($('#kNext')) $('#kNext').onclick = () => go(1);
  if ($('#kDone')) $('#kDone').onclick = () => { const id = K.r.id; closeCook(); openCookForm(id); };
  $('#kSpeak').onclick = () => speak(stepSpeech(q, K.i));
  if ($('#kVideo')) $('#kVideo').onclick = () => (K.video ? hideVideo() : showVideo());
  if ($('#kVoice')) $('#kVoice').onclick = () => (K.voice ? voiceOff() : voiceOn());
  $('#kHush').onclick = () => { hush(); if (K.voice && !K.rec) listen(); };
  renderTalkState();
  $$('[data-tset]', $('#cook')).forEach((b) => b.onclick = () => {
    const d = Number(b.dataset.tset), run = T.list.find((x) => x.key === stepKey(d));
    if (run) { stopTimer(run.id); toast('タイマーを止めました'); } else startTimer(d, `手順${K.i + 1}`, stepKey(d));
  });
  bindServ($('#cook'), r, renderCook);
  $('#kIngT').onclick = () => { K.fold = !K.fold; renderCook(); };
  $$('[data-ck]', $('#cook')).forEach((b) => b.onclick = () => { const k = Number(b.dataset.ck); K.done.has(k) ? K.done.delete(k) : K.done.add(k); renderCook(); });
  if ($('#kReplay')) $('#kReplay').onclick = () => { try { K.yt.seekTo(sceneAt(), true); K.yt.playVideo(); } catch { /* 準備中 */ } };
  // 場面がずれていたら、動画を合う位置まで動かして「ここから始める」で直せる（ふたりとも同じ位置になる）
  if ($('#kHere')) $('#kHere').onclick = async () => {
    let now; try { now = Math.floor(K.yt.getCurrentTime()); } catch { return; }
    const x = K.r.step_times; x.t = x.t.slice(); x.t[K.i] = now; x.v = 2;
    const { error } = await sb.from('recipes').update({ step_times: x }).eq('id', K.r.id);
    toast(error ? '保存できませんでした' : `手順${K.i + 1}は ${Math.floor(now / 60)}:${String(now % 60).padStart(2, '0')} からにしました`);
  };
  if ($('#kUnmute')) $('#kUnmute').onclick = (e) => { e.stopPropagation(); localStorage.setItem('recipe-vsound', 'on'); try { K.yt?.unMute(); K.yt?.setVolume(100); if (!K.speaking) K.yt?.playVideo(); } catch { /* まだ準備中 */ } K.muted = false; renderCook(); };
  renderTimers(); renderTalk(); placeVideo();
}
function go(d) {
  const n = (K.r.steps || []).length;
  const to = Math.max(0, Math.min(n - 1, K.i + d));
  if (to === K.i) { if (d > 0) speak('最後の手順です'); return; }
  K.i = to;
  K.video = false;                      // 動画は頼まれたときだけ。次の手順では 絵と読み上げに戻る
  if (K.voice) speak(stepSpeech(scaled(K.r), K.i));
  renderCook();
}
// 動画は「動画で見る」ボタンか「動画見せて」と言ったときだけ、その手順の場面の頭から流す
async function showVideo() {
  if (!K.r?.video_id || K.r.source !== 'youtube') { if (K.voice) speak('このレシピには動画がありません'); return; }
  hush(); K.video = true; K.vStep = null; renderCook();
  if (stepTime(K.r, K.i) != null) return;
  // 場面探しは AI が混むと何分もかかるので、待たずに だいたいの位置から流しておき、見つかったら合わせる
  const r0 = K.r, i0 = K.i, t0 = Date.now();
  toast('だいたいの位置から流します。場面を探しています');
  await loadTimes(r0);
  if (K.r !== r0 || K.i !== i0 || !K.video) return;
  const t = stepTime(r0, i0);
  if (t == null) { toast('場面は見つけられませんでした。動画はそのまま見られます'); return; }
  if (Date.now() - t0 > 30000) { toast('場面が見つかりました。「もう一度」でそこに飛びます'); return; }   // 見入っているころに急に飛ばさない
  try { K.yt.seekTo(t, true); } catch { /* 準備中なら onReady で合わせる */ }
}
function hideVideo() { K.video = false; renderCook(); }
// 料理モードの動画：プレーヤーは1つだけ作って使い回す（手順を進めても 押し直さずに次の場面へ飛ぶ）
// iPhone は音ありの自動再生ができないので、はじめは消音で再生し「動画の音を出す」で音を出す
let ytReady = null;
function loadYT() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!ytReady) ytReady = new Promise((res) => {
    window.onYouTubeIframeAPIReady = () => res(window.YT);
    const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(sc);
  });
  return ytReady;
}
async function placeVideo() {
  const slot = $('#kVideoSlot');
  if (!K.video || !slot) { if (K.vbox) K.vbox.style.display = 'none'; try { K.yt?.pauseVideo(); } catch { /* なし */ } return; }
  const t = sceneAt();
  if (!K.vbox) {
    K.vbox = document.createElement('div'); K.vbox.className = 'vid-float';
    K.vbox.innerHTML = '<div id="kYT"></div>'; document.body.appendChild(K.vbox);
    K.vStep = K.i; K.muted = true;
    const box = K.vbox, YT = await loadYT();
    if (K.vbox !== box || !K.r) return;     // 準備のあいだに閉じられた
    K.yt = new YT.Player('kYT', {
      videoId: K.r.video_id, host: 'https://www.youtube-nocookie.com',
      playerVars: { start: t, autoplay: 1, mute: 1, playsinline: 1, rel: 0, modestbranding: 1 },
      events: {
        onReady: (e) => {
          e.target.mute();
          if (!K.video || !K.r) { e.target.pauseVideo(); K.vStep = null; return; }   // 準備のあいだに次の手順へ進んだ
          if (sceneAt() !== t) e.target.seekTo(sceneAt(), true);
          K.vStep = K.i;
          if (K.speaking) { e.target.pauseVideo(); K.vHold = true; } else e.target.playVideo();
          wantSound();
        },
        // 画面に出ていないのに動き出したら すぐ止める
        onStateChange: (e) => { if (e.data === 1 && !K.video) e.target.pauseVideo(); },
      },
    });
  } else if (K.vStep !== K.i) {
    K.vStep = K.i;
    try { K.yt.seekTo(t, true); if (K.speaking) { K.yt.pauseVideo(); K.vHold = true; } else K.yt.playVideo(); } catch { /* 準備中 */ }
  }
  K.vbox.style.display = '';
  fitVideo();
}
function fitVideo() {
  const slot = $('#kVideoSlot'); if (!slot || !K.vbox) return;
  const r = slot.getBoundingClientRect();
  Object.assign(K.vbox.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
}
// この手順の場面が終わったら止める（次の手順の場面までは進まない）
function sceneAt() { return stepTime(K.r, K.i) ?? roughTime(K.r, K.i); }
function sceneEnd() { if (!K.r || stepTime(K.r, K.i) == null) return null; const ts = (K.r?.step_times?.t || []), a = ts[K.i]; const b = ts.slice(K.i + 1).find((x) => x != null && x > a); return b ?? null; }
setInterval(() => {
  if (!K.yt || !K.video || typeof K.yt.getCurrentTime !== 'function') return;
  const end = sceneEnd(); if (end == null) return;
  try { if (K.yt.getPlayerState() === 1 && K.yt.getCurrentTime() >= end - 0.3) { K.yt.pauseVideo(); K.yt.seekTo(Math.max(0, end - 0.5), true); } } catch { /* なし */ }
}, 300);
// 読み上げ中は動画を止めておき、読み終わったら この手順の頭から流す（声と動画が重ならない）
function holdVideo() {
  if (!K.yt || !K.video || typeof K.yt.pauseVideo !== 'function') return;
  try { K.yt.pauseVideo(); K.vHold = true; } catch { /* 準備中 */ }
}
function resumeVideo() {
  if (!K.vHold) return;
  setTimeout(() => {
    if (K.speaking || !K.vHold) return;
    K.vHold = false;
    if (!K.yt || !K.video) return;
    try { K.yt.seekTo(sceneAt(), true); K.yt.playVideo(); wantSound(); } catch { /* 準備中 */ }
  }, 350);
}
// 動画の音：一度「音を出す」を押したら次からは自動で音あり。端末に止められたら消音のまま流して ボタンを出す
function wantSound() {
  if (localStorage.getItem('recipe-vsound') === 'off' || !K.video || !K.yt || typeof K.yt.unMute !== 'function') return;
  try { K.yt.unMute(); K.yt.setVolume(100); } catch { return; }
  setTimeout(() => {
    if (!K.video || !K.r) return;
    try {
      const st = K.yt.getPlayerState();
      if (K.yt.isMuted() || (st === 2 && !K.vHold && !sceneDone())) { K.yt.mute(); if (!K.vHold) K.yt.playVideo(); if (K.muted !== true) { K.muted = true; renderCook(); } return; }
      if (K.muted !== false) { K.muted = false; renderCook(); }
    } catch { /* なし */ }
  }, 700);
}
function sceneDone() { try { const e = sceneEnd(); return e != null && K.yt.getCurrentTime() >= e - 0.6; } catch { return false; } }
function dropVideo() { try { K.yt?.destroy(); } catch { /* なし */ } K.yt = null; if (K.vbox) K.vbox.remove(); K.vbox = null; K.vStep = null; K.vHold = false; }
window.addEventListener('resize', fitVideo);
document.addEventListener('scroll', fitVideo, true);
function closeCook() {
  voiceOff(); window.speechSynthesis?.cancel(); K.video = false; dropVideo();
  if (K.wake) { K.wake.release().catch(() => {}); K.wake = null; }
  const id = K.r?.id; K.r = null;
  $('#cook').hidden = true; $('#cook').innerHTML = '';
  if (id) openRecipe(id);
  renderTimers();
}

// 読み上げ（自分の声を聞き取らないよう、話している間は聞き取りを止める）
function speak(text) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(speakable(text, K.r ? scaledYomi(K.yomi, K.r, scaled(K.r)) : K.yomi));
  u.lang = 'ja-JP';
  const v = pickVoice(); if (v) u.voice = v;
  u.rate = Number(localStorage.getItem('recipe-voice-rate') || 1.05); u.pitch = 1.05;
  // 話している間も聞き取りは止めない（割り込めるように）。自分の声を拾ったものは echo() で捨てる
  K.speaking = true; K.said = u.text; renderTalkState(); holdVideo();
  u.onend = u.onerror = () => { if (K.said !== u.text) return; K.speaking = false; renderTalkState(); resumeVideo(); if (K.voice && !K.rec) setTimeout(listen, 200); };
  window.speechSynthesis.speak(u);
  if (K.voice && !K.rec) listen();
}
function voiceOn() {
  if (!SR) { toast('この端末では音声操作が使えません'); return; }
  K.voice = true; renderCook();
  speak(`音声操作をはじめます。手順${K.i + 1}。${stepSpeech(scaled(K.r), K.i)}`);
}
function voiceOff() {
  K.voice = false; hush();
  try { K.rec && K.rec.abort(); } catch { /* 止まっている */ }
  K.rec = null;
  if (K.r) renderCook();
}
function listen() {
  if (!K.voice || !K.r) return;
  try { K.rec && K.rec.abort(); } catch { /* 止まっている */ }
  const rec = new SR();
  rec.lang = 'ja-JP'; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 3;
  rec.onresult = (e) => {
    const res = e.results[e.results.length - 1];
    const alts = [...res].map((a) => a.transcript.trim()).filter(Boolean);
    if (!alts.length) return;
    if (K.speaking) {
      if (echo(alts[0], K.said)) return;                       // 自分の読み上げを拾っただけ
      if (isStop(alts[0])) { hush(); return; }        // 「ストップ」「待って」はすぐ止める
      if (!res.isFinal) return;
      hush();                                                  // ほかの言葉は 言い終わってから割り込む
    } else if (!res.isFinal) return;
    command(alts);
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { K.voice = false; renderCook(); toast('マイクが使えません。設定でマイクを許可してください', null, null, 5000); }
  };
  rec.onend = () => { if (K.rec === rec) { K.rec = null; if (K.voice) setTimeout(listen, 300); } };
  K.rec = rec;
  try { rec.start(); } catch { /* すでに聞き取り中 */ }
}
// 読み上げ中の割り込み
function hush() { K.said = ''; K.speaking = false; try { speechSynthesis.cancel(); } catch { /* なし */ } renderTalkState(); resumeVideo(); }
// 読み上げ中は「タップで止めて話す」ボタンを出す（聞き取りが止まる端末でも割り込めるように）
function renderTalkState() {
  const b = $('#kHush'); if (!b) return;
  b.hidden = !K.speaking;
}
function command(alts) {
  if (!K.r) return;
  // いちばん確からしい聞き取りを使い、意味がとれないときだけ ほかの候補の中の操作のことばを見る
  const it = cookIntent(alts[0]) || alts.slice(1).map(cookIntent).find((x) => x && x.k !== 'ask'); if (!it) return;
  const steps = scaled(K.r).steps || [], ringing = T.list.filter((x) => x.rang);
  if (ringing.length && (it.k === 'stop' || it.k === 'timerStop')) { hush(); ringing.forEach((x) => stopTimer(x.id)); return; }
  const named = it.name ? T.list.filter((x) => x.label.includes(it.name)) : [];
  switch (it.k) {
    case 'stop': hush(); return;
    case 'timer': {
      const sec = it.sec || durations(steps[K.i])[0];
      if (!sec) { speak('何分のタイマーですか。タイマー3分、のように言ってください'); return; }
      startTimer(sec, it.name || `手順${K.i + 1}`, it.sec ? null : stepKey(sec)); speak(`${it.name ? it.name + 'の' : ''}${durLabel(sec)}のタイマーをセットしました`); return;
    }
    case 'timerStop': {
      const hit = it.all ? [...T.list] : named.length ? named : T.list.length === 1 ? [...T.list] : [];
      if (!T.list.length) speak('動いているタイマーはありません');
      else if (!hit.length) speak(`${T.list.map((x) => x.label).join('、')}が動いています。どれを止めますか。全部止めて、でも大丈夫です`);
      else { hit.forEach((x) => stopTimer(x.id)); speak('タイマーを止めました'); }
      return;
    }
    case 'timerLeft': {
      const show = named.length ? named : T.list;
      speak(show.length ? show.map((x) => `${show.length > 1 || named.length ? x.label + 'は、' : ''}あと${durLabel(timerLeft(x))}`).join('。') + 'です' : '動いているタイマーはありません'); return;
    }
    case 'video': showVideo(); return;
    case 'videoOff': hideVideo(); return;
    case 'ings': speak((scaled(K.r).ingredients || []).map((i) => `${i.name} ${i.qty}`).join('、')); return;
    case 'first': K.i = 0; K.video = false; renderCook(); speak(stepSpeech(scaled(K.r), 0)); return;
    case 'next': go(1); return;
    case 'back': go(-1); return;
    case 'again': speak(stepSpeech(scaled(K.r), K.i)); return;
    case 'end': speak('料理モードを終わります'); setTimeout(closeCook, 1200); return;
    case 'ask': askVoice(alts[0]); return;      // 操作でなければ 会話として AI に聞く
  }
}
// 料理中の会話（ジャービス）
async function askVoice(q) {
  const r = K.r; if (!r) return;
  K.talk = K.talk || [];
  K.talk.push({ role: 'user', text: q }); renderTalk(true);
  try {
    const { reply } = await ai({ action: 'chat', voice: true, step: K.i, message: q, history: K.talk.slice(-10, -1), have: S.pantry.map((p) => p.name), recipe: scaled(r) });
    if (K.r !== r) return;
    K.talk.push({ role: 'ai', text: reply }); renderTalk();
    speak(reply);
    sb.from('recipe_chats').insert([{ recipe_id: r.id, role: 'user', text: q }, { recipe_id: r.id, role: 'ai', text: reply }]).then(({ error }) => error && console.error(error));
  } catch (err) { K.talk.push({ role: 'ai', text: '答えられませんでした' }); renderTalk(); speak('ごめんなさい、いま答えられませんでした'); }
}
function renderTalk(wait = false) {
  const el = $('#kTalk'); if (!el) return;
  const last = (K.talk || []).slice(-2);
  el.hidden = !last.length;
  el.innerHTML = last.map((m) => msgHtml(m)).join('') + (wait ? msgHtml({ role: 'ai', text: '考えています…', wait: true }) : '');
}
/* ---------- タイマー（いくつでも。料理モードを閉じても、開き直しても続く） ---------- */
const T = { list: [], tick: null, ac: null, ring: null, seq: 0 };
const stepKey = (sec) => `${K.r?.id}:${K.i}:${sec}`;
const timerLeft = (x) => Math.max(0, Math.ceil((x.end - Date.now()) / 1000));
function saveTimers() { try { localStorage.setItem('recipe-timers', JSON.stringify(T.list)); } catch { /* 保存できなくても動く */ } }
function loadTimers() {
  try { T.list = (JSON.parse(localStorage.getItem('recipe-timers')) || []).filter((x) => x.end > Date.now() - 3600000); } catch { T.list = []; }
  runTimers();
}
function runTimers() {
  clearInterval(T.tick); T.tick = T.list.length ? setInterval(tickTimers, 500) : null;
  renderTimers(); tickTimers();
}
function startTimer(sec, label, key = null) {
  unlockAudio();
  T.list.push({ id: `${Date.now()}-${++T.seq}`, end: Date.now() + sec * 1000, sec, label, key, rang: false });
  T.list.sort((a, b) => a.end - b.end);
  saveTimers(); runTimers(); if (K.r) renderCook();
}
function stopTimer(id) {
  T.list = T.list.filter((x) => x.id !== id);
  if (!T.list.some((x) => x.rang)) stopRing();
  saveTimers(); runTimers(); if (K.r) renderCook();
}
function tickTimers() {
  for (const x of T.list) if (!x.rang && x.end <= Date.now()) {
    x.rang = true; saveTimers(); renderTimers();
    navigator.vibrate?.([300, 150, 300]);
    startRing(); setTimeout(() => { if (T.list.includes(x)) speak(`${x.label}、${durLabel(x.sec)}のタイマーが終わりました`); }, 1300);
  }
  $$('[data-tleft]').forEach((b) => { const x = T.list.find((y) => y.id === b.dataset.tleft); if (x) b.textContent = x.rang ? '終わり！' : clock(timerLeft(x)); });
}
// 料理モードの中では上の列に、それ以外の画面では画面の上に出す
function renderTimers() {
  const inCook = !$('#cook').hidden, bar = $('#timerBar'), row = $('#kTimers');
  const html = T.list.map((x) => `<button class="cook-timer${x.rang ? ' rang' : ''}" data-tstop="${x.id}" aria-label="${esc(x.label)}のタイマーを止める"><i class="ti ti-alarm"></i><span class="lb">${esc(x.label)}</span><b data-tleft="${x.id}">${x.rang ? '終わり！' : clock(timerLeft(x))}</b><span class="x"><i class="ti ti-x"></i><span class="w">止める</span></span></button>`).join('');
  bar.innerHTML = inCook ? '' : html; bar.hidden = inCook || !T.list.length;
  if (row) { row.innerHTML = html; row.hidden = !T.list.length; }
  $$('[data-tstop]').forEach((b) => b.onclick = () => { const x = T.list.find((y) => y.id === b.dataset.tstop); if (x?.rang) hush(); stopTimer(b.dataset.tstop); });
  fitVideo();
}
// 音：iPhone は一度画面を触ってからでないと鳴らせないので、触ったときに準備しておく
function unlockAudio() {
  try { T.ac = T.ac || new (window.AudioContext || window.webkitAudioContext)(); if (T.ac.state !== 'running') T.ac.resume().catch(() => {}); } catch { /* 音が出せない端末 */ }
}
document.addEventListener('pointerdown', () => { if (T.list.length) unlockAudio(); }, true);
function beep() {
  const ac = T.ac; if (!ac) return;
  [0, 0.22, 0.44].forEach((d) => {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + d;
    o.type = 'triangle'; o.frequency.value = 1046; o.connect(g); g.connect(ac.destination);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.6, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.start(t); o.stop(t + 0.2);
  });
}
// 止めるまで1分間くり返す。しゃべっているあいだは鳴らさない
function startRing() {
  stopRing(); const until = Date.now() + 60000; beep();
  T.ring = setInterval(() => { if (Date.now() > until) stopRing(); else if (!K.speaking) beep(); }, 2500);
}
function stopRing() { clearInterval(T.ring); T.ring = null; }

/* ---------- 設定 ---------- */
function openSettings() {
  const me = S.profiles.find((p) => p.id === S.user.id) || {};
  openSheet(`<div class="sheet-title"><h2>設定</h2>${closeBtn}</div>
    <div class="form">
      <label class="field"><span>表示名（おみせ帖と共通）</span><input id="sName" value="${esc(me.display_name || '')}" placeholder="例：ひとちゃん"></label>
      <button class="btn primary block" id="sSave">保存</button>
      <div class="section-h">読み上げの声（料理モード）</div>
      <label class="field"><span>声</span><select id="sVoice"></select></label>
      <label class="field"><span>話す速さ</span><select id="sRate"><option value="0.95">ゆっくり</option><option value="1.05">ふつう</option><option value="1.15">はやめ</option></select></label>
      <button class="btn line block" id="sVoiceTest" type="button"><i class="ti ti-volume"></i>試しに聞く</button>
      <button class="btn line block" id="sBeepTest" type="button"><i class="ti ti-alarm"></i>タイマーの音を試す</button>
      <p class="hint">タイマーは、この画面を開いているあいだだけ鳴ります。画面を消したり別のアプリに移ったりすると、戻ってきたときに知らせます。</p>
      <p class="hint">iPhone・iPad は「設定」→「アクセシビリティ」→「読み上げコンテンツ」→「声」→「日本語」で、「Kyoko（拡張）」や「O-ren（拡張）」などをダウンロードすると、ぐっと自然な声になります。ダウンロードしたら、ここで選んでください。</p>
      <div class="section-h">ゲスト用リンク（見るだけ）</div>
      <div id="sGuest" class="form"><p class="hint">確認しています…</p></div>
      <div class="section-h">共有ボタンから入れる（iPhone のショートカット）</div>
      <ol class="small" style="margin:0;padding-left:1.3em;line-height:1.8">
        <li>ショートカット アプリで「＋」→ 名前を「レシピ帖に追加」にする</li>
        <li>詳細で「共有シートに表示」をオンにし、受け取るものを「URL」と「テキスト」にする</li>
        <li>アクション「URL」に <code style="word-break:break-all">${esc(location.origin + location.pathname)}?share=</code> と入れ、続けて「ショートカットの入力」を入れる</li>
        <li>アクション「URL を開く」を足す</li>
      </ol>
      <p class="hint">YouTube やインスタの共有ボタン →「レシピ帖に追加」で、そのまま読み取りがはじまります。</p>
      <a class="btn line block" href="../"><i class="ti ti-map-pin"></i>おみせ帖をひらく</a>
      <button class="btn ghost block" id="sOut"><i class="ti ti-logout"></i>ログアウト</button>
      <p class="hint" style="text-align:center">レシピ帖 v0.1</p>
    </div>`, { type: 'settings' });
  renderGuest();
  $('#sSave').onclick = async () => {
    const { error } = await sb.from('profiles').upsert({ id: S.user.id, display_name: $('#sName').value.trim() });
    if (error) { toast('保存できませんでした'); return; }
    await loadAll(); closeSheet(); toast('保存しました');
  };
  const fillVoices = () => {
    const vs = jaVoices(), cur = pickVoice();
    $('#sVoice').innerHTML = vs.length ? vs.sort((a, b) => voiceRank(b) - voiceRank(a)).map((v) => `<option value="${esc(v.voiceURI)}"${cur && v.voiceURI === cur.voiceURI ? ' selected' : ''}>${esc(v.name)}${voiceRank(v) >= 2 ? '（きれい）' : ''}</option>`).join('') : '<option>この端末には日本語の声がありません</option>';
  };
  fillVoices(); if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = fillVoices;
  $('#sRate').value = localStorage.getItem('recipe-voice-rate') || '1.05';
  $('#sVoice').onchange = () => localStorage.setItem('recipe-voice', $('#sVoice').value);
  $('#sRate').onchange = () => localStorage.setItem('recipe-voice-rate', $('#sRate').value);
  $('#sVoiceTest').onclick = () => speak('手順2。フライパンにごま油を熱して、豚バラを中火で3分焼きます。焼き色がついたら、長ネギを加えてください。');
  $('#sBeepTest').onclick = () => { unlockAudio(); beep(); };
  $('#sOut').onclick = () => sb.auth.signOut();
}

/* ---------- ゲスト用リンク（家族などに見せる。レシピと点数だけ・変更はできない） ---------- */
const guestUrl = (token) => new URL('guest/?openExternalBrowser=1', location.origin + location.pathname.replace(/[^/]*$/, '')).href + '#k=' + token;
async function renderGuest() {
  const { data, error } = await sb.from('guest_link').select('token').maybeSingle();
  const box = $('#sGuest'); if (!box) return;
  if (error) { console.error(error); box.innerHTML = '<p class="hint">確認できませんでした。通信を確認して、設定を開き直してください。</p>'; return; }
  const about = '<p class="hint">作ったレシピと作りたいレシピ、ふたりの点数だけが見られます。感想・メモ・食べた日・星は見えません。追加や評価もできません。</p>';
  box.innerHTML = data ? `${about}
      <button class="btn primary block" id="gSend" type="button"><i class="ti ti-share"></i>リンクを送る</button>
      <a class="btn line block" href="${esc(guestUrl(data.token))}"><i class="ti ti-eye"></i>ゲストの画面を見てみる</a>
      <div class="btn-pair"><button class="btn line sm" id="gRenew" type="button"><i class="ti ti-refresh"></i>作り直す</button><button class="btn line sm" id="gStop" type="button"><i class="ti ti-link-off"></i>共有をやめる</button></div>
      <p class="hint">リンクを知っている人は誰でも見られます。広まってしまったら「作り直す」で、前のリンクを使えなくできます。</p>`
    : `${about}<button class="btn soft block" id="gMake" type="button"><i class="ti ti-link-plus"></i>リンクを作る</button>`;
  const make = async (msg) => {
    const token = [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, '0')).join('');
    const { error: e } = await sb.from('guest_link').upsert({ id: 1, token, created_at: new Date().toISOString() });
    if (e) { console.error(e); toast('リンクを作れませんでした'); return; }
    toast(msg); renderGuest();
  };
  if (!data) { $('#gMake').onclick = (e) => { e.currentTarget.disabled = true; make('リンクを作りました').finally(() => { if ($('#gMake')) $('#gMake').disabled = false; }); }; return; }
  const url = guestUrl(data.token);
  $('#gSend').onclick = async () => {
    if (navigator.share) { try { await navigator.share({ title: 'レシピ帖', url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); toast('リンクをコピーしました'); } catch { prompt('このリンクをコピーしてください', url); }
  };
  $('#gRenew').onclick = () => { if (confirm('リンクを作り直しますか？前に送ったリンクは使えなくなります。')) make('作り直しました。新しいリンクを送ってください'); };
  $('#gStop').onclick = async () => {
    if (!confirm('共有をやめますか？送ったリンクは使えなくなります。')) return;
    const { error: e } = await sb.from('guest_link').delete().eq('id', 1);
    if (e) { console.error(e); toast('やめられませんでした'); return; }
    toast('共有をやめました'); renderGuest();
  };
}

init();
loadTimers();

autoUpdate(() => $('#sheet').hidden && $('#cook').hidden && $('#toast').hidden && !S.dirty && !keeping && !T.list.length && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || ''));
