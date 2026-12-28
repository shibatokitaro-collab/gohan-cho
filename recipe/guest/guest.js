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

const G = { list: [], at: 0, filter: 'all', sort: 'score', q: '', scale: stored('guest-scale', {}) };
const C = { id: null, i: 0, done: new Set(), fold: true, wake: null };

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
const scoreHtml = (r) => (r.score != null ? `<span class="score">${r.score}<small>点</small></span>` : '');
function thumb(r) {
  return r.cover ? `<div class="thumb" style="background-image:url('${esc(r.cover)}')"></div>` : '<div class="thumb"><i class="ti ti-bowl-chopsticks"></i></div>';
}
function renderList() {
  const words = G.q.normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean);
  const list = G.list.filter((r) => {
    if (G.filter !== 'all' && r.made !== (G.filter === 'made')) return false;
    const t = [r.title, r.creator, ...(r.tags || []), ...(r.ingredients || []).map((i) => i.name)].join(' ').normalize('NFKC').toLowerCase();
    return words.every((w) => t.includes(w));
  });
  // サーバーからは新しい順で届く（sort は順番を保つ）
  if (G.sort === 'score') list.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  if (G.sort === 'quick') list.sort((a, b) => (a.minutes || 9999) - (b.minutes || 9999));
  const card = (r) => `<button class="rcard" data-open="${esc(r.id)}">${thumb(r)}<div class="info">
      <div class="name">${r.hall ? '<i class="ti ti-crown" style="color:var(--gold)" aria-label="殿堂入り"></i> ' : ''}${esc(r.title)}</div>
      ${r.minutes ? `<div class="meta">${esc(durLabel(r.minutes * 60))}</div>` : ''}${scoreHtml(r)}</div></button>`;
  const sorts = [['score', '点数が高い順'], ['new', '新しい順'], ['quick', '早く作れる順']];
  const picker = `<select id="listSort" aria-label="並び順">${sorts.map(([v, t]) => `<option value="${v}"${v === G.sort ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  // 「作った」と「これから作る」は混ぜずに分けて見せる
  const groups = [['作った料理', list.filter((r) => r.made)], ['これから作る', list.filter((r) => !r.made)]].filter((g) => g[1].length);
  $('#list').innerHTML = groups.map(([name, rs], i) => `<div class="g-group"><h2>${name}<small>${rs.length}品</small></h2>${i ? '' : picker}</div>${rs.map(card).join('')}`).join('')
    || `<div class="empty" style="grid-column:1/-1"><i class="ti ti-search"></i>${G.list.length ? '見つかりませんでした。' : 'まだレシピがありません。'}</div>`;
  $$('[data-open]').forEach((b) => b.onclick = () => open({ id: b.dataset.open }));
  if ($('#listSort')) $('#listSort').onchange = (e) => { G.sort = e.target.value; renderList(); };
}
$('#q').oninput = (e) => { G.q = e.target.value; renderList(); };
$$('#filter button').forEach((b) => b.onclick = () => { G.filter = b.dataset.v; $$('#filter button').forEach((x) => x.classList.toggle('on', x === b)); renderList(); });

/* ---------- 画面の行き来（端末の「戻る」でも閉じられるように 履歴を使う） ---------- */
function open(st) { history.pushState(st, ''); render(); }
const back = () => history.back();
let shown = null;
function render() {
  const st = history.state || {}, r = st.id && byId(st.id);
  renderList();
  const sheet = !!r && !st.cook, cook = !!r && !!st.cook;
  if (sheet) { renderDetail(r); if (shown !== r.id) $('#sheetBody').scrollTop = 0; }
  shown = r ? r.id : null;
  $('#sheet').hidden = $('#backdrop').hidden = !sheet;
  $('#cook').hidden = !cook;
  if (cook) { if (C.id !== r.id) Object.assign(C, { id: r.id, i: 0, done: new Set(), fold: true }); renderCook(); keepAwake(); }
  else { C.id = null; C.wake?.release().catch(() => {}); C.wake = null; }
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
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && history.state?.id) back(); });

