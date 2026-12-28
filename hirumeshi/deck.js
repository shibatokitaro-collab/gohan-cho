/* 丸の内昼めし帖：カードをフリックしてえらぶ
   左＝興味なし（もう出さない）、右＝行きたい、上＝ここにする。迷ったら「今日はパス」 */
'use strict';

/* ---------- 好み（このスマホの中だけ） ---------- */
const prefs = (() => { try { return JSON.parse(localStorage.getItem('hirumeshi-pref')) || {}; } catch { return {}; } })();
const prefOf = (name) => prefs[name]?.v || null;
function setPref(name, v) { if (v) prefs[name] = { v, at: Date.now() }; else delete prefs[name]; ls.set('pref', prefs); }
// 種類ごとの好み：行きたいが多い種類は少し上、興味なしが多い種類は少し下
function tasteOf() {
  const kind = new Map([...SEED, ...S.shops].map((s) => [s.name, s.kind])), t = {};
  for (const [n, p] of Object.entries(prefs)) { const k = kind.get(n); if (k) t[k] = (t[k] || 0) + (p.v === 'want' ? 3 : -3); }
  for (const k in t) t[k] = Math.max(-12, Math.min(9, t[k]));
  return t;
}

/* ---------- 決める ---------- */
// いまが昼なら今日の記録に、昼でなければ次の昼の予定にする
async function decide(s) {
  const o = opts();
  if (o.sim) {
    const old = ls.get('fixed', null); ls.set('fixed', { date: o.today, name: s.name }); closeSheet(); closeDeck(); show('home');
    toast(`${o.label}の昼は「${s.name}」にしました`, '取り消す', () => { ls.set('fixed', old); render(); }); return true;
  }
  if (todayLog() && !confirm('今日はもう記録があります。もう1軒足しますか？')) return false;
  const p = plan(s, o), n = String(s.id).startsWith('seed:') ? await addSeed(s.id) : s; if (!n) return false;
  const r = await guard(() => db.insert('logs', [{ shop_id: n.id, ate_on: today(), left_at: nowMin(), people: S.people, togo: p.togo }])); if (!r) return false;
  ls.set('fixed', null); closeSheet(); closeDeck(); show('home'); toast('決まりました。いってらっしゃい'); return true;
}
// 候補を相方に送る（番号で返事をもらえる形）
async function askMate(list) {
  const o = opts(), text = `${o.label}の昼、どれがいい？\n${list.slice(0, 5).map((s, i) => `${i + 1}. ${s.name}（${s.area}・${yen(s)}）\n${gmaps(s)}`).join('\n')}`;
  try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('コピーしました。LINEなどに貼ってください'); } } catch (e) { if (e.name !== 'AbortError') toast('送れませんでした'); }
}

