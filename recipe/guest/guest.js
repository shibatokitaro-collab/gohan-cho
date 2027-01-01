/* レシピ帖 ゲスト用：見るだけのページ。
   データは サーバーの係（recipe-ai の guest）が選んで渡したものだけ。保存する機能は何も持たない */
'use strict';

const cfg = window.GOHAN_CONFIG;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stored = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 保存できなくても動く */ } };
const linkKey = () => (location.hash.match(/k=([0-9a-f]{64})/) || [])[1] || '';

const G = { list: [], at: 0, sort: 'score', q: '', scale: stored('guest-scale', {}) };
const C = { id: null, i: 0, done: new Set(), fold: true, wake: null, yomi: null };
// 家にあるもの・買い物リストは この端末の中だけに置く（ふたりのリストとは別）
// have は {name, qty}。前の版は名前だけだったので そろえる
const P = { have: stored('guest-pantry', []).map((x) => (typeof x === 'string' ? { name: x, qty: '' } : x)), shop: stored('guest-shop', []), seq: 0 };
const isOut = (p) => /^0(?![.\d\/])/.test(p.qty);
const pantryKeys = () => P.have.filter((p) => !isOut(p)).map((p) => nk(p.name)).filter(Boolean);
// 材料の名前に いちばん近い「家にあるもの」。玉ねぎと長ねぎは 別のものとして扱う
function haveItem(name) {
  const a = nk(name), onion = (s) => /玉ねぎ|玉葱|たまねぎ/.test(s);
  return P.have.filter((p) => p.qty && !isOut(p) && nk(p.name) && (nk(p.name) === a || a.includes(nk(p.name)) || (a.length > 1 && nk(p.name).includes(a))) && onion(nk(p.name)) === onion(a))
    .sort((x, y) => (nk(y.name) === a) - (nk(x.name) === a) || nk(y.name).length - nk(x.name).length)[0] || null;
}
const haveQty = (name) => haveItem(name)?.qty || '';

// ふたりのアプリにログインしている端末にだけ「戻る」を出す（家族の端末には出ない）
try { $('#toApp').hidden = !Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k)); } catch { /* 出さないだけ */ }

/* ---------- 読み込み ---------- */
function message(icon, text, retry) {
  $('#head').hidden = true;
  $('#list').innerHTML = `<div class="empty" style="grid-column:1/-1"><i class="ti ti-${icon}"></i>${esc(text)}${retry ? '<br><button class="btn soft" id="retry" style="margin-top:14px">もう一度読み込む</button>' : ''}</div>`;
  if (retry) $('#retry').onclick = load;
}
async function load() {
  const key = linkKey();
  if (!key) { message('link-off', 'このページは、送られてきたリンクから開いてください。'); return; }
  try {
    const r = await fetch(cfg.supabaseUrl + '/functions/v1/recipe-ai', {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.supabaseKey }, body: JSON.stringify({ action: 'guest', key }),
    });
    if (r.status === 403) { G.list = []; G.at = 0; history.replaceState(null, ''); render(); message('link-off', 'このリンクは使えなくなりました。新しいリンクを送ってもらってください。'); return; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    G.list = (await r.json()).recipes || []; G.at = Date.now();
    $('#head').hidden = false; render();
  } catch (e) {
    console.error(e);
    if (!G.at) message('wifi-off', '読み込めませんでした。通信を確認してください。', true);
  }
}

/* ---------- 一覧 ---------- */
const byId = (id) => G.list.find((r) => r.id === id);
const scoreHtml = (r) => (r.score != null ? `<span class="score">${r.score}<small>点</small></span>` : r.made ? '' : '<span class="g-yet">まだ作っていません</span>');
function thumb(r) {
  return r.cover ? `<div class="thumb" style="background-image:url('${esc(r.cover)}')"></div>` : '<div class="thumb"><i class="ti ti-bowl-chopsticks"></i></div>';
}
function renderList() {
  const words = G.q.normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean);
  const list = G.list.filter((r) => {
    const t = [r.title, r.creator, ...(r.tags || []), ...(r.ingredients || []).map((i) => i.name)].join(' ').normalize('NFKC').toLowerCase();
    return words.every((w) => t.includes(w));
  });
  // サーバーからは新しい順で届く（sort は順番を保つ）
  if (G.sort === 'score') list.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  if (G.sort === 'quick') list.sort((a, b) => (a.minutes || 9999) - (b.minutes || 9999));
  const card = (r, badge = '') => `<button class="rcard" data-open="${esc(r.id)}">${thumb(r)}<div class="info">
      <div class="name">${r.hall ? '<i class="ti ti-crown" style="color:var(--gold)" aria-label="殿堂入り"></i> ' : ''}${esc(r.title)}</div>
      ${r.minutes ? `<div class="meta">${esc(durLabel(r.minutes * 60))}</div>` : ''}${badge}${scoreHtml(r)}</div></button>`;
  const sorts = [['score', '点数が高い順'], ['new', '新しい順'], ['quick', '早く作れる順']];
  const picker = `<select id="listSort" aria-label="並び順">${sorts.map(([v, t]) => `<option value="${v}"${v === G.sort ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  // 作ったものも まだのものも ひとつの一覧に。まだのものは 点数のところに そう書く
  const top = !words.length && G.list.length;
  const buy = P.shop.filter((x) => !x.done).length;
  const tools = top ? `<div class="g-tools"><button class="btn line" data-panel="pantry"><i class="ti ti-fridge"></i>家にあるもの${P.have.length ? `<small>${P.have.length}</small>` : ''}</button><button class="btn line" data-panel="shop"><i class="ti ti-shopping-cart"></i>買い物リスト${buy ? `<small>${buy}</small>` : ''}</button></div>` : '';
  const keys = pantryKeys();
  const can = top && keys.length ? G.list.map((r) => ({ r, main: matchRecipe(r, keys).main, missing: toBuy(scaled(r), keys) }))
    .filter((x) => { const no = x.missing.filter((i) => !i.short).length; return x.main.length && no <= 2 && x.main.length > no; })   // 量が足りないだけの料理も 候補に残す
    .sort((a, b) => a.missing.length - b.missing.length || (b.r.score ?? -1) - (a.r.score ?? -1)).slice(0, 6) : [];
  const canHtml = can.length ? `<div class="g-group"><h2>いま作れる料理</h2></div>${can.map(({ r, missing }) => card(r, `<div class="g-need${missing.length ? '' : ' ok'}">${missing.length ? `買うもの：${esc(missing.map((i) => i.name + (i.short ? `（あと${i.short}）` : '')).join('・'))}` : '材料は全部あります'}</div>`)).join('')}` : '';
  $('#list').innerHTML = list.length ? `${tools}${canHtml}<div class="g-group"><h2>${words.length ? '見つかった料理' : 'すべての料理'}<small>${list.length}品</small></h2>${picker}</div>${list.map((r) => card(r)).join('')}`
    : `<div class="empty" style="grid-column:1/-1"><i class="ti ti-search"></i>${G.list.length ? '見つかりませんでした。' : 'まだレシピがありません。'}</div>`;
  $$('[data-open]').forEach((b) => b.onclick = () => open({ id: b.dataset.open }));
  $$('[data-panel]').forEach((b) => b.onclick = () => open({ panel: b.dataset.panel }));
  if ($('#listSort')) $('#listSort').onchange = (e) => { G.sort = e.target.value; renderList(); };
}
$('#q').oninput = (e) => { G.q = e.target.value; renderList(); };

