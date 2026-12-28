/* 丸の内昼めし帖 v0.2：画面。おすすめの計算は pick.js、記録と写真は record.js */
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// お試し（?demo=1）は手元の localhost だけ。本物のデータにはさわらない
const DEMO = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('demo');
const cfg = window.GOHAN_CONFIG; if (DEMO) cfg.googleMapsKey = '';
const sb = DEMO ? null : supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem('hirumeshi-' + k)) ?? d; } catch { return d; } }, set(k, v) { localStorage.setItem('hirumeshi-' + k, JSON.stringify(v)); } };
const STATION = { name: '東京駅 丸の内北口', lat: 35.6826, lng: 139.7655 };
const AREAS = ['丸の内', '大手町', '八重洲', '駅ナカ', '有楽町', '日本橋', '京橋', '銀座', '神田', '神保町', 'その他'];
const S = { user: null, shops: [], logs: [], view: 'home', home: ls.get('home', null), back: null, people: 2, indoor: false, takeout: false, luxury: false, skip: new Set(), q: '', area: '', filter: 'all', sort: ls.get('sort', 'near'), mapFilter: 'all', urls: {}, logTab: 'week', month: null, day: null, busy: false, retried: new Set(), gone: new Set(), dirty: false, input: false, me: null };

/* ---------- 時刻 ---------- */
const nowDate = () => { const t = DEMO && new URLSearchParams(location.search).get('t'); return t ? new Date(t) : new Date(); };
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => ymd(nowDate());
const nowMin = () => { const d = nowDate(); return d.getHours() * 60 + d.getMinutes(); };
const md = (s) => { const [, m, d] = s.split('-').map(Number); return `${m}月${d}日`; };
const wdOf = (s) => new Date(s + 'T12:00').getDay();
// 平日の10:00〜14:30は「いま」、それ以外は次の平日の昼（11:45に出る）を下見する
function lunchAt() {
  const d = nowDate(), n = nowMin(), work = d.getDay() % 6 !== 0; if (work && n >= 600 && n <= 870) return { sim: false, now: n, date: today(), wd: d.getDay(), label: 'きょう' };
  const x = new Date(d); if (!work || n > 870) do x.setDate(x.getDate() + 1); while (x.getDay() % 6 === 0);
  const k = dayDiff(today(), ymd(x)); return { sim: true, now: 705, date: ymd(x), wd: x.getDay(), label: k === 0 ? 'きょう' : k === 1 ? 'あした' : WDJ[x.getDay()] + '曜' };
}
const back = () => S.back ?? Math.ceil((lunchAt().now + 60) / 5) * 5;

/* ---------- データ ---------- */
const db = {
  async load() {
    if (DEMO) return { shops: ls.get('demo-shops', []), logs: ls.get('demo-logs', []) };
    const [a, b] = await Promise.all([sb.from('lunch_shops').select('*').order('created_at'), sb.from('lunch_logs').select('*').order('ate_on', { ascending: false }).limit(1000)]);
    if (a.error || b.error) throw a.error || b.error;
    return { shops: a.data, logs: b.data };
  },
  async insert(t, rows) {
    if (DEMO) { const out = rows.map((r) => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...r })); S[t].push(...out); this.keep(); return out; }
    const { data, error } = await sb.from('lunch_' + t).insert(rows).select(); if (error) throw error;
    S[t].push(...data); this.keep(); return data;
  },
  async update(t, id, patch) {
    if (!DEMO) { const { error } = await sb.from('lunch_' + t).update(patch).eq('id', id); if (error) throw error; }
    const x = S[t].find((r) => r.id === id); if (x) Object.assign(x, patch); this.keep();
  },
  async remove(t, id) {
    if (!DEMO) { const { error } = await sb.from('lunch_' + t).delete().eq('id', id); if (error) throw error; }
    S[t] = S[t].filter((r) => r.id !== id); if (t === 'shops') S.logs = S.logs.filter((l) => l.shop_id !== id); this.keep();
  },
  // お試しは手元だけ。本物は、次にすぐ開けるようにスマホに控えを残す
  keep() { try { if (DEMO) { ls.set('demo-shops', S.shops); ls.set('demo-logs', S.logs); } else ls.set('snap', { uid: S.user.id, shops: S.shops, logs: S.logs }); } catch { /* 容量がなければ控えなし */ } },
};
async function fn(body) {
  if (DEMO) { if (window.demoFn) return window.demoFn(body); throw new Error('demo'); }
  const { data, error } = await sb.functions.invoke('find-place', { body }); if (error) throw error; return data;
}
const shop = (id) => S.shops.find((s) => s.id === id);
const byDate = (a, b) => b.ate_on.localeCompare(a.ate_on) || String(b.created_at).localeCompare(String(a.created_at));
const logsOf = (id) => S.logs.filter((l) => l.shop_id === id).sort(byDate);
const todayLog = () => S.logs.filter((l) => l.ate_on === today() && shop(l.shop_id)).sort(byDate)[0];
const pics = (l) => (l?.photos?.length ? l.photos : l?.photo ? [l.photo] : []);
async function guard(f, msg = '保存できませんでした。電波を確かめて、もう一度押してください') { try { return await f(); } catch (e) { console.warn(e); toast(msg); return null; } }