/* ---------- カードの画面 ---------- */
let deck = null;
const aboutMemo = new Map();
function closeDeck() { if (!deck) return; deck.el.remove(); deck = null; document.removeEventListener('keydown', deckKey); }
function deckKey(e) {
  if (!deck || $('.viewer')) return; const k = { ArrowLeft: 'no', ArrowRight: 'want', ArrowUp: 'go', ArrowDown: 'pass' }[e.key];
  if (k) { e.preventDefault(); swipe(k); } else if (e.key === 'Escape') { e.stopPropagation(); closeDeck(); render(); }
}
function openDeck() {
  const o = opts(), list = pick3([...S.shops, ...cands()], { ...o, skip: new Set() }, 40);
  if (!list.length) return toast('条件に合うお店がありません。戻る時間や条件を変えてください');
  const el = document.createElement('div'); el.className = 'deck'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'カードでえらぶ');
  el.innerHTML = `<header><button class="icon-btn" id="dkX" aria-label="閉じる"><i class="ti ti-x"></i></button><b>${o.label}の昼・${hhmm(o.back)}までに戻る</b><button class="btn ghost" id="dkUndo" disabled><i class="ti ti-arrow-back-up"></i>戻す</button></header><div class="dk-main" id="dkMain"></div><footer id="dkFoot"></footer>`;
  document.body.append(el); deck = { el, o, list, i: 0, past: [], busy: false };
  document.addEventListener('keydown', deckKey);
  $('#dkX').onclick = () => { closeDeck(); render(); };
  $('#dkUndo').onclick = () => { const b = deck.past.pop(); if (!b) return; setPref(b.name, b.old); deck.i = b.i; drawDeck(); };
  drawDeck();
}
const wanted = () => [...S.shops, ...cands()].filter((s) => prefOf(s.name) === 'want');
function deckCard(x, k) {
  const s = x.shop, p = x.plan, n = logsOf(s.id).length, pt = scoreOf(s);
  return `<article class="dk-card" data-k="${k}" style="z-index:${9 - k};${k ? `transform:translateY(${k * 9}px) scale(${1 - k * 0.035})` : ''}">
    <div class="dk-ph">${ph(s, photoOf(s, true))}<span class="stamp no">興味なし</span><span class="stamp want">行きたい</span><span class="stamp go">ここにする</span><span class="dk-dots"></span></div>
    <div class="dk-tx"><h2>${esc(s.name)}${pt != null ? ` <em>${pt}点</em>` : ''}</h2><p class="why">${esc(x.reason)}</p>
      <div class="tags"><span class="tag navy">${tripText(p.trip)}</span><span class="tag ${isLux(s) ? 'honey' : ''}">${yen(s)}</span><span class="tag">${esc(s.genre || s.kind)}</span>${n ? `<span class="tag">${n}回行った</span>` : ''}${prefOf(s.name) === 'want' ? '<span class="tag honey">行きたい</span>' : ''}</div>
      <p class="dk-ret"><b>${hhmm(p.ret)}</b> に戻れる<span class="small muted">　${esc([s.area, s.place].filter(Boolean).join('・'))}</span></p><div class="dk-more small muted">押すと、写真と口コミをもっと見る</div></div></article>`;
}
function drawDeck() {
  const d = deck, left = d.list.slice(d.i, d.i + 3), w = wanted().length; $('#dkUndo').disabled = !d.past.length;
  if (!left.length) return drawFinal();
  $('#dkMain').innerHTML = left.map(deckCard).reverse().join('');
  $('#dkFoot').innerHTML = `<div class="dk-btns"><button data-s="no"><i class="ti ti-x"></i>興味なし</button><button data-s="pass"><i class="ti ti-player-track-next"></i>今日はパス</button><button data-s="want"><i class="ti ti-heart"></i>行きたい</button><button data-s="go" class="go"><i class="ti ti-walk"></i>ここにする</button></div>
    <div class="row between"><span class="small muted">あと${d.list.length - d.i}軒</span><button class="btn ghost" id="dkFin" ${w ? '' : 'disabled'}>行きたい${w}軒から決める<i class="ti ti-chevron-right"></i></button></div>`;
  $$('[data-s]', d.el).forEach((b) => b.onclick = () => swipe(b.dataset.s)); $('#dkFin').onclick = drawFinal;
  dragCard($('.dk-card[data-k="0"]', d.el));
}
// 指についてくる → はなした向きで決まる
function dragCard(c) {
  let x0 = null, y0 = 0, dx = 0, dy = 0, t0 = 0; const mark = (k, v) => { $('.stamp.' + k, c).style.opacity = Math.max(0, Math.min(1, v)); };
  const dir = () => (dy < -90 && -dy > Math.abs(dx) ? 'go' : Math.abs(dx) > 90 || (Math.abs(dx) > 35 && Math.abs(dx) / (Date.now() - t0) > 0.55 && Math.abs(dx) > Math.abs(dy)) ? (dx > 0 ? 'want' : 'no') : null);
  c.onpointerdown = (e) => { if (deck.busy || (e.button || 0) > 0) return; x0 = e.clientX; y0 = e.clientY; dx = dy = 0; t0 = Date.now(); c.setPointerCapture(e.pointerId); c.style.transition = 'none'; };
  c.onpointermove = (e) => {
    if (x0 == null) return; dx = e.clientX - x0; dy = e.clientY - y0;
    c.style.transform = `translate(${dx}px,${Math.min(dy, 30)}px) rotate(${dx / 22}deg)`; const up = -dy > Math.abs(dx);
    mark('want', up ? 0 : dx / 90); mark('no', up ? 0 : -dx / 90); mark('go', up ? -dy / 90 : 0);
  };
  c.onpointerup = () => {
    if (x0 == null) return; x0 = null; c.style.transition = ''; const k = dir();
    if (k) return swipe(k); c.style.transform = ''; ['want', 'no', 'go'].forEach((n) => mark(n, 0));
    if (Math.abs(dx) < 6 && Math.abs(dy) < 6) moreCard(c);
  };
  c.onpointercancel = () => { x0 = null; c.style.transition = ''; c.style.transform = ''; ['want', 'no', 'go'].forEach((n) => mark(n, 0)); };
}
async function swipe(k) {
  const d = deck; if (!d || d.busy || d.i >= d.list.length || !$('.dk-card', d.el)) return; d.busy = true;
  const x = d.list[d.i], s = x.shop, c = $('.dk-card[data-k="0"]', d.el), old = prefOf(s.name);
  if (k !== 'pass') $('.stamp.' + k, c).style.opacity = 1;
  c.style.transform = { no: 'translate(-130%,20px) rotate(-18deg)', want: 'translate(130%,20px) rotate(18deg)', go: 'translateY(-120%)', pass: 'translateY(60%) scale(.8)' }[k]; c.style.opacity = k === 'pass' ? 0 : 1;
  await new Promise((r) => setTimeout(r, 230)); if (deck !== d) return;
  if (k === 'go') { const ok = await decide(s); if (!ok && deck === d) { d.busy = false; drawDeck(); } return; }
  d.past.push({ i: d.i, name: s.name, old }); if (k !== 'pass') setPref(s.name, k); d.i++; d.busy = false; drawDeck();
}
// 押すたびに次の写真。はじめて押したときに 評価と口コミも読む
async function moreCard(c) {
  const s = deck.list[deck.i].shop, box = $('.dk-more', c), im = $('.dk-ph .ph', c);
  if (!aboutMemo.has(s.name)) { box.textContent = '読み込み中…'; aboutMemo.set(s.name, fn({ action: 'about', name: s.name, lat: s.lat ?? STATION.lat, lng: s.lng ?? STATION.lng }).catch((e) => { console.warn(e); aboutMemo.delete(s.name); return null; })); }
  const a = await aboutMemo.get(s.name); if (!c.isConnected) return;
  if (!a?.rating && !a?.photos?.length) { box.innerHTML = `Google には詳しい情報がありませんでした。${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">食べログで見る</a>` : ''}`; const l = $('a', box); if (l) l.onpointerdown = (e) => e.stopPropagation(); return; }
  const v = a.reviews?.[0];
  box.innerHTML = `${a.rating ? `<b class="star">★${a.rating}</b>（${(a.count || 0).toLocaleString()}件） ` : ''}${esc(a.summary || '')}${v ? `<q>${esc(v.text.slice(0, 70))}${v.text.length > 70 ? '…' : ''}</q><span>Google の口コミ</span>` : ''}`;
  const first = $('img', im)?.src, all = c.shots ||= [...(first ? [first] : []), ...(a.photos || []).map((p) => gSize(p.url, 1000))]; if (!all.length) return;
  c.at = c.at == null ? (first && all.length > 1 ? 1 : 0) : (c.at + 1) % all.length;
  const n = new Image(); n.alt = s.name; n.src = all[c.at]; n.onload = () => { im.removeAttribute('data-want'); im.classList.remove('wait'); $$('img', im).forEach((q) => q.remove()); im.append(n); };
  $('.dk-dots', c).innerHTML = all.map((_, i) => `<i class="${i === c.at ? 'on' : ''}"></i>`).join('');
}
// 行きたいに入れた店から決める
function drawFinal() {
  const d = deck, o = d.o, a = wanted().map((s) => ({ s, p: plan(s, o), ok: !!rate(s, [...S.shops, ...cands()], { ...o, skip: new Set() }) })).sort((x, y) => y.ok - x.ok || x.p.ret - y.p.ret), ok = a.filter((x) => x.ok).map((x) => x.s);
  $('#dkMain').innerHTML = `<div class="dk-final"><h2>行きたいお店</h2>${a.length ? a.map(({ s, p, ok: can }, i) => `<div class="card srow lg">${ph(s)}<span class="grow"><b>${esc(s.name)}</b><span class="meta">${esc(s.area)}・${yen(s)}</span><span class="meta">${can ? `${hhmm(p.ret)}に戻れる` : (repeated(s, S.shops, o) ? `前の日も${repeated(s, S.shops, o)}でした` : '今回は条件に合いません')}</span></span><button class="btn ${can ? 'primary' : 'soft'}" data-go="${i}">ここ</button></div>`).join('') : '<p class="empty">まだありません。カードを右にフリックすると、ここにたまります</p>'}</div>`;
  $('#dkFoot').innerHTML = `${ok.length > 1 ? '<div class="two"><button class="btn soft" id="dkAsk"><i class="ti ti-send"></i>相方に聞く</button><button class="btn primary" id="dkAny"><i class="ti ti-dice-3"></i>おまかせで決める</button></div>' : ''}<button class="btn ghost" id="dkBack">${d.i < d.list.length ? 'カードに戻る' : '最初から見る'}</button>`;
  $$('[data-go]', d.el).forEach((b) => b.onclick = () => decide(a[+b.dataset.go].s));
  if ($('#dkAsk')) $('#dkAsk').onclick = () => askMate(ok);
  if ($('#dkAny')) $('#dkAny').onclick = () => { const s = ok[Math.floor(Math.random() * ok.length)]; if (confirm(`「${s.name}」にしますか？`)) decide(s); };
  $('#dkBack').onclick = () => { if (d.i >= d.list.length) { closeDeck(); openDeck(); } else drawDeck(); };
}