/* ---------- 画面の行き来（端末の「戻る」でも閉じられるように 履歴を使う） ---------- */
function open(st) { history.pushState(st, ''); render(); }
const back = () => history.back();
let shown = null;
function render() {
  const st = history.state || {}, r = st.id && byId(st.id);
  renderList();
  const panel = !r && st.panel, sheet = (!!r && !st.cook) || !!panel, cook = !!r && !!st.cook, now = r ? r.id : panel || null;
  if (P.used && P.used.id !== now) P.used = null;   // ほかへ移ったら「引きました」の知らせは片づける
  if (panel) renderPanel(panel); else if (sheet) renderDetail(r);
  if (sheet && (shown !== now || P.used?.fresh)) { $('#sheetBody').scrollTop = 0; if (P.used) P.used.fresh = false; }
  shown = now;
  $('#sheet').hidden = $('#backdrop').hidden = !sheet;
  $('#cook').hidden = !cook;
  if (cook) { if (C.id !== r.id) Object.assign(C, { id: r.id, i: 0, done: new Set(), fold: true, yomi: yomiMap(r) }); if (st.video != null) hush(); renderCook(); keepAwake(); }
  else { C.id = null; voiceOff(); C.wake?.release().catch(() => {}); C.wake = null; }
  renderVideo(st.video != null && r ? videoId(r) : '', st.video);
  renderTimers();
}
// 動画：YouTube に移らず、ページの上に重ねて流す。閉じれば 見ていた手順にそのまま戻る
function videoId(r) {
  if (r.source !== 'youtube') return '';
  return (String(r.source_url || '').match(/(?:[?&]v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/) || [])[1] || '';
}
function renderVideo(id, t) {
  const old = $('#gVideo');
  if (!id) { old?.remove(); return; }
  if (old) return;
  const d = document.createElement('div');
  d.id = 'gVideo'; d.className = 'g-video'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', '動画');
  d.innerHTML = `<div class="g-video-box"><iframe src="https://www.youtube-nocookie.com/embed/${id}?start=${t | 0}&autoplay=1&playsinline=1&rel=0" title="料理の動画" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>
    <div class="row gap8"><button class="btn primary" id="gVideoX"><i class="ti ti-x"></i>動画を閉じる</button><a class="btn line" href="https://www.youtube.com/watch?v=${id}&t=${t | 0}s" target="_blank" rel="noopener noreferrer"><i class="ti ti-brand-youtube"></i>YouTubeで開く</a></div>`;
  document.body.appendChild(d);
  $('#gVideoX').onclick = back;
}
window.addEventListener('popstate', render);
window.addEventListener('hashchange', () => location.reload());
$('#backdrop').onclick = back;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && (history.state?.id || history.state?.panel)) back(); });

