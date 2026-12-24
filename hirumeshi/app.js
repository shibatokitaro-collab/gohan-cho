/* 丸の内昼めし帖 v0.1 */
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// お試し（?demo=1）は手元の localhost だけ。本物のデータにはさわらない
const DEMO = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('demo');
const cfg = window.GOHAN_CONFIG;
const sb = DEMO ? null : supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem('hirumeshi-' + k)) ?? d; } catch { return d; } }, set(k, v) { localStorage.setItem('hirumeshi-' + k, JSON.stringify(v)); } };
const STATION = { name: '東京駅 丸の内北口', lat: 35.6826, lng: 139.7655 };
const AREAS = ['丸の内', '大手町', '八重洲', '駅ナカ', '有楽町', '日本橋', '京橋', '銀座', '神田', '神保町', 'その他'];
const S = { user: null, shops: [], logs: [], view: 'home', home: ls.get('home', null), back: null, people: 2, indoor: false, takeout: false, luxury: false, skip: new Set(), q: '', area: '', filter: 'all', urls: {}, logTab: 'week', month: null, busy: false, retried: new Set() };

/* ---------- 時刻 ---------- */
const nowDate = () => { const t = DEMO && new URLSearchParams(location.search).get('t'); return t ? new Date(t) : new Date(); };
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => ymd(nowDate());
const nowMin = () => { const d = nowDate(); return d.getHours() * 60 + d.getMinutes(); };
const md = (s) => { const [, m, d] = s.split('-').map(Number); return `${m}月${d}日`; };
const wdOf = (s) => new Date(s + 'T12:00').getDay();
const defaultBack = () => Math.ceil((nowMin() + 60) / 10) * 10;
const back = () => S.back ?? defaultBack();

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
    S[t].push(...data); return data;
  },
  async update(t, id, patch) {
    if (!DEMO) { const { error } = await sb.from('lunch_' + t).update(patch).eq('id', id); if (error) throw error; }
    const x = S[t].find((r) => r.id === id); if (x) Object.assign(x, patch); this.keep();
  },
  async remove(t, id) {
    if (!DEMO) { const { error } = await sb.from('lunch_' + t).delete().eq('id', id); if (error) throw error; }
    S[t] = S[t].filter((r) => r.id !== id); if (t === 'shops') S.logs = S.logs.filter((l) => l.shop_id !== id); this.keep();
  },
  keep() { if (DEMO) { ls.set('demo-shops', S.shops); ls.set('demo-logs', S.logs); } },
};
async function fn(body) {
  if (DEMO) throw new Error('demo');
  const { data, error } = await sb.functions.invoke('find-place', { body }); if (error) throw error; return data;
}
const shop = (id) => S.shops.find((s) => s.id === id);
const logsOf = (id) => S.logs.filter((l) => l.shop_id === id).sort((a, b) => b.ate_on.localeCompare(a.ate_on));
const todayLog = () => S.logs.filter((l) => l.ate_on === today()).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
async function guard(f, msg = '保存できませんでした。電波を確かめて、もう一度押してください') { try { return await f(); } catch (e) { console.warn(e); toast(msg); return null; } }