/* ---------- 部品 ---------- */
let tt, onGone = null;
function toast(msg, label, act, ms = label ? 6000 : 3200, expire = null) {
  const el = $('#toast'); clearTimeout(tt); if (onGone) { const f = onGone; onGone = null; f(); }
  el.innerHTML = `<span>${esc(msg)}</span>${label ? `<button>${esc(label)}</button>` : ''}`; el.hidden = false; onGone = expire;
  if (label) $('button', el).onclick = () => { clearTimeout(tt); onGone = null; el.hidden = true; act(); };
  tt = setTimeout(() => { el.hidden = true; const f = onGone; onGone = null; f?.(); }, ms);
}
window.addEventListener('pagehide', () => { const f = onGone; onGone = null; f?.(); });
// 消す：すぐ画面から外し、「元に戻す」が消えてから本当に消す
function removeLater(t, id, msg) {
  const rec = S[t].find((r) => r.id === id); if (!rec) return;
  const its = t === 'shops' ? logsOf(id) : [], files = (t === 'shops' ? its : [rec]).flatMap(pics);
  const undo = () => { S.gone.delete(id); if (!S[t].includes(rec)) S[t].push(rec); its.forEach((l) => { if (!S.logs.includes(l)) S.logs.push(l); }); if (t === 'shops') ls.set('hide', ls.get('hide', []).filter((n) => n !== rec.name)); render(); };
  S.gone.add(id); S[t] = S[t].filter((r) => r !== rec); if (t === 'shops') S.logs = S.logs.filter((l) => l.shop_id !== id);
  closeSheet(); render();
  toast(msg, '元に戻す', undo, 6000, async () => { try { await db.remove(t, id); dropPhotos(files); } catch (e) { console.warn(e); undo(); toast('消せませんでした。元に戻しました'); } });
}
let opener = null;
function openSheet(html, { input = false } = {}) {
  if ($('#sheet').hidden) opener = document.activeElement;
  S.input = input; if (!input) S.dirty = false;
  $('#sheetBody').innerHTML = html; $('#sheet').hidden = $('#backdrop').hidden = false; $('#sheet').style.transform = ''; $('#sheetBody').scrollTop = 0;
  $$('[data-close]', $('#sheet')).forEach((b) => b.onclick = askClose); $('#sheet').focus();
}
function closeSheet() { S.input = S.dirty = false; $('#sheet').hidden = $('#backdrop').hidden = true; $('#sheetBody').innerHTML = ''; if (opener?.isConnected) opener.focus(); }
// 書きかけなら、閉じる前にたずねる
function askClose() {
  $('#sheet').style.transform = '';
  if (!(S.input && S.dirty)) return closeSheet(); if ($('.pop-back')) return;
  const el = document.createElement('div'); el.className = 'pop-back';
  el.innerHTML = '<div class="pop" role="alertdialog" aria-modal="true" aria-label="まだ保存していません"><b>まだ保存していません</b><p>閉じると、書いた内容は消えます</p><button class="btn primary block" data-stay>続けて書く</button><button class="btn ghost block" data-leave>消して閉じる</button></div>';
  el.onclick = (e) => { if (e.target.closest('[data-leave]')) { el.remove(); closeSheet(); } else if (e.target === el || e.target.closest('[data-stay]')) el.remove(); };
  document.body.append(el); $('[data-stay]', el).focus();
}
['input', 'change'].forEach((ev) => $('#sheetBody').addEventListener(ev, (e) => { if (S.input && !['plQ', 'fq'].includes(e.target.id)) S.dirty = true; }));
// 上のつまみを下に引いて閉じる
{
  const g = $('#grip'), sh = $('#sheet'); let y0 = null, dy = 0;
  g.onpointerdown = (e) => { y0 = e.clientY; dy = 0; g.setPointerCapture(e.pointerId); };
  g.onpointermove = (e) => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); sh.style.transform = `translateY(${dy}px)`; };
  g.onpointerup = g.onpointercancel = () => { if (y0 == null) return; y0 = null; if (dy > 90) askClose(); else sh.style.transform = ''; };
}
const title = (t) => `<div class="sheet-title"><h2>${t}</h2><button class="icon-btn" data-close aria-label="閉じる"><i class="ti ti-x"></i></button></div>`;
const ICON = { 麺: 'soup', カレー: 'bowl-spoon', 魚: 'fish', 肉: 'meat', 弁当: 'package', パン: 'bread', 揚げ物: 'bowl-chopsticks', 和食: 'bowl-chopsticks', 中華: 'bowl-chopsticks' };
const smallUrl = (p) => S.urls[thumbPath(p)] || S.urls[p] || '', bigUrl = (p) => S.urls[p] || smallUrl(p);
const isG = (u) => /^https:\/\/[^/]*googleusercontent\.com\//.test(u || '');
const gSize = (u, w) => (isG(u) ? u.replace(/=[swh]\d[^/=]*$/, '') + `=w${w}` : u || '');
const ownPhoto = (s, f) => { for (const l of logsOf(s.id)) for (const p of pics(l)) if (f(p)) return f(p); return ''; };
const photoOf = (s, big) => ownPhoto(s, big ? bigUrl : smallUrl) || gSize(s.photo_url, big ? 1000 : 480);
const logPhoto = (l, s) => pics(l).map(smallUrl).find(Boolean) || photoOf(s);
// 写真が見つからなくても、何の店かわかるように
const EMOJI = [['🍜', /ラーメン|タンメン|つけ麺|担々|そば|うどん|麺/], ['🍛', /カレー/], ['🍕', /ピザ/], ['🍝', /パスタ|イタリア/], ['🍣', /寿司|鮨|海鮮/], ['🐟', /魚|うなぎ|鰻|あなご/], ['🍢', /焼き鳥|焼鳥|やきとり|おでん/], ['🍤', /天ぷら|天丼|かつ|揚げ|フライ/], ['🍔', /バーガー/], ['🥪', /サンド/], ['🥐', /パン|ベーカリー/], ['☕', /カフェ|喫茶/], ['🥩', /ステーキ|牛|肉|ハンバーグ/], ['🥟', /中華|中国|四川|餃子/], ['🍲', /タイ|ベトナム|韓国|アジア|エスニック|沖縄/], ['🍳', /洋食|オムライス|フレンチ|フランス|ビストロ/], ['🍱', /弁当|惣菜/], ['🍚', /和食|定食|食堂|丼/]];
const emoji = (s) => (EMOJI.find(([, r]) => r.test(s.genre || '')) || EMOJI.find(([, r]) => r.test(s.name || '')) || EMOJI.find(([, r]) => r.test(s.kind || '')) || ['🍽️'])[0];
// 写真がない店は、見えたときに Google から料理の写真を探して入れる（photos.js）
function ph(s, url = s.id ? photoOf(s) : '', cls = '') {
  const saved = s.id && !String(s.id).startsWith('seed:'), own = !!url; url ||= gSize(picOf(s.name), 480);
  const from = isG(url) ? (own && saved ? `data-shop="${s.id}"` : `data-pic="${esc(s.name)}"`) : '';
  return `<div class="ph ${cls}" ${url ? '' : `data-want="${esc(s.name)}" data-lat="${s.lat ?? ''}" data-lng="${s.lng ?? ''}" data-id="${saved ? s.id : ''}"`}><i class="em" aria-hidden="true">${emoji(s)}</i>${url ? `<img src="${esc(url)}" alt="${esc(s.name)}の料理" loading="lazy" ${from}>` : ''}</div>`;
}
// Google の写真リンクは期限が切れる。切れていたら1回だけ取り直す
document.addEventListener('error', async (e) => {
  const im = e.target; if (im.tagName !== 'IMG' || im.closest('.viewer')) return; const box = im.parentElement; im.remove(); picRetry(im.dataset.pic, box); if (!im.dataset.shop) return;
  const s = shop(im.dataset.shop); if (!s || !s.photo_url || DEMO || S.retried.has(s.id) || S.retried.size >= 8) return; S.retried.add(s.id);
  try { const p = await fn({ action: 'photo', name: s.name, lat: s.lat, lng: s.lng }); await db.update('shops', s.id, { photo_url: p?.url || null }); if (p?.url && $('#sheet').hidden) render(); } catch { /* 絵のまま */ }
}, true);
async function signPhotos() {
  if (DEMO) return; const need = S.logs.flatMap(pics).flatMap((p) => [p, thumbPath(p)]).filter((p) => !S.urls[p]);
  for (let i = 0; i < need.length; i += 200) { const { data } = await sb.storage.from('photos').createSignedUrls(need.slice(i, i + 200), 604800); (data || []).forEach((x) => { if (x.signedUrl && !x.error) S.urls[x.path] = x.signedUrl; }); }
}
// 写真を大きく見る（横に送る）
function openViewer(urls, i = 0) {
  const el = document.createElement('div'); el.className = 'viewer'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', '写真');
  el.innerHTML = `<div class="vw">${urls.map((u) => `<div><img src="${esc(u)}" alt=""></div>`).join('')}</div><button class="icon-btn" aria-label="閉じる"><i class="ti ti-x"></i></button>`;
  el.onclick = () => el.remove(); document.body.append(el); $('.vw', el).scrollLeft = i * innerWidth; $('button', el).focus();
}
const scoreOf = (s) => scoreIn(S.logs, s.id);
const scoreTag = (n) => (n != null ? `<span class="score">${n}<small>点</small></span>` : '');
function locate() {
  return new Promise((ok) => {
    if (!navigator.geolocation) { toast('この端末では現在地が使えません'); return ok(null); }
    navigator.geolocation.getCurrentPosition((p) => ok(S.me = { lat: p.coords.latitude, lng: p.coords.longitude }), () => { toast('現在地がわかりませんでした。位置情報の許可を確かめてください'); ok(null); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  });
}
const yen = (s) => (s.price ? `${s.price.toLocaleString()}円` : '値段は未確認');
const tripText = (t) => `${t.by === 'ride' ? '乗り物で' : '歩いて'}${t.sure ? '' : '約'}${t.min}分`;
const opts = () => { const L = lunchAt(); return { now: L.now, back: back(), today: L.date, wd: L.wd, sim: L.sim, label: L.label, pref: prefOf, taste: tasteOf(), again: ls.get('again', ['ラーメン']), home: S.home || STATION, logs: S.logs, indoor: S.indoor, takeout: S.takeout, luxury: S.luxury, people: S.people, skip: S.skip }; };
const gmaps = (s) => s.gmaps_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.name + ' ' + (s.address || s.area))}`;

/* ---------- 下調べした候補 ---------- */
// まだ登録していない下調べの店も、おすすめと一覧に出す。開いたときに登録する
function cands() {
  const hide = new Set(ls.get('hide', []));
  return SEED.filter((s) => !hide.has(s.name) && !S.shops.some((x) => nameEq(x.name, s.name))).map((s) => ({ ...s, id: 'seed:' + s.name }));
}
async function addSeed(id) {
  if (S.adding) return null; S.adding = true; const s = SEED.find((x) => 'seed:' + x.name === id);
  const rows = s && await guard(() => db.insert('shops', [{ ...s, photo_url: picOf(s.name) || null }]), 'お店を開けませんでした。電波を確かめてください'); S.adding = false; if (!rows) return null;
  const n = rows[0]; if (S.reasons?.[id]) S.reasons[n.id] = S.reasons[id];
  if (!DEMO) lookUp(n).then(() => { if (deck) return; if ($('#sheet').hidden) render(); else if (S.open === n.id && !S.input) openShop(n.id); }).catch(() => {});
  return n;
}
async function openSeed(id) { const n = await addSeed(id); if (n) { render(); openShop(n.id); } }

/* ---------- ホーム ---------- */
function pickCard(x, mini) {
  const s = x.shop, p = x.plan;
  return `<button class="card pick ${mini ? 'mini' : ''}" data-open="${s.id}">${ph(s, photoOf(s, !mini))}<span class="txt"><span><b>${esc(s.name)}${scoreOf(s) != null ? ` <em>${scoreOf(s)}点</em>` : ''}</b><span class="why" style="display:block">${esc(x.reason)}</span><span class="meta" style="display:block">${esc(s.area)}・${p.trip.min}分${mini ? '' : '・' + yen(s)}</span></span><span class="ret"><strong>${hhmm(p.ret)}</strong>に戻れる</span></span></button>`;
}
// 前の日と同じなので外した料理を、ひとこと知らせる
function skipNote(o) {
  const a = [...new Set(S.logs.filter((l) => dayDiff(l.ate_on, o.today) === 1 && shop(l.shop_id)).map((l) => ateDish(l, shop(l.shop_id))))].filter((d) => d !== 'その他' && !o.again.includes(d));
  return a.length ? `<p class="small muted skipnote">前の日に食べた「${a.map(esc).join('」「')}」は外しています</p>` : '';
}
function renderHome() {
  const el = $('#view-home'), d = nowDate(), o = opts(), t = todayLog();
  const head = `<p class="muted small">${d.getMonth() + 1}月${d.getDate()}日（${WDJ[d.getDay()]}） ${hhmm(nowMin())}</p><h2 class="hello">${t ? 'おかえりなさい' : `${o.label}何食べる？`}</h2>`;
  const swipeBtn = `<button class="card deckbtn" id="deckBtn"><span class="fan" aria-hidden="true"><i>🍛</i><i>🍣</i><i>🍜</i></span><span class="grow"><b>${t ? `${o.label}の昼を下見する` : 'カードでえらぶ'}</b><span class="small">右で行きたい、左で興味なし</span></span><i class="ti ti-chevron-right"></i></button>`;
  const noLook = S.shops.filter((s) => !s.looked_at).length;
  const look = noLook && !DEMO ? `<div class="card pad row between" style="margin-top:12px"><span class="small">${S.busy ? `お店を調べています…（残り${noLook}軒）` : `${noLook}軒は、場所・営業時間・写真がまだです`}</span>${S.busy ? '' : '<button class="btn soft" id="lookBtn">調べる</button>'}</div>` : '';
  let body;
  if (t) body = afterCard(t) + (o.sim ? swipeBtn : '') + look;
  else {
    const out = pick3([...S.shops, ...cands()], o);
    // 前もって決めておいた店を先頭に
    const fx = ls.get('fixed', null), fs = fx?.date === o.today && [...S.shops, ...cands()].find((s) => s.name === fx.name);
    if (fs) { const i = out.findIndex((x) => x.shop.id === fs.id); if (i >= 0) out.splice(i, 1); out.unshift({ shop: fs, plan: plan(fs, o), reason: '決めておいた店' }); out.length = Math.min(3, out.length); }
    const lux = S.logs.filter((l) => l.ate_on.slice(0, 7) === o.today.slice(0, 7) && isLux(shop(l.shop_id) || {})).length;
    body = `<div class="card pad stack"><div class="row between"><div class="when"><b>${hhmm(o.back)}</b> までに戻る・${S.people}人${o.sim ? `<span class="small muted" style="display:block">${o.label}の昼、${hhmm(o.now)}に出る場合の下見です</span>` : ''}</div><button class="btn soft" id="timeBtn">変える</button></div>
      <div class="chips"><button class="chip ${S.indoor ? 'on' : ''}" aria-pressed="${S.indoor}" data-tog="indoor">屋内で行く</button><button class="chip ${S.takeout ? 'on' : ''}" aria-pressed="${S.takeout}" data-tog="takeout">持ち帰り</button><button class="chip ${S.luxury ? 'on' : ''}" aria-pressed="${S.luxury}" data-tog="luxury">贅沢</button></div>
      ${S.luxury ? `<p class="small muted">2,000円を超えるお店だけ。今月の贅沢は${lux}回です</p>` : ''}</div>${swipeBtn}
      ${skipNote(o)}<div class="sec"><h3 class="section-h">${o.label}の${out.length || ''}${out.length ? '軒' : 'お店'}</h3>${out.length || S.skip.size ? `<button class="btn ghost" id="moreBtn">${out.length ? 'ほかの3軒' : '最初から見る'}</button>` : ''}</div>` +
      (out.length ? pickCard(out[0]) + (out.length > 1 ? `<div class="two" style="margin-top:10px">${out.slice(1).map((x) => pickCard(x, true)).join('')}</div>` : '')
        : `<div class="card empty"><p>${S.skip.size ? '条件に合うお店は、これで全部です。' : `${hhmm(o.back)}までに戻れて、条件に合うお店がありません。`}</p><button class="btn soft" id="time2">戻る時間を変える</button></div>`) + '<button class="card pad row recbtn" id="recBtn"><i class="ti ti-camera-plus"></i><span class="grow"><b>食べたら、写真から記録</b><span class="small muted">日時と近くのお店を読み取ります</span></span><i class="ti ti-chevron-right"></i></button>' + look;
    S.shown = out.map((x) => x.shop.id); S.reasons = Object.fromEntries(out.map((x) => [x.shop.id, x.reason]));
  }
  el.innerHTML = head + body;
  bindOpen(el); if (t) bindAfter(el, t); if ($('#recBtn')) $('#recBtn').onclick = openPlus;
  $$('[data-tog]', el).forEach((b) => b.onclick = () => { S[b.dataset.tog] = !S[b.dataset.tog]; S.skip.clear(); renderHome(); });
  const on = (id, f) => { const b = $(id, el); if (b) b.onclick = f; };
  on('#deckBtn', openDeck); on('#timeBtn', openTime); on('#time2', openTime); on('#lookBtn', lookUpAll);
  on('#moreBtn', () => { if (S.shown.length) S.shown.forEach((i) => S.skip.add(i)); else S.skip.clear(); renderHome(); });
}
const bindOpen = (el) => $$('[data-open]', el).forEach((b) => b.onclick = () => openShop(b.dataset.open));
function openTime() {
  const n = lunchAt().now, cur = back();
  const quick = [30, 45, 60, 90, 120].map((m) => [m, Math.ceil((n + m) / 5) * 5]);
  openSheet(title('何時に戻る？') + `<div class="chips">${quick.map(([m, v]) => `<button class="chip ${v === cur ? 'on' : ''}" data-v="${v}">${m < 60 ? m + '分' : m === 90 ? '1時間半' : m / 60 + '時間'}後（${hhmm(v)}）</button>`).join('')}</div>
    <label class="field"><span>時刻で決める</span><input type="time" id="backT" value="${hhmm(cur).padStart(5, '0')}"></label>
    <div class="field"><span>人数</span><div class="three">${[1, 2, 3].map((k) => `<button class="chip ${S.people === k ? 'on' : ''}" data-p="${k}">${k === 3 ? '3人以上' : k + '人'}</button>`).join('')}</div></div>
    <button class="btn primary block" id="timeOk">これで探す</button>`);
  const paint = () => $$('[data-v]').forEach((b) => b.classList.toggle('on', toMin($('#backT').value) === +b.dataset.v));
  $$('[data-v]').forEach((b) => b.onclick = () => { $('#backT').value = hhmm(+b.dataset.v).padStart(5, '0'); paint(); });
  $('#backT').oninput = paint;
  $$('[data-p]').forEach((b) => b.onclick = () => { S.people = +b.dataset.p; $$('[data-p]').forEach((x) => x.classList.toggle('on', x === b)); });
  $('#timeOk').onclick = () => { const v = toMin($('#backT').value); if (v == null || v <= n) return toast(`${hhmm(n)}より後の時刻にしてください`); S.back = v; S.skip.clear(); closeSheet(); renderHome(); };
}

/* ---------- 食後 ---------- */
function afterCard(l) {
  const s = shop(l.shop_id), ps = pics(l), u = ps.map(smallUrl).find(Boolean);
  return `<div class="card after" data-log="${l.id}"><button class="after-ph" data-open="${s.id}">${ph(s, (ps[0] && bigUrl(ps[0])) || photoOf(s, true))}${l.score != null ? `<span class="pt">${l.score}<small>点</small></span>` : ''}</button>
    <div class="pad stack"><div><b class="nm">${esc(s.name)}</b><span class="small muted">${l.ate_at != null ? hhmm(l.ate_at) + '・' : ''}${l.people >= 3 ? '3人以上' : l.people + '人'}${l.togo ? '・持ち帰り' : ''}${l.dishes?.length ? '・' + esc(l.dishes.join('、')) : ''}</span></div>
    ${u ? '' : `<label class="btn primary"><i class="ti ti-camera-plus"></i>写真を足す${photoInput}</label>`}
    ${l.score == null ? `<div class="field"><span>どうだった？（くらべて点数が決まります）</span><div class="three">${Object.entries(BUCKETS).map(([k, b]) => `<button class="bk ${k}" data-b="${k}"><i class="ti ti-${b.icon}"></i>${b.label}</button>`).join('')}</div></div>` : ''}
    <div class="field"><span>並んだ？</span><div class="three">${WAITS.map(([t, v]) => `<button class="chip ${l.wait_min === v ? 'on' : ''}" aria-pressed="${l.wait_min === v}" data-wait="${v}">${t}</button>`).join('')}</div></div>
    <div class="two"><button class="btn soft" data-edit><i class="ti ti-pencil"></i>くわしく書く</button><button class="btn danger" data-undo>取り消す</button></div></div></div>`;
}
function bindAfter(root, l) {
  const c = $(`[data-log="${l.id}"]`, root); if (!c) return;
  $$('[data-wait]', c).forEach((b) => b.onclick = () => guard(async () => { await db.update('logs', l.id, { wait_min: +b.dataset.wait }); renderHome(); }));
  $$('[data-b]', c).forEach((b) => b.onclick = () => compare(draftOf(l), b.dataset.b));
  $('[data-edit]', c).onclick = () => openRecord(draftOf(l)); $('[data-undo]', c).onclick = () => deleteLog(l.id);
  if ($('[data-pics]', c)) $('[data-pics]', c).onchange = async (e) => { const f = [...e.target.files]; if (!f.length) return; const R = draftOf(l); await addFiles(R, f); openRecord(R); };
}

/* ---------- お店 ---------- */
function openShop(id) {
  if (String(id).startsWith('seed:')) return openSeed(id); S.open = id;
  const s = shop(id); if (!s) return; const o = opts(), p = plan(s, o), ls_ = logsOf(id), rs = openRanges(s, o.wd), pt = scoreOf(s);
  const slots = [660, 690, 720, 750, 780, 810], here = slotOf(p.arrive);
  const w = slots.map((t) => { const a = ls_.filter((l) => l.wait_min != null && wentAt(l) != null && slotOf(wentAt(l)) === t); return a.length ? Math.round(a.reduce((x, l) => x + l.wait_min, 0) / a.length) : null; });
  const late = p.ret > o.back, closed = rs && !rs.some(([a, b]) => p.arrive >= a && p.arrive < b);
  const ind = { yes: '屋内で行ける', maybe: '屋内で行けそう（未確認）', no: '外を歩く' }[s.indoor], shots = ls_.flatMap(pics).filter(bigUrl), hero = photoOf(s, true);
  openSheet(`<div class="hero">${ph(s, hero)}<button class="icon-btn" data-close aria-label="閉じる"><i class="ti ti-x"></i></button>${hero && !shots.length ? '<small>写真：Google</small>' : ''}</div>
    <div class="d-head"><div class="grow"><h2>${esc(s.name)}</h2><p class="small muted">${esc([s.area, s.place].filter(Boolean).join('・'))}</p></div>
      <button class="d-score" id="dScore" aria-label="点数をつける">${pt != null ? `<b class="score">${pt}<small>点</small></b>` : '<span class="small muted">点数なし</span>'}<span class="fix"><i class="ti ti-pencil"></i>${pt != null ? 'なおす' : 'つける'}</span></button></div>
    <div class="tags">${ls_.length ? `<span class="tag navy"><i class="ti ti-circle-check-filled"></i> ${ls_.length}回行った</span>` : '<span class="tag honey">まだ行っていない</span>'}<span class="tag ${isLux(s) ? 'honey' : ''}">${isLux(s) ? '贅沢 ' : ''}${yen(s)}</span><span class="tag">${esc(s.kind)}</span>${ind ? `<span class="tag">${ind}</span>` : ''}${s.takeout !== 'none' ? `<span class="tag">${s.takeout === 'only' ? '持ち帰りのみ' : '持ち帰りできる'}</span>` : ''}</div>
    <div class="quick"><button id="wantShop" aria-pressed="${prefOf(s.name) === 'want'}"><i class="ti ti-heart${prefOf(s.name) === 'want' ? '-filled' : ''}"></i>行きたい</button><a href="${esc(gmaps(s))}" target="_blank" rel="noopener"><i class="ti ti-map-2"></i>地図</a><button id="sendShop"><i class="ti ti-send"></i>相方に送る</button>${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener"><i class="ti ti-external-link"></i>食べログ</a>` : ''}<button id="editShop"><i class="ti ti-edit"></i>直す</button></div>
    ${ls_.length ? `<div class="stack"><h3 class="section-h">記録（${ls_.length}回）</h3>${ls_.map((l) => { const ps = pics(l).filter(smallUrl); return `<div class="card pad visit"><div class="row"><b class="grow">${md(l.ate_on)}（${WDJ[wdOf(l.ate_on)]}）${l.ate_at != null ? `<span class="small muted"> ${hhmm(l.ate_at)}</span>` : ''}</b>${scoreTag(l.score)}<button class="btn ghost" data-lg="${l.id}">なおす</button></div>${l.dishes?.length ? `<p class="small">${l.dishes.map(esc).join('、')}</p>` : ''}${l.comment ? `<p>${esc(l.comment).replace(/\n/g, '<br>')}</p>` : ''}${ps.length ? `<div class="photos">${ps.map((x) => `<button data-shot="${esc(x)}"><img loading="lazy" src="${esc(smallUrl(x))}" alt="${esc(s.name)}の写真"></button>`).join('')}</div>` : ''}</div>`; }).join('')}</div>` : ''}
    <div class="stack"><h3 class="section-h">${o.sim ? `${o.label} ${hhmm(o.now)}に出たら` : 'いま出たら'}</h3>${closed ? '<p class="note">着くころは営業時間の外のようです</p>' : S.reasons?.[id] ? `<p class="note">${esc(S.reasons[id])}</p>` : ''}
    <div class="card lines"><div><span>${tripText(p.trip)}</span><b>${hhmm(p.arrive)} 着く</b></div><div><span>${p.togo ? '受け取り' : '待ちと食事'}で${p.wait.min + p.eat}分${p.wait.known ? '' : '（めやす）'}</span><b>${hhmm(p.leave)} 出る</b></div><div><span>${late ? `${hhmm(o.back)}に${-p.spare}分おくれる` : `${hhmm(o.back)}まで${p.spare}分の余裕`}</span><b class="big">${hhmm(p.ret)} 戻る</b></div></div></div>
    ${s.indoor === 'maybe' ? '<div class="card pad stack"><b class="small">外に出ずに行けますか？</b><div class="two"><button class="chip" data-ind="yes">行ける</button><button class="chip" data-ind="no">外を歩く</button></div></div>' : ''}
    ${w.some((x) => x != null) ? `<div class="stack"><h3 class="section-h">待ち時間</h3><div class="waits">${slots.map((t, i) => `<div class="${t === here ? 'on' : ''}">${hhmm(t)}<b>${w[i] == null ? '−' : w[i] === 0 ? 'すぐ' : w[i] + '分'}</b></div>`).join('')}</div></div>` : ''}
    <div class="card lines small"><div><span>営業時間</span><b>${esc(s.hours || '未確認')}</b></div>${s.closed_days?.length ? `<div><span>定休日</span><b>${s.closed_days.map((d) => WDJ[d]).join('・')}</b></div>` : ''}${s.price_note ? `<div><span>値段</span><b>${esc(s.price_note)}</b></div>` : ''}${s.address ? `<div><span>住所</span><b>${esc(s.address)}</b></div>` : ''}${s.memo ? `<div><span>メモ</span><b>${esc(s.memo)}</b></div>` : ''}</div>
    <div class="actions"><button class="btn soft" id="recShop"><i class="ti ti-pencil"></i>記録する</button><button class="btn primary" id="goShop" data-id="${id}"><i class="ti ti-walk"></i>ここにする</button></div>`);
  $('#wantShop').onclick = () => { const on = prefOf(s.name) !== 'want', y = $('#sheetBody').scrollTop; setPref(s.name, on ? 'want' : null); render(); openShop(id); $('#sheetBody').scrollTop = y; toast(on ? '行きたいに入れました' : '行きたいから外しました'); };
  $('#editShop').onclick = () => openEdit(s); $('#recShop').onclick = () => openRecord(draft({ shop_id: id }));
  $('#dScore').onclick = () => { const l = ls_.find((x) => x.score == null) || ls_[0]; openRecord(pt != null ? draftOf(ls_.find((x) => x.score != null)) : l ? draftOf(l) : draft({ shop_id: id })); };
  $$('[data-lg]', $('#sheetBody')).forEach((b) => b.onclick = () => openRecord(draftOf(S.logs.find((l) => l.id === b.dataset.lg))));
  $$('[data-shot]').forEach((b) => b.onclick = () => openViewer(shots.map(bigUrl), shots.indexOf(b.dataset.shot)));
  if (shots.length) $('.hero .ph').onclick = () => openViewer(shots.map(bigUrl));
  $('#sendShop').onclick = async () => {
    const text = `きょうの昼、ここどう？\n${s.name}（${s.area}・${yen(s)}）\n${hhmm(p.arrive)}着、${hhmm(p.ret)}戻り`;
    try { if (navigator.share) await navigator.share({ text, url: gmaps(s) }); else { await navigator.clipboard.writeText(text + '\n' + gmaps(s)); toast('コピーしました。LINEなどに貼ってください'); } } catch (e) { if (e.name !== 'AbortError') toast('送れませんでした'); }
  };
  $('#goShop').onclick = async (e) => { const b = e.currentTarget; b.disabled = true; await decide(s); b.disabled = false; };
  $$('[data-ind]').forEach((b) => b.onclick = async () => { if (await guard(async () => { await db.update('shops', id, { indoor: b.dataset.ind }); return 1; })) { render(); const y = $('#sheetBody').scrollTop; openShop(id); $('#sheetBody').scrollTop = y; } });
}
const srow = (s, extra = '', right = scoreTag(scoreOf(s))) => `<button class="card srow lg" data-open="${s.id}">${ph(s)}<span class="grow"><b>${esc(s.name)}</b><span class="meta">${esc(s.area)}・${esc(s.kind)}・${yen(s)}</span>${extra}</span>${right}</button>`;
const seg = (key, items, cur) => `<div class="seg">${items.map(([v, t]) => `<button class="${cur === v ? 'on' : ''}" aria-pressed="${cur === v}" data-${key}="${v}">${t}</button>`).join('')}</div>`;
function renderList() {
  const el = $('#view-list'), y = el.scrollTop, done = new Set(S.logs.map((l) => l.shop_id)), h = S.home || STATION;
  el.innerHTML = `<div class="list-head"><div class="search"><i class="ti ti-search"></i><input id="q" type="search" placeholder="店名・種類・ビルで探す" aria-label="お店を探す" value="${esc(S.q)}"></div>
    <div class="row between">${seg('f', [['all', 'すべて'], ['want', '行きたい'], ['done', '行った'], ['new', 'まだ']], S.filter)}<select id="sort" aria-label="並び順">${[['near', '近い順'], ['score', '点数順'], ['recent', '最近行った順'], ['cheap', '安い順'], ['new', '足した順']].map(([v, t]) => `<option value="${v}" ${S.sort === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div class="chips scroll">${AREAS.filter((a) => [...S.shops, ...cands()].some((s) => s.area === a)).map((a) => `<button class="chip ${S.area === a ? 'on' : ''}" aria-pressed="${S.area === a}" data-a="${a}">${a}</button>`).join('')}</div></div><div class="cards" id="rows"></div>`;
  const last = (s) => logsOf(s.id)[0]?.ate_on || '', by = { near: (a, b) => tripMin(a, h).min - tripMin(b, h).min, score: (a, b) => (scoreOf(b) ?? -1) - (scoreOf(a) ?? -1), recent: (a, b) => last(b).localeCompare(last(a)), cheap: (a, b) => (a.price || 1e6) - (b.price || 1e6), new: (a, b) => String(b.created_at).localeCompare(String(a.created_at)) };
  const rows = () => {
    const q = S.q.trim().toLowerCase();
    const a = [...S.shops, ...cands()].filter((s) => prefOf(s.name) !== 'no' && (!S.area || s.area === S.area) && (S.filter === 'all' || S.filter === 'want' ? S.filter === 'all' || prefOf(s.name) === 'want' : (S.filter === 'done') === done.has(s.id)) && (!q || [s.name, s.genre, s.kind, s.place, s.area, s.memo].join(' ').toLowerCase().includes(q))).sort(by[S.sort] || by.near);
    $('#rows').innerHTML = a.length ? a.map((s) => { const n = logsOf(s.id); return srow(s, `<span class="meta">${tripText(tripMin(s, h))}${n.length ? `・${n.length}回（${md(n[0].ate_on)}）` : ''}</span>`); }).join('') : '<div class="empty">合うお店がありません</div>'; bindOpen($('#rows'));
  };
  rows(); el.scrollTop = y; $('#q').oninput = (e) => { S.q = e.target.value; rows(); }; $('#sort').onchange = (e) => { S.sort = e.target.value; ls.set('sort', S.sort); rows(); };
  $$('[data-f]', el).forEach((b) => b.onclick = () => { S.filter = b.dataset.f; el.scrollTop = 0; renderList(); });
  $$('[data-a]', el).forEach((b) => b.onclick = () => { const x = $('.chips.scroll', el).scrollLeft; S.area = S.area === b.dataset.a ? '' : b.dataset.a; el.scrollTop = 0; renderList(); $('.chips.scroll', el).scrollLeft = x; });
}

/* ---------- 足す・直す ---------- */
function guessArea(a) {
  a = String(a || ''); const R = [['大手町', /大手町/], ['駅ナカ', /グランスタ|丸の内1-9-1|丸の内１丁目９−１/], ['丸の内', /丸の内|丸ノ内/], ['八重洲', /八重洲/], ['日本橋', /日本橋/], ['京橋', /京橋/], ['有楽町', /有楽町/], ['銀座', /銀座/], ['神保町', /神保町/], ['神田', /神田/]];
  return (R.find(([, re]) => re.test(a)) || ['その他'])[0];
}
function openAdd() {
  openSheet(title('お店を足す') + `<form class="stack" id="findF"><div class="search"><i class="ti ti-search"></i><input id="fq" type="search" placeholder="店名（例：とんかつ 丸の内）" aria-label="店名" enterkeyhint="search"></div><button class="btn primary">探す</button></form><div class="stack" id="found"></div><button class="btn ghost" id="manual">見つからないので手で入れる</button>`);
  $('#manual').onclick = () => openEdit({ name: $('#fq').value.trim() });
  $('#findF').onsubmit = async (e) => {
    e.preventDefault(); const q = $('#fq').value.trim(); if (!q) return; $('#found').innerHTML = '<p class="small muted">探しています…</p>';
    try {
      const h = S.home || STATION, r = await fn({ action: 'search', q, lat: h.lat, lng: h.lng }); const a = [...(r.places || []), ...(r.alt ? [r.alt] : [])];
      if (!$('#found')) return;
      $('#found').innerHTML = a.length ? a.map((p, i) => `<button class="card pad" style="text-align:left" data-i="${i}"><b>${esc(p.name)}</b><span class="small muted" style="display:block">${esc(p.address)}</span></button>`).join('') : '<p class="small muted">見つかりませんでした</p>';
      $$('[data-i]', $('#found')).forEach((b) => b.onclick = () => {
        const p = a[+b.dataset.i], had = S.shops.find((s) => s.name === p.name); if (had) { toast('もう入っているお店です'); return openShop(had.id); }
        openEdit({ name: p.name, address: p.address, lat: p.lat, lng: p.lng, gmaps_url: p.gmaps_url || null, genre: p.type, kind: guessKind(p.type + p.name), area: guessArea(p.address), url: p.from === 'tabelog' ? p.url : null });
      });
    } catch { if ($('#found')) $('#found').innerHTML = '<p class="err">探せませんでした。電波を確かめるか、手で入れてください</p>'; }
  };
  $('#fq').focus();
}
function openEdit(s) {
  const sel = (n, a, v) => `<select name="${n}">${a.map((x) => { const [k, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${k}" ${k === (v ?? '') ? 'selected' : ''}>${t}</option>`; }).join('')}</select>`;
  openSheet(title(s.id ? 'お店を直す' : 'お店を足す') + `<form class="stack" id="ef"><label class="field"><span>店名</span><input name="name" required maxlength="80" value="${esc(s.name)}"></label>
    <div class="two"><label class="field"><span>方面</span>${sel('area', AREAS, s.area || '丸の内')}</label><label class="field"><span>種類</span>${sel('kind', KINDS, s.kind || '和食')}</label></div>
    <div class="two"><label class="field"><span>昼のめやす（円）</span><input name="price" type="number" inputmode="numeric" min="0" max="50000" value="${s.price ?? ''}"></label><label class="field"><span>片道（分）</span><input name="walk_min" type="number" inputmode="numeric" min="1" max="120" placeholder="自動" value="${s.walk_min ?? ''}"></label></div>
    <div class="two"><label class="field"><span>行き方</span>${sel('indoor', [['', 'わからない'], ['yes', '屋内で行ける'], ['maybe', 'たぶん屋内'], ['no', '外を歩く']], s.indoor)}</label><label class="field"><span>持ち帰り</span>${sel('takeout', [['none', 'なし'], ['both', 'できる'], ['only', '持ち帰りのみ']], s.takeout || 'none')}</label></div>
    <label class="field"><span>ビル・階</span><input name="place" value="${esc(s.place)}"></label>
    <label class="field"><span>営業時間（例：月火水木金 11:00–14:30）</span><input name="hours" value="${esc(s.hours)}"></label>
    <fieldset style="border:0;padding:0;margin:0"><legend class="small" style="font-weight:700">定休日</legend><div class="chips">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button type="button" class="chip ${s.closed_days?.includes(d) ? 'on' : ''}" aria-pressed="${!!s.closed_days?.includes(d)}" data-d="${d}" style="padding:6px 12px">${WDJ[d]}</button>`).join('')}</div></fieldset>
    <label class="row"><input type="checkbox" name="small" ${s.small ? 'checked' : ''} style="width:22px;height:22px">3人だと入りにくい</label>
    <label class="field"><span>メモ</span><textarea name="memo" rows="2">${esc(s.memo)}</textarea></label>
    ${s.id ? '<button type="button" class="btn danger" id="delShop">このお店を消す</button>' : ''}<div class="actions one"><button class="btn primary">保存</button></div></form>`, { input: true });
  $$('[data-d]').forEach((b) => b.onclick = () => { S.dirty = true; b.setAttribute('aria-pressed', b.classList.toggle('on')); });
  $('#ef').onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target), g = (k) => String(f.get(k) || '').trim() || null, btn = $('.btn.primary', e.target); btn.disabled = true;
    const closed = $$('[data-d].on').map((b) => +b.dataset.d);
    const v = { name: g('name'), area: g('area'), kind: g('kind'), price: +g('price') || null, walk_min: +g('walk_min') || null, indoor: g('indoor'), takeout: g('takeout'), place: g('place'), hours: g('hours'), closed_days: closed.length ? closed : s.closed_days ? [] : null, small: !!f.get('small'), memo: g('memo') };
    if (v.price !== (s.price ?? null)) v.price_note = null;
    let id = s.id;
    const ok = await guard(async () => {
      if (id) await db.update('shops', id, v); else id = (await db.insert('shops', [{ genre: s.genre || null, address: s.address || null, lat: s.lat ?? null, lng: s.lng ?? null, gmaps_url: s.gmaps_url || null, url: s.url || null, ...v }]))[0].id; return 1;
    });
    btn.disabled = false; if (!ok) return; render(); openShop(id); toast('保存しました'); if (!s.id && !DEMO) lookUp(shop(id)).then(() => { if (!$('#sheet').hidden && $('#goShop')?.dataset.id === id) openShop(id); render(); }).catch(() => {});
  };
  if (s.id) $('#delShop').onclick = async () => { const n = logsOf(s.id).length; if (n && !confirm(`「${s.name}」を消しますか？${n ? `\n${n}回分の記録も消えます。` : ''}`)) return; ls.set('hide', [...new Set([...ls.get('hide', []), s.name])]); removeLater('shops', s.id, 'お店を消しました'); };
}