/* ---------- レシピ ---------- */
const scaled = (r) => scaleRecipe(r, G.scale[r.id]);
function servHtml(r) {
  const base = servingsOf(r.servings); if (!base) return `<span class="muted small">${esc(r.servings || '')}</span>`;
  return servButtons(r, G.scale[r.id] || base);
}
const servNote = (r) => (scaled(r) === r ? '' : `<p class="serv-note">もとは${esc(r.servings)}。${SERV_NOTE}</p>`);
function bindServ(root, r, after) {
  $$('[data-serv]', root).forEach((b) => b.onclick = () => {
    const n = Number(b.dataset.serv); if (n === servingsOf(r.servings)) delete G.scale[r.id]; else G.scale[r.id] = n;
    store('guest-scale', G.scale); after();
  });
}
function ingRows(r, row) {
  let grp = null;
  return r.ingredients.map((i, k) => {
    const head = i.group && i.group !== grp ? `<div class="ing-grp">${esc(i.group)}</div>` : ''; grp = i.group || null;
    return head + row(i, k);
  }).join('');
}
const webUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');
function renderDetail(r) {
  const q = scaled(r), am = stepAmounts(q), url = webUrl(r.source_url), keys = pantryKeys(), made = P.used?.id === r.id;
  // 作ったあとは 残りの量で「足りない」と出さない
  const missing = made ? [] : toBuy(q, keys), short = new Map(missing.filter((i) => i.short).map((i) => [i.at, i.short]));
  const mark = (i, k) => {
    if (!keys.length) return '';
    if (short.has(k)) return '<span class="mark need" title="足りない"><i class="ti ti-plus" aria-label="足りない"></i></span>';
    const [c, ic, t] = isStaple(i.name) ? ['stap', 'salt', '調味料'] : hasIt(i.name, keys) ? ['have', 'check', '家にある'] : ['need', 'plus', '買うもの'];
    return `<span class="mark ${c}" title="${t}"><i class="ti ti-${ic}" aria-label="${t}"></i></span>`;
  };
  const src = r.source === 'youtube' ? ['brand-youtube', '元の動画'] : r.source === 'instagram' ? ['brand-instagram', '元の投稿'] : ['link', '元のページ'];
  $('#sheetBody').innerHTML = `
    <div class="g-back"><button class="btn ghost" id="dClose"><i class="ti ti-chevron-left"></i>一覧に戻る</button></div>
    ${usedHtml(r)}<div class="g-cols"><div>
    <div class="hero" style="${r.cover ? `background-image:url('${esc(r.cover)}')` : ''}">${r.cover ? '' : '<i class="ti ti-bowl-chopsticks"></i>'}</div>
    <div class="d-head"><div class="grow"><h2>${r.hall ? '<i class="ti ti-crown" style="color:var(--gold)" aria-label="殿堂入り"></i> ' : ''}${esc(r.title)}</h2>
      <div class="muted small">${esc([r.minutes && durLabel(r.minutes * 60), r.creator].filter(Boolean).join(' · '))}</div></div>
      ${r.score != null ? `<div class="d-score"><div class="score">${r.score}</div><div class="lbl">点数</div></div>` : r.made ? '' : '<span class="g-yet">まだ作って<br>いません</span>'}</div>
    ${videoId(r) ? '<button class="btn soft" id="dVideo" style="margin-top:12px"><i class="ti ti-player-play"></i>動画を見る</button>' : url ? `<a class="btn line sm" style="margin-top:10px" href="${esc(url)}" target="_blank" rel="noopener noreferrer"><i class="ti ti-${src[0]}"></i>${src[1]}を見る</a>` : ''}
    <div class="section-h row gap8">材料 ${servHtml(r)}</div>${servNote(r)}
    <div class="ing">${ingRows(q, (i, k) => `<div class="ing-row">${mark(i, k)}<span class="nm">${esc(i.name)}${haveQty(i.name) && !isStaple(i.name) ? `<span class="from">家に ${esc(haveQty(i.name))}${short.has(k) ? `<b>あと ${esc(short.get(k))}</b>` : ''}</span>` : ''}</span><span class="qty">${esc(i.qty)}</span></div>`) || '<p class="muted small">材料が入っていません</p>'}</div>
    ${missing.length ? `<button class="btn soft block" id="dShop" style="margin-top:10px"><i class="ti ti-shopping-cart"></i>${keys.length ? `足りない${missing.length}つ` : '材料'}を買い物リストに入れる</button>` : ''}
    </div><div>
    <div class="section-h">作り方${stepServ(r, q, esc)}</div>
    <ol class="steps">${q.steps.map((s, i) => `<li>${r.step_images[i] ? `<img class="step-img" src="${esc(r.step_images[i])}" alt="" loading="lazy">` : ''}<div>${stepWithAmounts(s, am[i], esc)}</div></li>`).join('') || '<p class="muted small">手順が入っていません</p>'}</ol>
    ${r.tips ? `<div class="tips"><b>コツ</b> ${esc(r.tips)}</div>` : ''}
    ${!P.used && useUp(q).cut.length ? '<button class="btn soft block" id="dMade" style="margin-top:16px"><i class="ti ti-check"></i>作った（家の材料から引く）</button>' : ''}
    </div></div>
    ${r.steps.length ? '<div class="d-actions"><button class="btn primary" id="dCook"><i class="ti ti-chef-hat"></i>大きい文字で作る</button></div>' : ''}`;
  $('#dClose').onclick = back;
  if ($('#dShop')) $('#dShop').onclick = (e) => {
    addShop(missing, r);
    const b = e.currentTarget; b.innerHTML = '<i class="ti ti-check"></i>入れました。買い物リストを見る'; b.onclick = () => open({ panel: 'shop' });
  };
  if ($('#dMade')) $('#dMade').onclick = () => { if (cooked(r)) { P.used.fresh = false; renderDetail(r); $('#sheetBody').scrollTop = 0; } };
  if ($('#dBuy')) $('#dBuy').onclick = () => { if (P.used.buy) open({ panel: 'shop' }); else { buyGone(); renderDetail(r); $('#dBuy').focus(); } };
  if ($('#dUndo')) $('#dUndo').onclick = () => { undoCooked(); renderDetail(r); };
  if ($('#dVideo')) $('#dVideo').onclick = () => open({ id: r.id, video: 0 });
  if ($('#dCook')) $('#dCook').onclick = () => open({ id: r.id, cook: true });
  bindServ($('#sheetBody'), r, () => { const y = $('#sheetBody').scrollTop; renderDetail(r); $('#sheetBody').scrollTop = y; });
}