/* ---------- 部品 ---------- */
let tt; function toast(msg, label, act) {
  const el = $('#toast'); clearTimeout(tt); el.innerHTML = `<span>${esc(msg)}</span>${label ? `<button>${esc(label)}</button>` : ''}`; el.hidden = false;
  if (label) $('button', el).onclick = () => { el.hidden = true; act(); }; tt = setTimeout(() => { el.hidden = true; }, label ? 6000 : 3200);
}
let opener = null;
function openSheet(html) { if ($('#sheet').hidden) opener = document.activeElement; $('#sheetBody').innerHTML = html; $('#sheet').hidden = $('#backdrop').hidden = false; $('#sheetBody').scrollTop = 0; $$('[data-close]', $('#sheet')).forEach((b) => b.onclick = closeSheet); $('#sheet').focus(); }
function closeSheet() { $('#sheet').hidden = $('#backdrop').hidden = true; $('#sheetBody').innerHTML = ''; opener?.isConnected && opener.focus(); }
const title = (t) => `<div class="sheet-title"><h2>${t}</h2><button class="icon-btn" data-close aria-label="閉じる"><i class="ti ti-x"></i></button></div>`;
const ICON = { 麺: 'soup', カレー: 'bowl-spoon', 魚: 'fish', 肉: 'meat', 弁当: 'package', パン: 'bread', 揚げ物: 'bowl-chopsticks', 和食: 'bowl-chopsticks', 中華: 'bowl-chopsticks' };
function photoOf(s) { const p = logsOf(s.id).find((l) => l.photo && S.urls[l.photo]); return p ? S.urls[p.photo] : s.photo_url; }
function ph(s, url = photoOf(s), cls = '') { return `<div class="ph ${cls}"><i class="ti ti-${ICON[s.kind] || 'tools-kitchen-2'}"></i>${url ? `<img src="${esc(url)}" alt="${esc(s.name)}の料理" loading="lazy" data-shop="${s.id}">` : ''}</div>`; }
// Google の写真リンクは期限が切れる。切れていたら1回だけ取り直す
document.addEventListener('error', async (e) => {
  const im = e.target; if (im.tagName !== 'IMG' || !im.dataset.shop) return; im.remove();
  const s = shop(im.dataset.shop); if (!s || !s.photo_url || DEMO || S.retried.has(s.id) || S.retried.size >= 8) return; S.retried.add(s.id);
  try { const p = await fn({ action: 'photo', name: s.name, lat: s.lat, lng: s.lng }); await db.update('shops', s.id, { photo_url: p?.url || null }); if (p?.url && $('#sheet').hidden) render(); } catch { /* 絵のまま */ }
}, true);
const yen = (s) => (s.price ? `${s.price.toLocaleString()}円` : '値段は未確認');
const tripText = (t) => `${t.by === 'ride' ? '乗り物で' : '歩いて'}${t.sure ? '' : '約'}${t.min}分`;
const opts = () => ({ now: nowMin(), back: back(), today: today(), wd: nowDate().getDay(), home: S.home || STATION, logs: S.logs, indoor: S.indoor, takeout: S.takeout, luxury: S.luxury, people: S.people, skip: S.skip });
const gmaps = (s) => s.gmaps_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.name + ' ' + (s.address || s.area))}`;

/* ---------- ホーム ---------- */
function pickCard(x, mini) {
  const s = x.shop, p = x.plan;
  return `<button class="card pick ${mini ? 'mini' : ''}" data-open="${s.id}">${ph(s)}<span class="txt"><span><b>${esc(s.name)}</b><span class="why" style="display:block">${esc(x.reason)}</span><span class="meta" style="display:block">${esc(s.area)}・${p.trip.min}分${mini ? '' : '・' + yen(s)}</span></span><span class="ret"><strong>${hhmm(p.ret)}</strong>に戻れる</span></span></button>`;
}
function renderHome() {
  const el = $('#view-home'), d = nowDate(), o = opts(), t = todayLog();
  const head = `<p class="muted small">${d.getMonth() + 1}月${d.getDate()}日（${WDJ[d.getDay()]}） ${hhmm(o.now)}</p><h2 class="hello">${t ? 'おかえりなさい' : 'きょう何食べる？'}</h2>`;
  if (!S.shops.length) {
    el.innerHTML = head + `<div class="card empty"><p>まだお店がありません。<br>下調べした${SEED.length}軒から始められます。</p><button class="btn primary" id="seedBtn">${SEED.length}軒を入れる</button><button class="btn ghost" id="ownBtn">自分で1軒ずつ足す</button></div>`;
    $('#seedBtn').onclick = seed; $('#ownBtn').onclick = openAdd; return;
  }
  const noLook = S.shops.filter((s) => !s.looked_at).length;
  const look = noLook && !DEMO ? `<div class="card pad row between" style="margin-top:12px"><span class="small">${S.busy ? `お店を調べています…（残り${noLook}軒）` : `${noLook}軒は、場所・営業時間・写真がまだです`}</span>${S.busy ? '' : '<button class="btn soft" id="lookBtn">調べる</button>'}</div>` : '';
  let body;
  if (t) body = afterCard(t) + look;
  else {
    const out = pick3(S.shops, o);
    const lux = S.logs.filter((l) => l.ate_on.slice(0, 7) === o.today.slice(0, 7) && isLux(shop(l.shop_id) || {})).length;
    body = `<div class="card pad stack"><div class="row between"><div class="when"><b>${hhmm(o.back)}</b> までに戻る・${S.people}人</div><button class="btn soft" id="timeBtn">変える</button></div>
      <div class="chips"><button class="chip ${S.indoor ? 'on' : ''}" aria-pressed="${S.indoor}" data-tog="indoor">屋内で行く</button><button class="chip ${S.takeout ? 'on' : ''}" aria-pressed="${S.takeout}" data-tog="takeout">持ち帰り</button><button class="chip ${S.luxury ? 'on' : ''}" aria-pressed="${S.luxury}" data-tog="luxury">贅沢</button></div>
      ${S.luxury ? `<p class="small muted">2,000円を超えるお店だけ。今月の贅沢は${lux}回です</p>` : ''}</div>
      <div class="sec"><h3 class="section-h">きょうの${out.length || ''}${out.length ? '軒' : 'お店'}</h3>${out.length || S.skip.size ? `<button class="btn ghost" id="moreBtn">${out.length ? 'ほかの3軒' : '最初から見る'}</button>` : ''}</div>` +
      (out.length ? pickCard(out[0]) + (out.length > 1 ? `<div class="two" style="margin-top:10px">${out.slice(1).map((x) => pickCard(x, true)).join('')}</div>` : '')
        : `<div class="card empty"><p>${S.skip.size ? '条件に合うお店は、これで全部です。' : `${hhmm(o.back)}までに戻れて、条件に合うお店がありません。`}</p><button class="btn soft" id="time2">戻る時間を変える</button></div>`) + look;
    S.shown = out.map((x) => x.shop.id); S.reasons = Object.fromEntries(out.map((x) => [x.shop.id, x.reason]));
  }
  el.innerHTML = head + body;
  bindOpen(el); bindAfter(el, t);
  $$('[data-tog]', el).forEach((b) => b.onclick = () => { S[b.dataset.tog] = !S[b.dataset.tog]; S.skip.clear(); renderHome(); });
  const on = (id, f) => { const b = $(id, el); if (b) b.onclick = f; };
  on('#timeBtn', openTime); on('#time2', openTime); on('#lookBtn', lookUpAll);
  on('#moreBtn', () => { if (S.shown.length) S.shown.forEach((i) => S.skip.add(i)); else S.skip.clear(); renderHome(); });
}
const bindOpen = (el) => $$('[data-open]', el).forEach((b) => b.onclick = () => openShop(b.dataset.open));
function openTime() {
  const n = nowMin(), cur = back();
  const quick = [30, 45, 60, 90, 120].map((m) => [m, Math.ceil((n + m) / 5) * 5]);
  openSheet(title('何時に戻る？') + `<div class="chips">${quick.map(([m, v]) => `<button class="chip ${v === cur ? 'on' : ''}" data-v="${v}">${m < 60 ? m + '分' : m === 90 ? '1時間半' : m / 60 + '時間'}後（${hhmm(v)}）</button>`).join('')}</div>
    <label class="field"><span>時刻で決める</span><input type="time" id="backT" value="${hhmm(cur).padStart(5, '0')}"></label>
    <div class="field"><span>人数</span><div class="three">${[1, 2, 3].map((k) => `<button class="chip ${S.people === k ? 'on' : ''}" data-p="${k}">${k === 3 ? '3人以上' : k + '人'}</button>`).join('')}</div></div>
    <button class="btn primary block" id="timeOk">これで探す</button>`);
  const paint = () => $$('[data-v]').forEach((b) => b.classList.toggle('on', toMin($('#backT').value) === +b.dataset.v));
  $$('[data-v]').forEach((b) => b.onclick = () => { $('#backT').value = hhmm(+b.dataset.v).padStart(5, '0'); paint(); });
  $('#backT').oninput = paint;
  $$('[data-p]').forEach((b) => b.onclick = () => { S.people = +b.dataset.p; $$('[data-p]').forEach((x) => x.classList.toggle('on', x === b)); });
  $('#timeOk').onclick = () => { const v = toMin($('#backT').value); if (v == null || v <= nowMin()) return toast('いまより後の時刻にしてください'); S.back = v; S.skip.clear(); closeSheet(); renderHome(); };
}

/* ---------- 食後 ---------- */
const WAITS = [['すぐ', 0], ['10分くらい', 10], ['もっと', 20]], VERD = [['また行く', 'again'], ['ふつう', 'ok'], ['もういい', 'no']];
function afterCard(l) {
  const s = shop(l.shop_id); if (!s) return '';
  return `<div class="card pad stack" data-log="${l.id}"><button class="row" style="text-align:left" data-open="${s.id}">${ph(s, l.photo && S.urls[l.photo] || photoOf(s), 'after')}<span><b style="font:900 18px/1.5 var(--head)">${esc(s.name)}</b><span class="small muted" style="display:block">${l.ate_on === today() ? '今日' : md(l.ate_on)}・${l.people >= 3 ? '3人以上' : l.people + '人'}${l.togo ? '・持ち帰り' : ''}</span></span></button>
    <h3 class="section-h">並んだ？</h3><div class="three">${WAITS.map(([t, v]) => `<button class="chip ${l.wait_min === v ? 'on' : ''}" aria-pressed="${l.wait_min === v}" data-wait="${v}">${t}</button>`).join('')}</div>
    <h3 class="section-h">また行く？</h3><div class="three">${VERD.map(([t, v]) => `<button class="chip honey ${l.verdict === v ? 'on' : ''}" aria-pressed="${l.verdict === v}" data-verd="${v}">${t}</button>`).join('')}</div>
    <div class="two"><label class="btn soft"><i class="ti ti-camera"></i>${l.photo ? '写真を変える' : '写真を足す'}<input type="file" accept="image/*" hidden data-photo></label><button class="btn danger" data-undo>取り消す</button></div></div>`;
}
function bindAfter(root, l) {
  const c = l && $(`[data-log="${l.id}"]`, root); if (!c) return;
  const save = async (p) => { if (await guard(async () => { await db.update('logs', l.id, p); return 1; })) { if ($('#sheet').hidden) render(); else openLog(l.id); } };
  $$('[data-wait]', c).forEach((b) => b.onclick = () => save({ wait_min: +b.dataset.wait }));
  $$('[data-verd]', c).forEach((b) => b.onclick = () => save({ verdict: b.dataset.verd }));
  $('[data-undo]', c).onclick = async () => { if (!confirm('この記録を消しますか？')) return; if (await guard(async () => { await db.remove('logs', l.id); return 1; })) { closeSheet(); render(); } };
  $('[data-photo]', c).onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return; if (DEMO) return toast('お試しでは写真を保存しません'); toast('写真を保存しています…');
    await guard(async () => {
      const blob = await compress(f), path = `lunch/${S.user.id}/${crypto.randomUUID()}.jpg`, old = l.photo;
      const { error } = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }); if (error) throw error;
      await db.update('logs', l.id, { photo: path }); if (old) sb.storage.from('photos').remove([old]);
      await signPhotos(); toast('写真を足しました'); if ($('#sheet').hidden) render(); else openLog(l.id);
    }, '写真を保存できませんでした');
  };
}
async function compress(file) {
  const url = URL.createObjectURL(file);
  try { const im = new Image(); im.src = url; await im.decode(); const k = Math.min(1, 1280 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = im.naturalWidth * k; c.height = im.naturalHeight * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8)); } finally { URL.revokeObjectURL(url); }
}
async function signPhotos() {
  const need = S.logs.map((l) => l.photo).filter((p) => p && !S.urls[p]); if (!need.length || DEMO) return;
  const { data } = await sb.storage.from('photos').createSignedUrls(need, 604800); (data || []).forEach((x) => { if (x.signedUrl) S.urls[x.path] = x.signedUrl; });
}
function openLog(id) { const l = S.logs.find((x) => x.id === id); if (!l) return; openSheet(title(`${md(l.ate_on)}の昼めし`) + afterCard(l)); bindOpen($('#sheet')); bindAfter($('#sheet'), l); }

/* ---------- お店 ---------- */
function openShop(id) {
  const s = shop(id); if (!s) return; const o = opts(), p = plan(s, o), ls_ = logsOf(id), rs = openRanges(s, o.wd);
  const slots = [660, 690, 720, 750, 780, 810], here = slotOf(p.arrive);
  const w = slots.map((t) => { const a = ls_.filter((l) => l.wait_min != null && l.left_at != null && slotOf(l.left_at + p.trip.min) === t); return a.length ? Math.round(a.reduce((x, l) => x + l.wait_min, 0) / a.length) : null; });
  const late = p.ret > o.back, closed = rs && !rs.some(([a, b]) => p.arrive >= a && p.arrive < b);
  const ind = { yes: '屋内で行ける', maybe: '屋内で行けそう（未確認）', no: '外を歩く' }[s.indoor];
  openSheet(`${ph(s).replace('class="ph ', 'class="ph hero ').replace('</div>', '<button class="icon-btn" data-close aria-label="閉じる"><i class="ti ti-x"></i></button></div>')}
    <div class="d-head"><div><h2>${esc(s.name)}</h2><p class="small muted">${esc([s.area, s.place].filter(Boolean).join('・'))}</p></div><div class="d-ret"><strong>${hhmm(p.ret)}</strong>${late ? '戻りに遅れる' : 'に戻れる'}</div></div>
    <div class="tags">${ind ? `<span class="tag navy">${ind}</span>` : ''}<span class="tag ${isLux(s) ? 'honey' : ''}">${isLux(s) ? '贅沢 ' : ''}${yen(s)}</span><span class="tag">${esc(s.kind)}</span>${s.takeout !== 'none' ? `<span class="tag">${s.takeout === 'only' ? '持ち帰りのみ' : '持ち帰りできる'}</span>` : ''}</div>
    ${closed ? '<p class="note">着くころは営業時間の外のようです</p>' : S.reasons?.[id] ? `<p class="note">${esc(S.reasons[id])}</p>` : ''}
    ${s.price_note ? `<p class="small muted">値段は${esc(s.price_note)}です</p>` : ''}
    <div class="card lines"><div><span>${tripText(p.trip)}</span><b>${hhmm(p.arrive)} 着く</b></div><div><span>${p.togo ? '受け取り' : '待ちと食事'}で${p.wait.min + p.eat}分${p.wait.known ? '' : '（めやす）'}</span><b>${hhmm(p.leave)} 出る</b></div><div><span>${late ? `${hhmm(o.back)}に${-p.spare}分おくれる` : `${hhmm(o.back)}まで${p.spare}分の余裕`}</span><b>${hhmm(p.ret)} 戻る</b></div></div>
    ${s.indoor === 'maybe' ? '<div class="card pad stack"><b class="small">外に出ずに行けますか？</b><div class="two"><button class="chip" data-ind="yes">行ける</button><button class="chip" data-ind="no">外を歩く</button></div></div>' : ''}
    <div class="stack"><h3 class="section-h">待ち時間のきろく</h3>${w.some((x) => x != null) ? `<div class="waits">${slots.map((t, i) => `<div class="${t === here ? 'on' : ''}">${hhmm(t)}<b>${w[i] == null ? '−' : w[i] === 0 ? 'すぐ' : w[i] + '分'}</b></div>`).join('')}</div>` : '<p class="small muted">まだありません。食後に「並んだ？」を押すと貯まります</p>'}</div>
    <div class="card lines small"><div><span>営業時間</span><b>${esc(s.hours || '未確認')}</b></div>${s.closed_days?.length ? `<div><span>定休日</span><b>${s.closed_days.map((d) => WDJ[d]).join('・')}</b></div>` : ''}<div><span>行った回数</span><b>${ls_.length ? `${ls_.length}回（前回は${md(ls_[0].ate_on)}）` : 'まだ'}</b></div>${s.memo ? `<div><span>メモ</span><b>${esc(s.memo)}</b></div>` : ''}</div>
    <div class="row between"><button class="btn ghost" id="editShop">お店の情報を直す</button>${s.url ? `<a class="btn ghost" href="${esc(s.url)}" target="_blank" rel="noopener">食べログ</a>` : ''}</div>
    <div class="actions"><a class="btn" href="${esc(gmaps(s))}" target="_blank" rel="noopener">地図</a><button class="btn soft" id="sendShop">相方に送る</button><button class="btn primary" id="goShop">ここにする</button></div>`);
  $('#editShop').onclick = () => openEdit(s);
  $('#sendShop').onclick = async () => {
    const text = `きょうの昼、ここどう？\n${s.name}（${s.area}・${yen(s)}）\n${hhmm(p.arrive)}着、${hhmm(p.ret)}戻り`;
    try { if (navigator.share) await navigator.share({ text, url: gmaps(s) }); else { await navigator.clipboard.writeText(text + '\n' + gmaps(s)); toast('コピーしました。LINEなどに貼ってください'); } } catch (e) { if (e.name !== 'AbortError') toast('送れませんでした'); }
  };
  $('#goShop').onclick = async (e) => {
    if (todayLog() && !confirm('今日はもう記録があります。もう1軒足しますか？')) return; e.target.disabled = true;
    const r = await guard(() => db.insert('logs', [{ shop_id: s.id, ate_on: today(), left_at: nowMin(), people: S.people, togo: p.togo }])); e.target.disabled = false;
    if (r) { closeSheet(); show('home'); toast('決まりました。いってらっしゃい'); }
  };
  $$('[data-ind]').forEach((b) => b.onclick = async () => { if (await guard(async () => { await db.update('shops', id, { indoor: b.dataset.ind }); return 1; })) { render(); openShop(id); } });
}
const srow = (s, extra = '') => `<button class="card srow" data-open="${s.id}">${ph(s)}<span class="grow"><b>${esc(s.name)}</b><span class="meta" style="display:block">${esc(s.area)}・${esc(s.kind)}・${yen(s)}</span>${extra}</span></button>`;
function renderList() {
  const el = $('#view-list'), done = new Set(S.logs.map((l) => l.shop_id));
  el.innerHTML = `<div class="stack" style="padding:6px 0 12px"><div class="search"><i class="ti ti-search"></i><input id="q" type="search" placeholder="店名・ジャンル・ビルで探す" aria-label="お店を探す" value="${esc(S.q)}"></div>
    <div class="chips">${[['all', 'すべて'], ['done', '行った'], ['new', 'まだ']].map(([v, t]) => `<button class="chip ${S.filter === v ? 'on' : ''}" data-f="${v}">${t}</button>`).join('')}</div>
    <div class="chips scroll">${AREAS.filter((a) => S.shops.some((s) => s.area === a)).map((a) => `<button class="chip ${S.area === a ? 'on' : ''}" data-a="${a}">${a}</button>`).join('')}</div></div><div class="stack" id="rows"></div>`;
  const rows = () => {
    const q = S.q.trim().toLowerCase();
    const a = S.shops.filter((s) => (!S.area || s.area === S.area) && (S.filter === 'all' || (S.filter === 'done') === done.has(s.id)) && (!q || [s.name, s.genre, s.kind, s.place, s.area, s.memo].join(' ').toLowerCase().includes(q)));
    $('#rows').innerHTML = a.length ? `<p class="small muted">${a.length}軒</p>` + a.map((s) => { const n = logsOf(s.id); return srow(s, n.length ? `<span class="meta" style="display:block">${n.length}回・前回${md(n[0].ate_on)}</span>` : ''); }).join('') : '<div class="empty">合うお店がありません</div>'; bindOpen($('#rows'));
  };
  rows(); $('#q').oninput = (e) => { S.q = e.target.value; rows(); };
  $$('[data-f]', el).forEach((b) => b.onclick = () => { S.filter = b.dataset.f; renderList(); });
  $$('[data-a]', el).forEach((b) => b.onclick = () => { S.area = S.area === b.dataset.a ? '' : b.dataset.a; renderList(); });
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
    <button class="btn primary">保存</button>${s.id ? '<button type="button" class="btn danger" id="delShop">このお店を消す</button>' : ''}</form>`);
  $$('[data-d]').forEach((b) => b.onclick = () => b.setAttribute('aria-pressed', b.classList.toggle('on')));
  $('#ef').onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target), g = (k) => String(f.get(k) || '').trim() || null, btn = $('.btn.primary', e.target); btn.disabled = true;
    const closed = $$('[data-d].on').map((b) => +b.dataset.d);
    const v = { name: g('name'), area: g('area'), kind: g('kind'), price: +g('price') || null, walk_min: +g('walk_min') || null, indoor: g('indoor'), takeout: g('takeout'), place: g('place'), hours: g('hours'), closed_days: closed.length ? closed : s.closed_days ? [] : null, small: !!f.get('small'), memo: g('memo') };
    if (v.price !== (s.price ?? null)) v.price_note = null;
    let id = s.id;
    const ok = await guard(async () => {
      if (id) await db.update('shops', id, v); else id = (await db.insert('shops', [{ genre: s.genre || null, address: s.address || null, lat: s.lat ?? null, lng: s.lng ?? null, gmaps_url: s.gmaps_url || null, url: s.url || null, ...v }]))[0].id; return 1;
    });
    btn.disabled = false; if (!ok) return; render(); openShop(id); toast('保存しました'); if (!s.id && !DEMO) lookUp(shop(id)).then(() => { if (!$('#sheet').hidden && $('#goShop')) openShop(id); render(); }).catch(() => {});
  };
  if (s.id) $('#delShop').onclick = async () => { const n = logsOf(s.id).length; if (!confirm(`「${s.name}」を消しますか？${n ? `\n${n}回分の記録も消えます。` : ''}`)) return; if (await guard(async () => { await db.remove('shops', s.id); return 1; })) { closeSheet(); render(); } };
}
async function seed(e) { e.target.disabled = true; const have = new Set(S.shops.map((s) => s.name)); await guard(() => db.insert('shops', SEED.filter((s) => !have.has(s.name)))); render(); if (S.shops.length) toast(`${S.shops.length}軒を入れました`); }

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
  if (!s.photo_url) { try { const q = await fn({ action: 'photo', name: s.name, lat, lng }); if (q?.url) v.photo_url = q.url; } catch { /* 絵のまま */ } }
  await db.update('shops', s.id, v);
}
async function lookUpAll() {
  if (S.busy) return; S.busy = true; render(); let bad = 0;
  for (const s of S.shops.filter((x) => !x.looked_at)) { try { await lookUp(s); bad = 0; } catch (e) { console.warn(e); if (++bad >= 3) { toast('うまく調べられません。時間をおいて試してください'); break; } } if (S.view === 'home' && $('#sheet').hidden) renderHome(); }
  S.busy = false; render();
}