// 場所・営業時間・写真を調べる（手で入れた内容は上書きしない）
const nn = (t) => String(t || '').toLowerCase().normalize('NFKC').replace(/[\s・\-()（）&＆]/g, '');
async function lookUp(s) {
  const h = S.home || STATION, v = { looked_at: new Date().toISOString() };
  let lat = s.lat, lng = s.lng, gid = "";
  if (lat == null) {
    const r = await fn({ action: 'search', q: `${s.name} ${s.area}`, lat: h.lat, lng: h.lng, deep: false });
    const p = (r.places || []).find((x) => { const a = nn(x.name), b = nn(s.name); return (a.includes(b) || b.includes(a)) && meters(h, x) < 6000; });
    if (p) { lat = v.lat = p.lat; lng = v.lng = p.lng; v.address = p.address; v.gmaps_url = p.gmaps_url || null; gid = p.id || ""; }
  }
  if (!s.hours) { try { const t = await fn({ action: 'tabelog', url: s.url || '', name: s.name, lat, lng }); if (t?.hours) v.hours = t.hours; if (t?.closed_days && !s.closed_days) v.closed_days = t.closed_days; if (t?.url && !s.url) v.url = t.url; } catch { /* 未確認のまま */ } }
  if (!s.hours && !v.hours && gid) { try { const t = await fn({ action: "hours", id: gid }); if (t?.hours) { v.hours = t.hours; if (!s.closed_days) v.closed_days = t.closed_days; } } catch { /* 未確認のまま */ } }
  if (!s.photo_url) { const u = await getPic(s.name, lat, lng); if (u) v.photo_url = u; }
  await db.update('shops', s.id, v);
}
async function lookUpAll() {
  if (S.busy) return; S.busy = true; render(); let bad = 0;
  for (const s of S.shops.filter((x) => !x.looked_at)) { try { await lookUp(s); bad = 0; } catch (e) { console.warn(e); if (++bad >= 3) { toast('うまく調べられません。時間をおいて試してください'); break; } } if (S.view === 'home' && $('#sheet').hidden) renderHome(); }
  S.busy = false; render();
}