/* ---------- 家にあるもの・買い物リスト ---------- */
const savePantry = () => store('guest-pantry', P.have), saveShop = () => store('guest-shop', P.shop);
const splitNames = (t) => String(t).split(/[、,，\s　]+/).map((s) => s.trim()).filter(Boolean);
// 「玉ねぎ 3個」「卵10個 牛乳」のように書かれた文を、名前と量に分ける
const UNIT = '(?:個|コ|ケ|ヶ|リットル|本|枚|袋|パック|束|玉|丁|株|切れ|缶|匹|尾|片|房|箱|合|杯|人前|人分|つ|斤|膳|食|瓶|kg|g|ml|l|cc)';
const QTY_ONLY = new RegExp(`^(?:約?(?:\\d+(?:[./]\\d+)?|半|[一二三四五六七八九十]+)${UNIT}(?:半|くらい|ぐらい)?|\\d+(?:[./]\\d+)?|半分|少し|少々|たくさん)$`, 'i');
const QTY_TAIL = new RegExp(`^(.*[^\\d./])(\\d+(?:[./]\\d+)?${UNIT}(?:くらい|ぐらい)?|半分)$`, 'i');
function readItems(t) {
  const out = [];
  for (const w of splitNames(String(t).normalize('NFKC'))) {
    if (QTY_ONLY.test(w)) { const last = out[out.length - 1]; if (last && !last.qty) { last.qty = w; continue; } }
    const m = w.match(QTY_TAIL); out.push(m ? { name: m[1], qty: m[2] } : { name: w, qty: '' });
  }
  return out;
}
const readQty = (q) => { if (q === '半分') return { n: 0.5, u: '' }; const m = String(q || '').normalize('NFKC').trim().match(/^(\d+(?:\.\d+)?|\d+\/\d+)\s*(\D*)$/); if (!m) return null; const [a, b] = m[1].split('/'); return b === '0' ? null : { n: b ? a / b : Number(a), u: m[2] }; };
const isWeight = (u) => /^(k?g|ml|l|cc|リットル)$/i.test(u);
function showQty(n, u) {
  if (isWeight(u)) return `${Math.round(n * 100) / 100}${u}`;
  const f = [[1 / 4, '1/4'], [1 / 3, '1/3'], [1 / 2, '1/2'], [2 / 3, '2/3'], [3 / 4, '3/4']].find(([v]) => Math.abs(v - n) < 0.02);
  return `${f ? f[1] : Math.round(n * 10) / 10}${u}`;
}
function sumQty(a, b) {
  if (!a || !b) return a || b || '';
  const x = readQty(a), y = readQty(b);
  return x && y && x.u === y.u ? showQty(x.n + y.n, x.u) : `${a}＋${b}`;
}
// ＋−で動かす幅：g・ml は 50 ずつ、ほかは 1 ずつ（1 の下は 半分、その下は 0）
function stepQty(q, d) {
  const x = readQty(q); if (!x) return q ? q : d > 0 ? '1' : '';
  const by = /^(g|ml|cc)$/i.test(x.u) ? 50 : /^(kg|l)$/i.test(x.u) ? 0.5 : 1;
  const n = by !== 1 ? Math.max(0, x.n + d * by) : d > 0 ? (x.n === 0 ? 0.5 : Math.floor(x.n) + 1) : x.n > 1 ? Math.ceil(x.n) - 1 : x.n > 0.5 ? 0.5 : 0;
  return showQty(n, x.u);
}
/* 料理を作ったら、使った分を「家にあるもの」から引く。
   量が書いてあるものだけ。単位が合わないもの（1丁と150g など）は 勝手に決めずに そのまま残して伝える */