/* ---------- 地図 ---------- */
let map, layer;
async function renderMap() {
  if (!window.L) {
    try { await new Promise((ok, ng) => { const c = document.createElement('link'); c.rel = 'stylesheet'; c.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css'; document.head.append(c); const j = document.createElement('script'); j.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js'; j.onload = ok; j.onerror = ng; document.head.append(j); }); } catch { return toast('地図を読み込めませんでした'); }
  }
  const h = S.home || STATION;
  if (!map) { map = L.map('map', { zoomControl: false }).setView([h.lat, h.lng], 15); L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map); layer = L.layerGroup().addTo(map); }
  map.invalidateSize(); layer.clearLayers(); const done = new Set(S.logs.map((l) => l.shop_id));
  L.marker([h.lat, h.lng], { title: h.name, alt: h.name }).addTo(layer).bindTooltip('出発地');
  const on = S.shops.filter((s) => s.lat != null);
  on.forEach((s) => L.circleMarker([s.lat, s.lng], { radius: 10, weight: 3, color: '#fff', fillColor: done.has(s.id) ? '#FFB020' : '#1F3A6E', fillOpacity: 1 }).addTo(layer).bindTooltip(esc(s.name)).on('click', () => openShop(s.id)));
  if (!on.length) toast('場所がわかったお店から、地図に出ます');
}