/* ---------- レシピ ---------- */
function scaled(r) {
  const base = servingsOf(r.servings), n = G.scale[r.id];
  if (!base || !n || n === base) return r;
  return { ...r, servings: `${n}人分`, ingredients: r.ingredients.map((i) => ({ ...i, qty: scaleQty(i.qty, n / base) })) };
}
function servHtml(r) {
  const base = servingsOf(r.servings); if (!base) return `<span class="muted small">${esc(r.servings || '')}</span>`;
  const n = G.scale[r.id] || base;
  return `<span class="serv"><button type="button" data-serv="${n - 1}" ${n <= 1 ? 'disabled' : ''} aria-label="1人分へらす"><i class="ti ti-minus"></i></button><b>${n}人分</b><button type="button" data-serv="${n + 1}" ${n >= 12 ? 'disabled' : ''} aria-label="1人分ふやす"><i class="ti ti-plus"></i></button></span>`;
}
const servNote = (r) => (scaled(r) === r ? '' : `<p class="serv-note">もとは${esc(r.servings)}。作り方の文の中の分量は、もとのままです。</p>`);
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
  const q = scaled(r), url = webUrl(r.source_url);
  const src = r.source === 'youtube' ? ['brand-youtube', '元の動画'] : r.source === 'instagram' ? ['brand-instagram', '元の投稿'] : ['link', '元のページ'];
  $('#sheetBody').innerHTML = `
    <div class="g-back"><button class="btn ghost" id="dClose"><i class="ti ti-chevron-left"></i>一覧に戻る</button></div>
    <div class="g-cols"><div>
    <div class="hero" style="${r.cover ? `background-image:url('${esc(r.cover)}')` : ''}">${r.cover ? '' : '<i class="ti ti-bowl-chopsticks"></i>'}</div>
    <div class="d-head"><div class="grow"><h2>${r.hall ? '<i class="ti ti-crown" style="color:var(--gold)" aria-label="殿堂入り"></i> ' : ''}${esc(r.title)}</h2>
      <div class="muted small">${esc([r.minutes && durLabel(r.minutes * 60), r.creator].filter(Boolean).join(' · '))}</div></div>
      ${r.score != null ? `<div class="d-score"><div class="score">${r.score}</div><div class="lbl">点数</div></div>` : ''}</div>
    ${videoId(r) ? '<button class="btn soft" id="dVideo" style="margin-top:12px"><i class="ti ti-player-play"></i>動画を見る</button>' : url ? `<a class="btn line sm" style="margin-top:10px" href="${esc(url)}" target="_blank" rel="noopener noreferrer"><i class="ti ti-${src[0]}"></i>${src[1]}を見る</a>` : ''}
    <div class="section-h row gap8">材料 ${servHtml(r)}</div>${servNote(r)}
    <div class="ing">${ingRows(q, (i) => `<div class="ing-row"><span class="nm">${esc(i.name)}</span><span class="qty">${esc(i.qty)}</span></div>`) || '<p class="muted small">材料が入っていません</p>'}</div>
    </div><div>
    <div class="section-h">作り方</div>
    <ol class="steps">${r.steps.map((s, i) => `<li>${r.step_images[i] ? `<img class="step-img" src="${esc(r.step_images[i])}" alt="" loading="lazy">` : ''}<div>${esc(s)}</div></li>`).join('') || '<p class="muted small">手順が入っていません</p>'}</ol>
    ${r.tips ? `<div class="tips"><b>コツ</b> ${esc(r.tips)}</div>` : ''}
    </div></div>
    ${r.steps.length ? '<div class="d-actions"><button class="btn primary" id="dCook"><i class="ti ti-chef-hat"></i>大きい文字で作る</button></div>' : ''}`;
  $('#dClose').onclick = back;
  if ($('#dVideo')) $('#dVideo').onclick = () => open({ id: r.id, video: 0 });
  if ($('#dCook')) $('#dCook').onclick = () => open({ id: r.id, cook: true });
  bindServ($('#sheetBody'), r, () => { const y = $('#sheetBody').scrollTop; renderDetail(r); $('#sheetBody').scrollTop = y; });
}