const unitKind = (u) => (/^(g|kg)$/i.test(u) ? ['g', /^kg$/i.test(u) ? 1000 : 1] : /^(ml|cc|l|リットル)$/i.test(u) ? ['ml', /^(l|リットル)$/i.test(u) ? 1000 : 1] : /^(個|コ|ケ|ヶ|玉|つ|本|)$/.test(u) ? ['個', 1] : [u, 1]);
// 「250g〜300g」は少ないほう、「1袋（100g）」は どちらの単位でも引ける。「4個（1個130g）」の かっこは1個分なので見ない
function usedAmounts(q) {
  const t = String(q || '').normalize('NFKC').replace(/,(?=\d{3})/g, '').replace(/\(1個[^)]*\)/g, '').trim();
  if (/^\d+(\.\d+)?$/.test(t)) return [{ n: Number(t), u: '' }];
  return [...t.matchAll(new RegExp(`(\\d+(?:\\.\\d+)?(?:/\\d+)?)(?:\\s*[〜~]\\s*\\d+(?:\\.\\d+)?)?\\s*(${UNIT})`, 'gi'))].map((m) => readQty(m[1] + m[2])).filter(Boolean);
}
function useUp(r) {
  const cut = new Map(), keep = [];
  for (const i of r.ingredients) {
    // 「長ねぎの青い部分」は あまりを使うだけ、「適量」「お好みで」は 引きようがない
    const use = usedAmounts(i.qty), p = isStaple(i.name) || /青い部分/.test(i.name) || !use.length ? null : haveItem(i.name); if (!p) continue;
    const c = cut.get(p) || { p, from: p.qty, to: p.qty }, x = readQty(c.to), [k, m] = x ? unitKind(x.u) : [];
    const y = x && use.find((v) => unitKind(v.u)[0] === k);
    if (!y) { keep.push(`${p.name}（使った量 ${i.qty}）`); continue; }
    const n = x.n - y.n * unitKind(y.u)[1] / m;
    c.to = showQty(n < 0.05 ? 0 : n, x.u); cut.set(p, c);
  }
  return { cut: [...cut.values()], keep };
}
// 買うもの：家にないものと、家にあるけれど足りないもの（qty は足りない分だけ）。1割に満たない不足は 足りることにする
function toBuy(r, keys) {
  const { missing } = matchRecipe(r, keys), left = new Map(), out = [];
  r.ingredients.forEach((i, at) => {
    if (missing.includes(i)) { out.push(i); return; }
    const use = usedAmounts(i.qty), p = isStaple(i.name) || /青い部分/.test(i.name) || !use.length || !hasIt(i.name, keys) ? null : haveItem(i.name); if (!p) return;
    const x = readQty(p.qty), [k, m] = x ? unitKind(x.u) : [], y = x && use.find((v) => unitKind(v.u)[0] === k); if (!y) return;
    const by = unitKind(y.u)[1], need = y.n * by, had = left.has(p) ? left.get(p) : x.n * m, lack = need - had;
    left.set(p, Math.max(0, had - need));
    const n = lack / by, u = y.u || x.u;   // 買うときは 1/4個 とは買えないので、個数は切り上げる
    if (lack > need * 0.1) out.push({ ...i, at, short: showQty(n, u), qty: showQty(isWeight(u) ? n : Math.ceil(n - 0.02), u) });
  });
  return out;
}
function cooked(r) {
  const { cut, keep } = useUp(scaled(r)); if (!cut.length) return false;
  cut.forEach((c) => { c.p.qty = c.to; }); savePantry();
  P.used = { id: r.id, cut, keep, fresh: true };
  return true;
}
const goneOf = (u) => u.cut.filter((c) => isOut({ qty: c.to }));
function buyGone() {
  const had = new Set(P.shop.map((x) => x.id));
  addShop(goneOf(P.used).map((c) => ({ name: c.p.name })));
  P.used.buy = P.shop.filter((x) => !had.has(x.id)).map((x) => x.id);
}
function undoCooked() {
  if (P.used.buy?.length) { P.shop = P.shop.filter((x) => x.done || !P.used.buy.includes(x.id)); saveShop(); }
  P.used.cut.forEach((c) => { if (P.have.includes(c.p) && c.p.qty === c.to) c.p.qty = c.from; }); P.used = null; savePantry();
}
function usedHtml(r) {
  const u = P.used; if (!u || u.id !== r.id) return '';
  return `<div class="g-used" role="status"><b><i class="ti ti-check"></i>使った分を引きました</b>
    <ul>${u.cut.map((c) => `<li>${esc(c.p.name)}<span>${esc(c.from)} → ${isOut({ qty: c.to }) ? 'なくなりました' : esc(c.to)}</span></li>`).join('')}</ul>
    ${u.keep.length ? `<p>量をくらべられず、そのままです：${esc(u.keep.join('、'))}</p>` : ''}
    <div class="g-used-b">${goneOf(u).length ? `<button class="btn line sm" id="dBuy"><i class="ti ti-${u.buy ? 'check' : 'shopping-cart'}"></i>${u.buy ? '入れました。リストを見る' : `なくなった${goneOf(u).length}つを買い物リストへ`}</button>` : ''}<button class="btn line sm" id="dUndo"><i class="ti ti-arrow-back-up"></i>引く前に戻す</button></div></div>`;
}
function addHave(items, sum = false) {
  for (const { name, qty } of items) {
    if (!nk(name)) continue;
    const same = P.have.find((p) => nk(p.name) === nk(name));
    if (!same) P.have.push({ name, qty: qty || '' });
    else if (qty) same.qty = sum && !isOut(same) ? sumQty(same.qty, qty) : qty;
    else if (isOut(same)) same.qty = '';
  }
  savePantry();
}
function addShop(items, r = null) {
  for (const it of items) {
    const name = String(it.name || '').trim(), qty = String(it.qty || '').trim(); if (!name) continue;
    const same = P.shop.find((x) => !x.done && nk(x.name) === nk(name));
    if (!same) P.shop.push({ id: `${Date.now()}-${++P.seq}`, name, qty, rid: r?.id || null, from: r?.title || '', done: false });
    else if (qty && !(r && same.rid === r.id)) same.qty = sumQty(same.qty, qty);   // 同じレシピから2回入れても増やさない
  }
  saveShop();
}
function renderPanel(kind) {
  const shop = kind === 'shop', list = [...P.shop].sort((a, b) => a.done - b.done), done = list.filter((x) => x.done);
  $('#sheetBody').innerHTML = `
    <div class="g-back"><button class="btn ghost" id="pBack"><i class="ti ti-chevron-left"></i>戻る</button></div>
    <div class="g-panel"><h2>${shop ? '買い物リスト' : '家にあるもの'}</h2>
    <p class="muted small">${shop ? 'この端末の中だけのリストです。買ったら押して印をつけます。' : '入れておくと、いま作れる料理が一覧の上に出ます。量も書くと、料理を作ったときに使った分が減ります。調味料は入れなくて大丈夫です。'}</p>
    <form class="pantry-add" id="pForm"><input id="pInput" placeholder="${shop ? '例：牛乳 食パン' : '例：玉ねぎ3個 卵'}" enterkeyhint="done" aria-label="${shop ? '買うもの' : '家にある食材'}を追加"><button class="btn primary" type="submit">追加</button></form>
    ${shop ? (list.length ? `<div class="ing shop">${list.map((x) => `<div class="ing-row${x.done ? ' done' : ''}"><button class="shop-check" data-shop="${esc(x.id)}" aria-pressed="${x.done}"><span class="mark ${x.done ? 'have' : 'stap'}"><i class="ti ti-${x.done ? 'check' : 'circle'}"></i></span><span class="nm">${esc(x.name)}${x.from ? `<span class="from">${esc(x.from)}</span>` : ''}</span><span class="qty">${esc(x.qty)}</span></button><button class="icon-btn" data-shoprm="${esc(x.id)}" aria-label="${esc(x.name)}をリストから外す"><i class="ti ti-x"></i></button></div>`).join('')}</div>
      ${done.length ? `<button class="btn primary block" id="pMove" style="margin-top:14px"><i class="ti ti-fridge"></i>買った${done.length}つを「家にあるもの」へ</button>` : ''}`
      : '<div class="empty"><i class="ti ti-shopping-cart"></i>レシピの画面から、材料をまとめて入れられます。</div>')
    : P.have.length ? `<div class="ing g-have">${P.have.map((p, i) => { const free = p.qty && !readQty(p.qty); return `<div class="ing-row${isOut(p) ? ' out' : ''}"><span class="nm">${esc(p.name)}</span>
      <span class="g-qty"><button data-hq="${i}" data-d="-1" aria-label="${esc(p.name)}を減らす"${free || !p.qty || isOut(p) ? ' disabled' : ''}><i class="ti ti-minus"></i></button><input data-hv="${i}" value="${esc(p.qty)}" placeholder="量" maxlength="12" enterkeyhint="done" autocomplete="off" aria-label="${esc(p.name)}の量"><button data-hq="${i}" data-d="1" aria-label="${esc(p.name)}を増やす"${free ? ' disabled' : ''}><i class="ti ti-plus"></i></button></span>
      <button class="icon-btn" data-rmp="${i}" aria-label="${esc(p.name)}を外す"><i class="ti ti-x"></i></button></div>`; }).join('')}</div>`
      : '<div class="empty"><i class="ti ti-fridge"></i>まだ何も入っていません。</div>'}</div>`;
  const again = () => { const y = $('#sheetBody').scrollTop; renderPanel(kind); $('#sheetBody').scrollTop = y; };
  $('#pBack').onclick = back;
  $('#pForm').onsubmit = (e) => { e.preventDefault(); const items = readItems($('#pInput').value); shop ? addShop(items) : addHave(items); again(); $('#pInput').focus(); };
  $$('[data-hq]').forEach((b) => b.onclick = () => { const p = P.have[b.dataset.hq]; p.qty = stepQty(p.qty, Number(b.dataset.d)); savePantry(); again(); $(`[data-hq="${b.dataset.hq}"][data-d="${b.dataset.d}"]`)?.focus(); });
  $$('[data-hv]').forEach((x) => {
    x.onchange = () => { P.have[x.dataset.hv].qty = x.value.normalize('NFKC').trim(); savePantry(); again(); };
    x.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) x.blur(); };
  });
  $$('[data-rmp]').forEach((b) => b.onclick = () => { P.have.splice(Number(b.dataset.rmp), 1); savePantry(); again(); });
  $$('[data-shop]').forEach((b) => b.onclick = () => { const x = P.shop.find((v) => v.id === b.dataset.shop); if (x) x.done = !x.done; saveShop(); again(); });
  $$('[data-shoprm]').forEach((b) => b.onclick = () => { P.shop = P.shop.filter((v) => v.id !== b.dataset.shoprm); saveShop(); again(); });
  if ($('#pMove')) $('#pMove').onclick = () => { addHave(done.filter((x) => !isStaple(x.name)), true); P.shop = P.shop.filter((x) => !x.done); saveShop(); again(); };
}