/* ---------- きろく ---------- */
function renderLog() {
  const el = $('#view-log'), T = today(), seg = `<div class="row between" style="padding:6px 0 12px"><h2 style="font-size:24px">きろく</h2><div class="row"><button class="chip ${S.logTab === 'week' ? 'on' : ''}" data-l="week">今週</button><button class="chip ${S.logTab === 'cal' ? 'on' : ''}" data-l="cal">カレンダー</button></div></div>`;
  let body;
  if (S.logTab === 'week') {
    const d = nowDate(), mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const days = [0, 1, 2, 3, 4].map((i) => { const x = new Date(mon); x.setDate(mon.getDate() + i); return ymd(x); });
    const cell = (k) => { const l = S.logs.find((x) => x.ate_on === k), s = l && shop(l.shop_id), n = k === T ? '今日' : WDJ[wdOf(k)]; return s ? `<button class="day ${k === T ? 'today' : ''}" data-lg="${l.id}">${photoOf(s) ? ph(s, l.photo && S.urls[l.photo] || photoOf(s)) : `<div class="ph">${esc(s.kind)}</div>`}<b>${n}</b><br>${esc(s.area)}</button>` : `<div class="day none">${n}</div>`; };
    const mo = S.logs.filter((l) => l.ate_on.slice(0, 7) === T.slice(0, 7)), lux = mo.filter((l) => isLux(shop(l.shop_id) || {})).length, done = new Set(S.logs.map((l) => l.shop_id));
    body = `<div class="week">${days.map(cell).join('')}</div><p class="note" style="margin-top:14px">今月は${mo.length}回。贅沢（2,000円超）は${lux}回です</p>
      <div class="sec"><h3 class="section-h">丸の内制覇</h3></div><div class="card pad stack">${AREAS.map((a) => { const all = S.shops.filter((s) => s.area === a), n = all.filter((s) => done.has(s.id)).length; return all.length ? `<div><div class="row between small"><b>${a}</b><span>${n} / ${all.length}軒</span></div><div class="bar"><i style="width:${n / all.length * 100}%"></i></div></div>` : ''; }).join('') || '<p class="small muted">お店を足すと出ます</p>'}</div>
      <div class="sec"><h3 class="section-h">最近の昼めし</h3><button class="btn ghost" id="pastBtn">前の日の分を足す</button></div><div class="stack">${[...S.logs].sort((a, b) => b.ate_on.localeCompare(a.ate_on)).slice(0, 20).map((l) => { const s = shop(l.shop_id); return s ? `<button class="card srow" data-lg="${l.id}">${ph(s, l.photo && S.urls[l.photo] || photoOf(s))}<span><b>${esc(s.name)}</b><span class="meta">${md(l.ate_on)}（${WDJ[wdOf(l.ate_on)]}）${l.verdict ? '・' + VERD.find((v) => v[1] === l.verdict)[0] : ''}</span></span></button>` : ''; }).join('') || '<p class="small muted">まだ記録がありません</p>'}</div>`;
  } else {
    const m = S.month || T.slice(0, 7), [y, mm] = m.split('-').map(Number), first = new Date(y, mm - 1, 1).getDay(), n = new Date(y, mm, 0).getDate();
    body = `<div class="row between"><button class="icon-btn" data-m="-1" aria-label="前の月"><i class="ti ti-chevron-left"></i></button><b>${y}年${mm}月</b><button class="icon-btn" data-m="1" aria-label="次の月"><i class="ti ti-chevron-right"></i></button></div><div class="cal">${WDJ.map((w) => `<span class="w">${w}</span>`).join('')}${'<span></span>'.repeat(first)}${Array.from({ length: n }, (_, i) => { const k = `${m}-${String(i + 1).padStart(2, '0')}`, l = S.logs.find((x) => x.ate_on === k), s = l && shop(l.shop_id); return s ? `<button data-lg="${l.id}" aria-label="${md(k)} ${esc(s.name)}">${i + 1}<small>${esc(s.kind)}</small></button>` : `<span>${i + 1}</span>`; }).join('')}</div>`;
  }
  el.innerHTML = seg + body;
  $$('[data-l]', el).forEach((b) => b.onclick = () => { S.logTab = b.dataset.l; renderLog(); });
  $$('[data-lg]', el).forEach((b) => b.onclick = () => openLog(b.dataset.lg));
  $$('[data-m]', el).forEach((b) => b.onclick = () => { const [y, m] = (S.month || T.slice(0, 7)).split('-').map(Number); S.month = ymd(new Date(y, m - 1 + +b.dataset.m, 1)).slice(0, 7); renderLog(); });
  if ($('#pastBtn')) $('#pastBtn').onclick = openPast;
}
function openPast() {
  if (!S.shops.length) return toast('先にお店を足してください');
  const y = nowDate(); y.setDate(y.getDate() - 1);
  openSheet(title('前の日の分を足す') + `<form class="stack" id="pf"><label class="field"><span>日付</span><input type="date" name="d" required max="${today()}" value="${ymd(y)}"></label><label class="field"><span>お店</span><select name="s">${[...S.shops].sort((a, b) => a.name.localeCompare(b.name, 'ja')).map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label><button class="btn primary">足す</button></form>`);
  $('#pf').onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target); const r = await guard(() => db.insert('logs', [{ shop_id: f.get('s'), ate_on: f.get('d'), left_at: null, people: 2, togo: shop(f.get('s')).takeout === 'only' }])); if (r) { render(); openLog(r[0].id); } };
}