/* ---------- 料理の画面 ---------- */
function renderCook() {
  const r = byId(C.id); if (!r) return;
  const n = r.steps.length; C.i = Math.min(C.i, Math.max(0, n - 1));
  const q = scaled(r), s = r.steps[C.i] || '', img = r.step_images[C.i], durs = durations(s).slice(0, 3);
  const at = r.step_times?.[C.i];   // この手順の場面が始まる秒。わからなければ 動画のはじめから
  const key = (d) => `${r.id}:${C.i}:${d}`, y = $('#gIng')?.scrollTop || 0;
  $('#cook').innerHTML = `
    <div class="cook-top"><button class="icon-btn" id="gClose" aria-label="料理の画面を閉じる"><i class="ti ti-x"></i></button><h2>${esc(r.title)}</h2></div>
    <div class="timers" id="gTimers" hidden></div>
    <div class="cook-body">
      <div class="cook-ing ${C.fold ? 'fold' : ''}" id="gIng"><div class="section-h row gap8 wrap" style="margin-top:4px">材料 ${servHtml(r)}<span class="muted small">使ったら押して印を</span></div>${servNote(r)}
        ${ingRows(q, (i, k) => { const on = C.done.has(k); return `<button class="ing-row ${on ? 'done' : ''}" data-ck="${k}" aria-pressed="${on}" style="width:100%;text-align:left"><span class="mark ${on ? 'have' : 'stap'}"><i class="ti ti-${on ? 'check' : 'circle'}"></i></span><span class="nm">${esc(i.name)}</span><span class="qty">${esc(i.qty)}</span></button>`; })}</div>
      <div class="cook-step">
        <div class="row between"><span class="count">手順 ${C.i + 1} / ${n}</span><button class="btn ghost sm cook-ing-toggle" id="gFold"><i class="ti ti-list"></i>${C.fold ? '材料を見る' : '材料を隠す'}</button></div>
        <div class="cook-dots">${r.steps.map((_, k) => `<span class="${k <= C.i ? 'on' : ''}"></span>`).join('')}</div>
        <div class="g-stage">${img ? `<img class="cook-img" src="${esc(img)}" alt="">` : ''}<div class="g-side">
        <div class="txt" aria-live="polite">${esc(s)}</div>
        ${q !== r && /\d\s*(g|ml|cc|個|本|枚)|大さじ|小さじ/i.test(digits(s)) ? `<p class="serv-note">この文の分量は${esc(r.servings)}のままです。${esc(q.servings)}の分量は材料を見てください。</p>` : ''}
        ${videoId(r) ? `<button class="btn line sm" id="gPlay" style="margin:0 0 10px"><i class="ti ti-player-play"></i>${at != null ? 'この場面を動画で見る' : '動画を見る'}</button>` : ''}
        ${durs.length ? `<div class="row gap8 wrap" style="margin-bottom:10px">${durs.map((d) => { const on = T.list.some((x) => x.key === key(d)); return `<button class="btn ${on ? 'line' : 'soft'}" data-tset="${d}"><i class="ti ti-alarm${on ? '-off' : ''}"></i>${on ? `${durLabel(d)}を止める` : `タイマー ${durLabel(d)}`}</button>`; }).join('')}</div><p class="hint" style="margin:0 0 8px">タイマーは、この画面を開いているあいだだけ鳴ります</p>` : ''}
        </div></div>
        <div class="cook-nav"><button class="btn line" id="gPrev" ${C.i === 0 ? 'disabled' : ''}><i class="ti ti-chevron-left"></i>戻る</button>
          ${C.i < n - 1 ? '<button class="btn primary" id="gNext">次へ<i class="ti ti-chevron-right"></i></button>' : '<button class="btn honey" id="gEnd"><i class="ti ti-check"></i>できあがり</button>'}</div>
      </div>
    </div>`;
  $('#gIng').scrollTop = y;
  $('#gClose').onclick = back;
  $('#gPrev').onclick = () => { C.i--; renderCook(); };
  if ($('#gNext')) $('#gNext').onclick = () => { C.i++; renderCook(); };
  if ($('#gEnd')) $('#gEnd').onclick = back;
  if ($('#gPlay')) $('#gPlay').onclick = () => open({ id: r.id, cook: true, video: at ?? 0 });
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
  if (document.hidden) return;
  if (C.id) keepAwake();
  if (G.at && Date.now() - G.at > 3600000) load();
});
load();