/* ---------- 声（読み上げと、声での操作） ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const V = { on: false, rec: null, speaking: false, said: '' };
// サーバーから届いた読みがな（手順、材料名の順）を 文と組にする
function yomiMap(r) {
  const m = new Map(), y = r.yomi || [];
  [...r.steps, ...r.ingredients.map((i) => String(i.name))].forEach((t, i) => { if (y[i] && y[i] !== t) m.set(t, y[i]); });
  return m;
}
function talkState() { const b = $('#gHush'); if (b) b.hidden = !V.speaking; }
function hush() { V.said = ''; V.speaking = false; try { speechSynthesis.cancel(); } catch { /* なし */ } talkState(); }
function speak(text) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(speakable(text, byId(C.id) ? scaledYomi(C.yomi, byId(C.id), scaled(byId(C.id))) : C.yomi));
  u.lang = 'ja-JP'; u.rate = 1; u.pitch = 1.05;
  const v = pickVoice(); if (v) u.voice = v;
  V.speaking = true; V.said = u.text; talkState();
  u.onend = u.onerror = () => { if (V.said !== u.text) return; V.speaking = false; talkState(); if (V.on && !V.rec) setTimeout(listen, 200); };
  speechSynthesis.speak(u);
}
function voiceOn() { V.on = true; renderCook(); speak(`声での操作をはじめます。手順${C.i + 1}。${stepSpeech(scaled(byId(C.id)), C.i)}`); listen(); }
function voiceOff() {
  V.on = false; hush();
  const rec = V.rec; V.rec = null;
  try { rec?.abort(); } catch { /* 止まっている */ }
}
function listen() {
  if (!V.on || !C.id || V.rec || document.hidden) return;
  const rec = new SR();
  rec.lang = 'ja-JP'; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 3;
  rec.onresult = (e) => {
    if (V.rec !== rec) return;
    const res = e.results[e.results.length - 1], alts = [...res].map((a) => a.transcript.trim()).filter(Boolean);
    if (!alts.length) return;
    if (V.speaking) {
      if (echo(alts[0], V.said)) return;            // 自分の読み上げを拾っただけ
      if (isStop(alts[0])) { hush(); return; }
      if (!res.isFinal) return;
      hush();
    } else if (!res.isFinal) return;
    command(alts);
  };
  rec.onerror = (e) => {
    if (V.rec !== rec || !/not-allowed/.test(e.error)) return;
    voiceOff(); if (C.id) { renderCook(); $('#gVoiceNote').hidden = false; $('#gVoiceNote').textContent = 'マイクが使えません。設定でマイクを許可してください。'; }
  };
  rec.onend = () => { if (V.rec === rec) { V.rec = null; if (V.on) setTimeout(listen, 300); } };
  V.rec = rec;
  try { rec.start(); } catch { V.rec = null; }
}
function go(d) {
  const r = byId(C.id), to = Math.max(0, Math.min(r.steps.length - 1, C.i + d));
  if (to === C.i) { if (d > 0 && V.on) speak('最後の手順です'); return; }
  C.i = to; hush(); renderCook();
  if (V.on) speak(stepSpeech(scaled(r), C.i));
}
function playStep() { open({ id: C.id, cook: true, video: byId(C.id).step_times?.[C.i] ?? 0 }); }
function command(alts) {
  const r = byId(C.id); if (!r) return;
  const it = cookIntent(alts[0]) || alts.slice(1).map(cookIntent).find((x) => x && x.k !== 'ask'); if (!it) return;
  const ringing = T.list.filter((x) => x.rang);
  if (ringing.length && (it.k === 'stop' || it.k === 'timerStop')) { hush(); ringing.forEach((x) => stopTimer(x.id)); return; }
  // 動画を流しているあいだは、動画の中の話し声で手順が動かないように「閉じる」だけ聞く
  if (history.state?.video != null) { if (it.k === 'videoOff' || it.k === 'stop') back(); return; }
  const named = it.name ? T.list.filter((x) => x.label.includes(it.name)) : [], s = scaled(r).steps[C.i];
  switch (it.k) {
    case 'stop': hush(); return;
    case 'next': go(1); return;
    case 'back': go(-1); return;
    case 'first': C.i = 0; renderCook(); speak(stepSpeech(scaled(r), 0)); return;
    case 'again': speak(stepSpeech(scaled(r), C.i)); return;
    case 'ings': speak(scaled(r).ingredients.map((i) => `${i.name} ${i.qty}`).join('、')); return;
    case 'video': videoId(r) ? playStep() : speak('このレシピには動画がありません'); return;
    case 'timer': {
      const sec = it.sec || durations(s)[0];
      if (!sec) { speak('何分のタイマーですか。タイマー3分、のように言ってください'); return; }
      startTimer(sec, it.name || `手順${C.i + 1}`, it.sec ? null : `${r.id}:${C.i}:${sec}`); speak(`${durLabel(sec)}のタイマーをセットしました`); return;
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
      speak(show.length ? show.map((x) => `${show.length > 1 ? x.label + 'は、' : ''}あと${durLabel(left(x))}`).join('。') + 'です' : '動いているタイマーはありません'); return;
    }
    case 'end': speak('料理の画面を閉じます'); setTimeout(() => { if (C.id === r.id && history.state?.video == null) back(); }, 1500); return;
    case 'ask': speak('ごめんなさい、質問には答えられません。次、戻って、もう一回、材料は、のように言ってください'); return;
  }
}