/* ---------- 設定 ---------- */
function openSettings() {
  const h = S.home || STATION;
  openSheet(title('設定') + `<div class="card pad stack"><h3 class="section-h">出発地</h3><p class="small">${esc(h.name)}${S.home ? '' : '（仮）'}</p><p class="small muted">会社のビルを選ぶと、徒歩の時間が正しくなります。出発地はこのスマホの中だけに残ります</p><form class="row" id="homeF"><input id="hq" class="grow" placeholder="ビルの名前" aria-label="ビルの名前" style="min-height:46px;border-radius:12px;border:1.5px solid var(--line);padding:8px 12px"><button class="btn soft">探す</button></form><div class="stack" id="homes"></div></div>
    <div class="card pad stack"><h3 class="section-h">データ</h3><p class="small muted">お店${S.shops.length}軒・記録${S.logs.length}回</p><button class="btn soft" id="expBtn">バックアップを保存</button>${SEED.some((s) => !S.shops.some((x) => x.name === s.name)) ? '<button class="btn soft" id="seed2">下調べしたお店を入れる</button>' : ''}</div>
    ${DEMO ? '' : '<button class="btn danger" id="outBtn">ログアウト</button>'}`);
  $('#homeF').onsubmit = async (e) => {
    e.preventDefault(); const q = $('#hq').value.trim(); if (!q) return; $('#homes').innerHTML = '<p class="small muted">探しています…</p>';
    try { const r = await fn({ action: 'search', q, lat: STATION.lat, lng: STATION.lng, deep: false }); const a = (r.places || []).filter((p) => p.lat != null).slice(0, 5); $('#homes').innerHTML = a.map((p, i) => `<button class="btn" data-h="${i}" style="white-space:normal">${esc(p.name)}</button>`).join('') || '<p class="small muted">見つかりませんでした</p>'; $$('[data-h]').forEach((b) => b.onclick = () => { const p = a[+b.dataset.h]; S.home = { name: p.name, lat: p.lat, lng: p.lng }; ls.set('home', S.home); closeSheet(); render(); toast('出発地を変えました'); }); } catch { $('#homes').innerHTML = '<p class="err">探せませんでした</p>'; }
  };
  $('#expBtn').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ shops: S.shops, logs: S.logs }, null, 1)], { type: 'application/json' })); a.download = `hirumeshi-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  if ($('#seed2')) $('#seed2').onclick = (e) => { seed(e).then(closeSheet); };
  if ($('#outBtn')) $('#outBtn').onclick = async () => { if (confirm('ログアウトしますか？\nおみせ帖とレシピ帖も、このスマホではログアウトになります。')) { await sb.auth.signOut({ scope: 'local' }); location.reload(); } };
}

/* ---------- 起動 ---------- */
const render = () => ({ home: renderHome, list: renderList, map: renderMap, log: renderLog }[S.view]());
function show(v) { S.view = v; ['home', 'list', 'map', 'log'].forEach((x) => { $('#view-' + x).hidden = x !== v; }); $$('.tab[data-view]').forEach((b) => { b.classList.toggle('on', b.dataset.view === v); if (b.dataset.view === v) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }); render(); }
$$('.tab[data-view]').forEach((b) => b.onclick = () => show(b.dataset.view));
$('#addBtn').onclick = openAdd; $('#settingsBtn').onclick = openSettings; $('#backdrop').onclick = closeSheet;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });
// 開き直したら「いま」の時刻で選び直す
let left = 0, opened = today();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { left = Date.now(); return; }
  if ($('#app').hidden || !$('#sheet').hidden) return;
  if (opened !== today() || (S.back != null && S.back <= nowMin() + 10)) { S.back = null; S.skip.clear(); opened = today(); }
  if (Date.now() - left > 60000 && S.view === 'home') renderHome();
});
async function start(user) {
  S.user = user; $('#login').hidden = true; $('#app').hidden = false;
  try { Object.assign(S, await db.load()); } catch (e) {
    console.warn(e); const none = /does not exist|schema cache/i.test(e.message || '');
    $('#view-home').innerHTML = `<div class="card empty"><p>${none ? 'データの置き場所の準備がまだです（hirumeshi.sql を実行してください）' : 'データを読めませんでした。電波を確かめてください'}</p><button class="btn primary" id="again">もう一度</button></div>`; $('#again').onclick = () => location.reload(); return;
  }
  show('home'); signPhotos().then(() => { if (Object.keys(S.urls).length && $('#sheet').hidden) render(); }).catch(() => {});
}
$('#loginForm').onsubmit = async (e) => {
  e.preventDefault(); const f = new FormData(e.target), b = $('button', e.target); b.disabled = true; $('#loginErr').hidden = true;
  const { data, error } = await sb.auth.signInWithPassword({ email: f.get('email').trim(), password: f.get('password') }); b.disabled = false;
  if (error) { $('#loginErr').textContent = 'メールアドレスかパスワードが違うようです。'; $('#loginErr').hidden = false; return; } e.target.reset(); start(data.user);
};
(async () => { if (DEMO) return start({ id: 'demo' }); const { data: { session } } = await sb.auth.getSession(); if (session) start(session.user); else $('#login').hidden = false; })();