/* ---------- 地図（おみせ帖と同じ部品） ---------- */
let map, mapLoad, homePin;
const addJs = (src) => new Promise((ok, ng) => { const j = document.createElement('script'); j.src = src; j.onload = ok; j.onerror = () => { j.remove(); ng(new Error(src)); }; document.head.append(j); });
const addCss = (href) => { const c = document.createElement('link'); c.rel = 'stylesheet'; c.href = href; document.head.append(c); };
async function loadMap() {
  // Google マップが先。使えないときだけ予備の地図を読む
  if (!window.MapKitLoaded) { await addJs("../map.js?v=202612230837"); window.MapKitLoaded = true; }
  if (await MapKit.ready === "google" || window.L?.markerClusterGroup) return;
  const U = "https://unpkg.com/leaflet";
  ["@1.9.4/dist/leaflet.css", ".markercluster@1.5.3/dist/MarkerCluster.css"].forEach((x) => addCss(U + x));
  await addJs(U + "@1.9.4/dist/leaflet.js"); await addJs(U + ".markercluster@1.5.3/dist/leaflet.markercluster.js");
}
const pinHtml = (s, done) => { const n = scoreOf(s); return `<div class="pin ${done ? 'went' : 'want'}">${n != null ? `<b>${n}</b>` : `<i class="ti ti-${done ? 'check' : prefOf(s.name) === 'want' ? 'heart-filled' : 'tools-kitchen-2'}"></i>`}</div>`; };
async function renderMap() {
  const h = S.home || STATION; $$('#mapChips button').forEach((b) => b.classList.toggle('on', b.dataset.mf === S.mapFilter));
  try { await (mapLoad ||= loadMap()); } catch (e) { console.warn(e); mapLoad = null; return toast('地図を読み込めませんでした。電波を確かめてください'); }
  if (S.view !== 'map') return;
  if (!map) map = MapKit.create($('#map'), { center: [h.lat, h.lng], zoom: 16, credit: true });
  map.resize(); const done = new Set(S.logs.map((l) => l.shop_id));
  const on = S.shops.filter((s) => s.lat != null && (S.mapFilter === 'all' || (S.mapFilter === 'done') === done.has(s.id)));
  map.setPins(on.map((s) => ({ lat: s.lat, lng: s.lng, html: pinHtml(s, done.has(s.id)), status: done.has(s.id) ? 'went' : 'want', title: s.name, onClick: () => openShop(s.id) })));
  if (homePin) homePin.remove(); homePin = map.pin([h.lat, h.lng], '<div class="pin home"><i class="ti ti-building"></i></div>', { title: '出発地：' + h.name });
  if (!S.shops.some((s) => s.lat != null)) toast('場所がわかったお店から、地図に出ます');
}
$$('#mapChips button').forEach((b) => b.onclick = () => { S.mapFilter = b.dataset.mf; renderMap(); });
$('#locBtn').onclick = async () => { const me = await locate(); if (me && map) { map.me(me); map.setView([me.lat, me.lng], 16); } };