/* ---------- 料理の画面 ---------- */
function renderCook() {
  const r = byId(C.id); if (!r) return;
  const n = r.steps.length; C.i = Math.min(C.i, Math.max(0, n - 1));
  const q = scaled(r), s = q.steps[C.i] || '', img = r.step_images[C.i], durs = durations(s).slice(0, 3);
  const at = r.step_times?.[C.i];   // この手順の場面が始まる秒。わからなければ 動画のはじめから
  const key = (d) => `${r.id}:${C.i}:${d}`, y = $('#gIng')?.scrollTop || 0;
  $('#cook').innerHTML = `
    <div class="cook-top"><button class="icon-btn" id="gClose" aria-label="料理の画面を閉じる"><i class="ti ti-x"></i></button><h2>${esc(r.title)}</h2>
      ${SR ? `<button class="btn ${V.on ? 'primary' : 'line'} sm" id="gVoice" aria-pressed="${V.on}"><i class="ti ti-microphone${V.on ? '' : '-off'}"></i>${V.on ? '声オン' : '声で操作'}</button>` : ''}</div>
    <p class="hint" id="gVoiceNote" style="margin:4px 0 0" ${V.on ? '' : 'hidden'}>「次」「戻って」「もう一回」「材料は？」「タイマー3分」「動画見せて」と話すと動きます</p>
    <div class="timers" id="gTimers" hidden></div>
    <div class="cook-body">
      <div class="cook-ing ${C.fold ? 'fold' : ''}" id="gIng"><div class="section-h row gap8 wrap" style="margin-top:4px">材料 ${servHtml(r)}<span class="muted small">使ったら押して印を</span></div>${servNote(r)}
        ${ingRows(q, (i, k) => { const on = C.done.has(k); return `<button class="ing-row ${on ? 'done' : ''}" data-ck="${k}" aria-pressed="${on}" style="width:100%;text-align:left"><span class="mark ${on ? 'have' : 'stap'}"><i class="ti ti-${on ? 'check' : 'circle'}"></i></span><span class="nm">${esc(i.name)}</span><span class="qty">${esc(i.qty)}</span></button>`; })}</div>
      <div class="cook-step">
        <div class="row between"><span class="count">手順 ${C.i + 1} / ${n}${stepServ(r, q, esc)}</span><button class="btn ghost sm cook-ing-toggle" id="gFold"><i class="ti ti-list"></i>${C.fold ? '材料を見る' : '材料を隠す'}</button></div>
        <div class="cook-dots">${r.steps.map((_, k) => `<span class="${k <= C.i ? 'on' : ''}"></span>`).join('')}</div>
        <div class="g-stage">${img ? `<img class="cook-img" src="${esc(img)}" alt="">` : ''}<div class="g-side">
        <div class="txt" aria-live="polite">${stepWithAmounts(s, stepAmounts(q)[C.i], esc)}</div>
        <div class="row gap8 wrap" style="margin:0 0 10px"><button class="btn line sm" id="gSpeak"><i class="ti ti-volume"></i>読み上げる</button><button class="btn soft sm" id="gHush" hidden><i class="ti ti-hand-stop"></i>読み上げを止める</button>
        ${videoId(r) ? `<button class="btn line sm" id="gPlay"><i class="ti ti-player-play"></i>${at != null ? 'この場面を動画で見る' : '動画を見る'}</button>` : ''}</div>
        ${durs.length ? `<div class="row gap8 wrap" style="margin-bottom:10px">${durs.map((d) => { const on = T.list.some((x) => x.key === key(d)); return `<button class="btn ${on ? 'line' : 'soft'}" data-tset="${d}"><i class="ti ti-alarm${on ? '-off' : ''}"></i>${on ? `${durLabel(d)}を止める` : `タイマー ${durLabel(d)}`}</button>`; }).join('')}</div><p class="hint" style="margin:0 0 8px">タイマーは、この画面を開いているあいだだけ鳴ります</p>` : ''}
        </div></div>
        <div class="cook-nav"><button class="btn line" id="gPrev" ${C.i === 0 ? 'disabled' : ''}><i class="ti ti-chevron-left"></i>戻る</button>
          ${C.i < n - 1 ? '<button class="btn primary" id="gNext">次へ<i class="ti ti-chevron-right"></i></button>' : '<button class="btn honey" id="gEnd"><i class="ti ti-check"></i>できあがり</button>'}</div>
      </div>
    </div>`;
  $('#gIng').scrollTop = y;
  $('#gClose').onclick = back;
  $('#gPrev').onclick = () => go(-1);
  if ($('#gNext')) $('#gNext').onclick = () => go(1);
  if ($('#gVoice')) $('#gVoice').onclick = () => { if (V.on) { voiceOff(); renderCook(); } else voiceOn(); };
  $('#gSpeak').onclick = () => speak(stepSpeech(q, C.i));
  $('#gHush').onclick = hush;
  talkState();
  if ($('#gEnd')) $('#gEnd').onclick = () => { cooked(r); back(); };
  if ($('#gPlay')) $('#gPlay').onclick = playStep;
  $('#gFold').onclick = () => { C.fold = !C.fold; renderCook(); };
  $$('[data-ck]').forEach((b) => b.onclick = () => { const k = Number(b.dataset.ck); C.done.has(k) ? C.done.delete(k) : C.done.add(k); renderCook(); });
  $$('[data-tset]').forEach((b) => b.onclick = () => {
    const d = Number(b.dataset.tset), run = T.list.find((x) => x.key === key(d));
    run ? stopTimer(run.id) : startTimer(d, `手順${C.i + 1}`, key(d));
  });
  bindServ($('#cook'), r, renderCook);
  renderTimers();
}
async function keepAwake() {
  if (C.wake || !('wakeLock' in navigator)) return;
  try { C.wake = await navigator.wakeLock.request('screen'); C.wake.addEventListener('release', () => { C.wake = null; }); if (!C.id) C.wake.release(); } catch { /* 使えない端末もある */ }
}

/* ---------- タイマー ---------- */
const T = { list: stored('guest-timers', []).filter((x) => x.end > Date.now() - 3600000), ac: null, ring: null, seq: 0 };
const left = (x) => Math.max(0, Math.ceil((x.end - Date.now()) / 1000));
function timersChanged() { store('guest-timers', T.list); if (!T.list.some((x) => x.rang)) stopRing(); C.id ? renderCook() : renderTimers(); }
function startTimer(sec, label, key) {
  unlockAudio();
  T.list.push({ id: `${Date.now()}-${++T.seq}`, end: Date.now() + sec * 1000, label, key, rang: false });
  T.list.sort((a, b) => a.end - b.end); timersChanged();
}
function stopTimer(id) { T.list = T.list.filter((x) => x.id !== id); timersChanged(); }
function renderTimers() {
  const bar = $('#timerBar'), row = $('#gTimers'), inCook = !$('#cook').hidden;
  const html = T.list.map((x) => `<button class="cook-timer${x.rang ? ' rang' : ''}" data-tstop="${x.id}" aria-label="${esc(x.label)}のタイマーを止める"><i class="ti ti-alarm"></i><span class="lb">${esc(x.label)}</span><b data-tleft="${x.id}">${x.rang ? '終わり！' : clock(left(x))}</b><span class="x"><i class="ti ti-x"></i><span class="w">止める</span></span></button>`).join('');
  bar.innerHTML = inCook ? '' : html; bar.hidden = inCook || !T.list.length;
  if (row) { row.innerHTML = html; row.hidden = !T.list.length; }
  $$('[data-tstop]').forEach((b) => b.onclick = () => stopTimer(b.dataset.tstop));
}
setInterval(() => {
  for (const x of T.list) if (!x.rang && x.end <= Date.now()) { x.rang = true; store('guest-timers', T.list); renderTimers(); navigator.vibrate?.([300, 150, 300]); startRing(); }
  $$('[data-tleft]').forEach((b) => { const x = T.list.find((v) => v.id === b.dataset.tleft); if (x && !x.rang) b.textContent = clock(left(x)); });
}, 500);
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
function startRing() { stopRing(); const until = Date.now() + 60000; beep(); T.ring = setInterval(() => (Date.now() > until ? stopRing() : beep()), 2500); }
function stopRing() { clearInterval(T.ring); T.ring = null; }

// しばらくぶりに開いたら読み直す（写真のリンクは1日で切れる）。画面の常時点灯も かけ直す
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hush(); try { V.rec?.abort(); } catch { /* 止まっている */ } return; }
  if (C.id) { keepAwake(); if (V.on) setTimeout(listen, 400); }
  if (G.at && Date.now() - G.at > 3600000) load();
});
load();
// レシピを開いたままでも、30分以上はなれていたら切り替える（読み込み直しても 同じレシピが開く）
autoUpdate((away) => ((!history.state?.id && !history.state?.panel) || (away > 1800000 && !history.state?.cook && history.state?.video == null && !P.used)) && !T.list.length && !/^(INPUT|SELECT)$/.test(document.activeElement?.tagName || ""));