/* ---------- きろく ---------- */
const lrow = (l) => { const s = shop(l.shop_id); return s ? `<button class="card srow lg" data-lg="${l.id}">${ph(s, logPhoto(l, s))}<span class="grow"><b>${esc(s.name)}</b><span class="meta">${md(l.ate_on)}（${WDJ[wdOf(l.ate_on)]}）${l.ate_at != null ? ' ' + hhmm(l.ate_at) : ''}・${esc(s.area)}</span>${l.dishes?.length || l.comment ? `<span class="meta">${esc(l.dishes?.join('、') || l.comment)}</span>` : ''}</span>${scoreTag(l.score)}</button>` : ''; };
function renderLog() {
  const el = $('#view-log'), T = today(), logs = S.logs.filter((l) => shop(l.shop_id)).sort(byDate), on = (k) => logs.find((l) => l.ate_on === k);
  let body;
  if (S.logTab === 'week') {
    const d = nowDate(), mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const days = [0, 1, 2, 3, 4].map((i) => { const x = new Date(mon); x.setDate(mon.getDate() + i); return ymd(x); });
    const cell = (k) => { const l = on(k), n = k === T ? '今日' : WDJ[wdOf(k)]; if (!l) return k <= T ? `<button class="day none" data-add="${k}" aria-label="${md(k)}の記録を足す">${n}<i class="ti ti-plus"></i></button>` : `<div class="day none">${n}</div>`; const s = shop(l.shop_id), u = logPhoto(l, s); return `<button class="day ${k === T ? 'today' : ''}" data-lg="${l.id}">${u ? ph(s, u) : `<div class="ph">${esc(s.kind)}</div>`}<b>${n}</b><br>${esc(s.area)}</button>`; };
    const mo = logs.filter((l) => l.ate_on.slice(0, 7) === T.slice(0, 7)), done = new Set(logs.map((l) => l.shop_id));
    body = `<div class="week">${days.map(cell).join('')}</div><p class="note" style="margin-top:14px">今月は${mo.length}回。贅沢（2,000円超）は${mo.filter((l) => isLux(shop(l.shop_id))).length}回です</p>${unscored().length ? `<button class="btn soft unscored" id="scBtn"><i class="ti ti-star"></i>点数がまだの記録 ${unscored().length}件に点数をつける</button>` : ""}
      <h3 class="section-h sp">最近の昼めし</h3><div class="cards">${logs.slice(0, 20).map(lrow).join('') || '<p class="empty">まだ記録がありません。下の＋から、写真を選ぶだけで始められます</p>'}</div>
      <h3 class="section-h sp">丸の内制覇</h3><div class="card pad stack">${AREAS.map((a) => { const all = S.shops.filter((s) => s.area === a), n = all.filter((s) => done.has(s.id)).length; return all.length ? `<div><div class="row between small"><b>${a}</b><span>${n} / ${all.length}軒</span></div><div class="bar"><i style="width:${n / all.length * 100}%"></i></div></div>` : ''; }).join('') || '<p class="small muted">お店を足すと出ます</p>'}</div>`;
  } else if (S.logTab === 'cal') {
    const m = S.month || T.slice(0, 7), [y, mm] = m.split('-').map(Number), first = new Date(y, mm - 1, 1).getDay(), n = new Date(y, mm, 0).getDate(), day = S.day?.slice(0, 7) === m ? S.day : null;
    const list = logs.filter((l) => (day ? l.ate_on === day : l.ate_on.slice(0, 7) === m));
    body = `<div class="row cal-head"><button class="icon-btn" data-m="-1" aria-label="前の月"><i class="ti ti-chevron-left"></i></button><b>${y}年${mm}月</b><button class="icon-btn" data-m="1" aria-label="次の月"><i class="ti ti-chevron-right"></i></button></div>
      <div class="cal">${WDJ.map((w) => `<span class="w">${w}</span>`).join('')}${'<span></span>'.repeat(first)}${Array.from({ length: n }, (_, i) => { const k = `${m}-${String(i + 1).padStart(2, '0')}`, l = on(k), s = l && shop(l.shop_id), u = l && logPhoto(l, s); return `<button class="cell ${k === T ? 'today' : ''} ${k === day ? 'sel' : ''} ${l ? 'has' : ''}" data-day="${k}" ${k > T ? 'disabled' : ''} aria-label="${md(k)}${s ? ' ' + esc(s.name) : ''}">${u ? `<img src="${esc(u)}" alt="" loading="lazy">` : ''}<span class="d">${i + 1}</span>${l && !u ? `<small>${esc(s.kind)}</small>` : ''}</button>`; }).join('')}</div>
      <div class="row between sp"><h3 class="section-h">${day ? `${md(day)}（${WDJ[wdOf(day)]}）` : 'この月の昼めし'}</h3>${day ? `<button class="btn ghost" data-add="${day}"><i class="ti ti-plus"></i>この日の分を足す</button>` : ''}</div><div class="cards">${list.map(lrow).join('') || '<p class="empty">記録がありません</p>'}</div>`;
  } else {
    const a = S.shops.map((s) => ({ s, p: scoreOf(s) })).filter((x) => x.p != null).sort((x, z) => z.p - x.p);
    body = `<div class="cards rank">${a.map(({ s }, i) => `<div class="row"><b class="no n${i + 1}">${i + 1}</b>${srow(s, `<span class="meta">${logsOf(s.id).length}回</span>`)}</div>`).join('') || '<p class="empty">点数をつけたお店が、ここに順番に並びます</p>'}</div>`;
  }
  el.innerHTML = `<div class="log-head"><h2>きろく</h2>${seg('l', [['week', '今週'], ['cal', 'カレンダー'], ['rank', '順位']], S.logTab)}</div>` + body; bindOpen(el);
  if ($("#scBtn", el)) $("#scBtn", el).onclick = () => openScores();
  $$('[data-l]', el).forEach((b) => b.onclick = () => { S.logTab = b.dataset.l; el.scrollTop = 0; renderLog(); });
  $$('[data-lg]', el).forEach((b) => b.onclick = () => openShop(S.logs.find((l) => l.id === b.dataset.lg).shop_id));
  $$('[data-add]', el).forEach((b) => b.onclick = () => openPlaces(draft({ ate_on: b.dataset.add, ate_at: b.dataset.add === T ? nowMin() : null, touched: true })));
  $$('[data-day]', el).forEach((b) => b.onclick = () => { const y = el.scrollTop; S.day = S.day === b.dataset.day ? null : b.dataset.day; renderLog(); el.scrollTop = y; });
  $$('[data-m]', el).forEach((b) => b.onclick = () => { const [y, m] = (S.month || T.slice(0, 7)).split('-').map(Number); S.month = ymd(new Date(y, m - 1 + +b.dataset.m, 1)).slice(0, 7); S.day = null; renderLog(); });
}

/* ---------- 設定 ---------- */
function openSettings() {
  const nos = Object.keys(prefs).filter((n) => prefs[n].v === 'no');
  const h = S.home || STATION;
  openSheet(title('設定') + `<div class="card pad stack"><h3 class="section-h">出発地</h3><p class="small">${esc(h.name)}${S.home ? '' : '（仮）'}</p><p class="small muted">会社のビルを選ぶと、徒歩の時間が正しくなります。出発地はこのスマホの中だけに残ります</p><form class="row" id="homeF"><input id="hq" class="grow" placeholder="ビルの名前" aria-label="ビルの名前" style="min-height:46px;border-radius:12px;border:1.5px solid var(--line);padding:8px 12px"><button class="btn soft">探す</button></form><div class="stack" id="homes"></div></div>
    <div class="card pad stack"><h3 class="section-h">データ</h3><p class="small muted">お店${S.shops.length}軒・記録${S.logs.length}回</p><button class="btn soft" id="expBtn">バックアップを保存</button></div>
    <div class="card pad stack"><h3 class="section-h">2日続いてもいい料理</h3><div class="chips">${[...new Set(DISHES.map((d) => d[0]))].map((d) => { const on = ls.get('again', ['ラーメン']).includes(d); return `<button class="chip ${on ? 'on' : ''}" aria-pressed="${on}" data-again="${d}">${d}</button>`; }).join('')}</div><p class="small muted">選んでいない料理は、食べた次の日のおすすめに出しません</p></div>
    ${nos.length ? `<div class="card pad stack"><h3 class="section-h">興味なしにしたお店</h3><div class="chips">${nos.map((n) => `<button class="chip" data-back="${esc(n)}">${esc(n)} <i class="ti ti-arrow-back-up"></i></button>`).join('')}</div><p class="small muted">押すと、また候補に出ます</p></div>` : ''}
    <div class="card pad stack"><h3 class="section-h">写真とアプリの状態</h3><p class="small muted">写真：見つかった${picStat.ok}・なし${picStat.none}・失敗${picStat.fail}${picStat.why ? `（${esc(picStat.why)}）` : ''}<br>おぼえている写真：${Object.values(picMemo).filter((p) => p?.url).length}軒<br>版：${VER}</p><button class="btn soft" id="picAgain">写真を探し直す</button></div>
    ${DEMO ? '' : '<button class="btn danger" id="outBtn">ログアウト</button>'}`);
  $('#homeF').onsubmit = async (e) => {
    e.preventDefault(); const q = $('#hq').value.trim(); if (!q) return; $('#homes').innerHTML = '<p class="small muted">探しています…</p>';
    try { const r = await fn({ action: 'search', q, lat: STATION.lat, lng: STATION.lng, deep: false }); const a = (r.places || []).filter((p) => p.lat != null).slice(0, 5); $('#homes').innerHTML = a.map((p, i) => `<button class="btn" data-h="${i}" style="white-space:normal">${esc(p.name)}</button>`).join('') || '<p class="small muted">見つかりませんでした</p>'; $$('[data-h]').forEach((b) => b.onclick = () => { const p = a[+b.dataset.h]; S.home = { name: p.name, lat: p.lat, lng: p.lng }; ls.set('home', S.home); closeSheet(); render(); toast('出発地を変えました'); }); } catch { $('#homes').innerHTML = '<p class="err">探せませんでした</p>'; }
  };
  $$('[data-back]').forEach((b) => b.onclick = () => { setPref(b.dataset.back, null); render(); openSettings(); toast('候補に戻しました'); });
  $$('[data-again]').forEach((b) => b.onclick = () => { const a = new Set(ls.get('again', ['ラーメン'])), d = b.dataset.again, on = !a.has(d); if (on) a.add(d); else a.delete(d); ls.set('again', [...a]); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); render(); });
  $('#picAgain').onclick = () => { for (const k in picMemo) if (!picMemo[k]?.url) picMemo[k] = undefined; picJobs.clear(); Object.assign(picStat, { ok: 0, none: 0, fail: 0, why: '' }); closeSheet(); show('home'); toast('写真を探しています'); };
  $('#expBtn').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ shops: S.shops, logs: S.logs, prefs }, null, 1)], { type: 'application/json' })); a.download = `hirumeshi-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  if ($('#outBtn')) $('#outBtn').onclick = async () => { if (confirm('ログアウトしますか？\nおみせ帖とレシピ帖も、このスマホではログアウトになります。')) { await sb.auth.signOut({ scope: "local" }); localStorage.removeItem("hirumeshi-snap"); location.reload(); } };
}

/* ---------- 起動 ---------- */
const render = () => ({ home: renderHome, list: renderList, map: renderMap, log: renderLog }[S.view]());
function show(v) {
  const same = S.view === v; S.view = v; ['home', 'list', 'map', 'log'].forEach((x) => { $('#view-' + x).hidden = x !== v; });
  $$('.tab[data-view]').forEach((b) => { b.classList.toggle('on', b.dataset.view === v); if (b.dataset.view === v) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }); render(); if (same && v !== 'map') $('#view-' + v).scrollTo({ top: 0, behavior: 'smooth' });
}
$$('.tab[data-view]').forEach((b) => b.onclick = () => show(b.dataset.view));
$('#addBtn').onclick = openPlus; $('#settingsBtn').onclick = openSettings; $('#backdrop').onclick = askClose;
document.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; const v = $('.viewer') || $('.pop-back'); if (v) v.remove(); else if (!$('#sheet').hidden) askClose(); });
// 新しい版が出ていたら、じゃまにならないときに読み直す
const VER = $('script[src^="app.js"]').src.split('v=')[1] || '';
async function freshen() {
  if (DEMO || deck || !$('#sheet').hidden) return;
  try { const t = await (await fetch('./?u=' + Date.now(), { cache: 'no-store' })).text(), v = t.match(/app\.js\?v=(\d+)/)?.[1]; if (v && v !== VER && sessionStorage.getItem('hirumeshi-up') !== v && !deck && $('#sheet').hidden) { sessionStorage.setItem('hirumeshi-up', v); location.replace('./?u=' + v); } } catch { /* 圏外 */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) freshen(); }); setTimeout(freshen, 3000);
// 開き直したら「いま」の時刻で選び直す
let left = 0, opened = today();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { left = Date.now(); return; }
  if ($('#app').hidden || !$('#sheet').hidden || deck) return;
  if (opened !== today() || (S.back != null && S.back <= lunchAt().now + 10)) { S.back = null; S.skip.clear(); opened = today(); }
  if (Date.now() - left > 60000 && S.view === 'home') renderHome();
});
async function start(user) {
  S.user = user; $('#login').hidden = true; $('#app').hidden = false;
  // 前の控えがあれば先に出し、新しいデータはうしろで読む
  const snap = DEMO ? null : ls.get('snap', null), had = snap?.uid === user.id; if (had) { S.shops = snap.shops; S.logs = snap.logs; show('home'); }
  try {
    const d = await db.load(); S.shops = d.shops.filter((x) => !S.gone.has(x.id)); S.logs = d.logs.filter((x) => !S.gone.has(x.id) && !S.gone.has(x.shop_id)); db.keep();
  } catch (e) {
    console.warn(e); if (had) return toast('電波がないので、前に見た内容を出しています');
    $('#view-home').innerHTML = '<div class="card empty"><p>データを読めませんでした。電波を確かめてください</p><button class="btn primary" id="again">もう一度</button></div>'; $('#again').onclick = () => location.reload(); return;
  }
  setTimeout(() => { mapLoad ||= loadMap().catch((e) => { console.warn(e); mapLoad = null; throw e; }); mapLoad.catch(() => {}); }, 1500); // 地図をすぐ開けるように
  const paint = () => { if ($('#sheet').hidden) render(); }; if (had) paint(); else show('home');
  signPhotos().then(() => { if (Object.keys(S.urls).length) paint(); }).catch(() => {});
}
$('#loginForm').onsubmit = async (e) => {
  e.preventDefault(); const f = new FormData(e.target), b = $('button', e.target); b.disabled = true; $('#loginErr').hidden = true;
  const { data, error } = await sb.auth.signInWithPassword({ email: f.get('email').trim(), password: f.get('password') }); b.disabled = false;
  if (error) { $('#loginErr').textContent = 'メールアドレスかパスワードが違うようです。'; $('#loginErr').hidden = false; return; } e.target.reset(); start(data.user);
};
(async () => { if (DEMO) return start({ id: 'demo' }); const { data: { session } } = await sb.auth.getSession(); if (session) start(session.user); else $('#login').hidden = false; })();
