/* 実家の帖：お客様への「ご案内」。車を動かす前に、画面で使う */
'use strict';

const ANY = '*';   // 方面：'' は今いる場所、ANY は どこでもよい
const G = { area: '', genre: null, list: [], busy: false, lang: '', abroad: false, asked: new Set() };
// 実際に案内したお店から、選ばれやすいジャンルを少し上に（喜ばれたかは運転手にはわからないので聞かない）
const guestLike = (g) => Math.max(-3, Math.min(3, S.places.filter((p) => p.genre === g).reduce((a, p) => a + (LISTED(p) ? 1 : p.guest === 'no' ? -1 : 0) + 2 * (p.guided || 0), 0)));
const untilOf = (p) => { const o = openState(p); return o?.open ? o.until : ''; };

// 条件に合うお店を選ぶ。閉まっていそうなお店と、家族の点数が低いお店は出さない
function suggest({ genre = '', area = '' } = {}, n = 8) {
  const a = AREAS.find((x) => x.k === area), base = area === ANY ? null : a || S.here;
  const fit = (p) => !genre || p.genre === genre || (genre === 'うどん・そば' && p.genre === 'にしんそば');
  let xs = S.places.filter((p) => p.lat != null && !isGone(p) && (LISTED(p) || (p.guest !== 'no' && !KEPT(p) && p.status !== 'skipped' && (DEMO || photoOf(p)))) && fit(p) && !(p.status === 'went' && p.score != null && p.score < 40))
    .map((p) => ({ p, o: openState(p), d: base ? distM(base, p) : null })).filter((x) => !x.o || x.o.open);
  // おすすめが3軒そろうまで 範囲を広げる
  const wide = [1500, 3000, 6000].find((r) => xs.filter((x) => x.d <= r && !LISTED(x.p)).length >= 3) || 6000;
  if (base) xs = xs.filter((x) => x.d <= wide);
  const pt = (x) => (LISTED(x.p) ? 20 : 15) + 6 * Math.min(5, x.p.guided || 0) + (x.p.status === 'went' ? (x.p.score ?? 60) / 5 : 0) + 4 * guestLike(x.p.genre) - (x.p.fit === 'own' ? 12 : 0) + ((x.p.rating || 4) - 4) * 10 + (x.o ? 10 : 0) + (photoOf(x.p) ? 8 : 0) - (x.p.reserve ? 15 : 0)
    + (!genre && GENRES.find((g) => g.k === x.p.genre)?.kyo ? 20 : 0) - (x.d || 0) / 150;
  xs.sort((x, y) => pt(y) - pt(x));
  if (!genre) { const seen = new Set(), a1 = [], a2 = []; xs.forEach((x) => { (seen.has(x.p.genre) ? a2 : a1).push(x); seen.add(x.p.genre); }); xs = [...a1, ...a2]; }   // おまかせは いろいろなジャンルから
  // お客様向けリストのお店1軒 → おすすめ2軒 の順に混ぜる
  const own = xs.filter((x) => LISTED(x.p)), rec = xs.filter((x) => !LISTED(x.p)), out = [];
  while (out.length < n && (own.length || rec.length)) out.push(...own.splice(0, 1), ...rec.splice(0, 2));
  return out.slice(0, n).map((x) => x.p);
}
// おすすめが少ないときに その場で京都のお店を探して足す。同じ探し方は ひらいているあいだ1回だけ
let seeking = Promise.resolve();   // 続けて押しても1つずつ探す（同じお店を2回足さないように）
function seek(q) { const r = seeking.then(() => seekNow(q)); seeking = r.catch(() => {}); return r; }
async function seekNow(q) {
  if (q.area === ANY) q = { ...q, area: '河原町' };   // どこでもよいのに手持ちが少ないときは 街なかで探す
  const at = q.area ? {} : S.here ? { lat: +S.here.lat.toFixed(3), lng: +S.here.lng.toFixed(3) } : null, key = [q.genre, q.area || `${at?.lat},${at?.lng}`].join('/');
  if (!S.edit || !at || G.asked.has(key) || suggest(q).filter((p) => !LISTED(p)).length >= 3) return false;
  G.asked.add(key);
  try { const n = await DB.guide({ genre: q.genre || '', area: q.area || '', ...at }); if (n) await reload(); return n > 0; } catch (e) { G.asked.delete(key); console.warn('guide', e); return false; }
}
// いちばん近い観光地と、歩いて何分くらいか（直線距離を1.3倍して計算）
function spotOf(p) {
  const s = SPOTS.map((x) => ({ k: x.k, d: distM(x, p) })).sort((a, b) => a.d - b.d)[0], m = Math.max(1, Math.round((s.d * 1.3) / 80));
  return m <= 25 ? { k: s.k, m } : null;
}
const nearSpot = (p, area) => { const s = spotOf(p); return s ? `${s.k}から歩いて約${s.m}分` : area || ''; };

/* ---------- 画面 ---------- */
function renderGuide() {
  const v = $('#view-guide'), l = G.lang, top = v.scrollTop, sub = (t) => (l ? `<small lang="${LANG_TAG[l]}">${esc(t)}</small>` : '');
  const areas = [['', '今いる場所', l && WORDS[l].here], [ANY, 'どこでもよい', l && WORDS[l].anywhere], ...AREAS.map((a) => [a.k, a.k, l && AREA_NAMES[a.k][LI[l]]])];
  const chips = `<div class="${G.genre == null ? 'areas' : 'scroll-x'}" id="gA">${areas.map(([k, t, f]) => `<button class="chip ${G.area === k ? 'on' : ''}" data-v="${k}" aria-pressed="${G.area === k}">${k ? '' : '<i class="ti ti-current-location"></i>'}<span>${t}${sub(f)}</span></button>`).join('')}</div>`;
  const step = (n, t, f) => `<h3 class="stp"><b>${n}</b><span>${t}${sub(f)}</span></h3>`;
  const grid = (kyo) => `<div class="g-grid">${GENRES.filter((g) => !!g.kyo === kyo).map((g) => `<button data-g="${g.k}"><span>${g.e}</span><b>${g.k}${sub(foodName(g.k, l))}</b></button>`).join('')}</div>`;
  const body = G.genre == null
    ? `${step(2, '何を食べたい？', l && WORDS[l].ask)}<button class="big-any" data-g=""><i class="ti ti-sparkles"></i><b>おまかせ${sub(l && WORDS[l].any)}</b></button><h4>京都らしいもの</h4>${grid(true)}<h4>普通においしいもの</h4>${grid(false)}`
    : `<button class="btn line" id="gB"><i class="ti ti-chevron-left"></i>${G.genre || 'おまかせ'}を選び直す</button><div style="height:12px"></div>
      ${G.list.map((p) => placeById(p.id) || p).map(sugCard).join('') || (G.busy ? '' : '<div class="empty"><i class="ti ti-mood-puzzled"></i>近くに、いま開いていそうな候補がありません。<br>場所かジャンルを変えてみてください</div>')}${G.busy ? '<div class="empty"><i class="ti ti-loader-2 spin"></i>ほかのおすすめも探しています</div>' : elsewhere()}`;
  const keepX = ['gA', 'gL'].map((k) => [k, $('#' + k)?.scrollLeft || 0]);
  v.innerHTML = `<div class="guide"><h2>お客様向けのお店</h2><p class="small muted" style="margin:-6px 0 8px">車を動かす前に使ってください</p>${langBar('gL', l)}${G.genre == null ? step(1, 'どのあたりで？', l && WORDS[l].where) : ''}${chips}${body}</div>`;
  keepX.forEach(([k, x]) => { $('#' + k).scrollLeft = x; }); v.scrollTop = top;
  { const r = $('#gA'), c = $('.on', r); if (c && (c.offsetLeft - r.offsetLeft < r.scrollLeft || c.offsetLeft - r.offsetLeft + c.offsetWidth > r.scrollLeft + r.clientWidth)) r.scrollLeft = c.offsetLeft - r.offsetLeft - 12; }   // 選んだ方面が 横に隠れないように
  $('#gL').onclick = (e) => { if (pickLang(e)) renderGuide(); };
  $('#gA').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; G.area = b.dataset.v; if (G.genre != null) pickGenre(G.genre); else renderGuide(); };
  $$('[data-g]', v).forEach((b) => { b.onclick = () => pickGenre(b.dataset.g); });
  $$('[data-area]', v).forEach((b) => { b.onclick = () => { G.area = b.dataset.area; pickGenre(G.genre); }; });
  if ($('#gB')) $('#gB').onclick = () => { G.genre = null; renderGuide(); };
  $$('[data-show]', v).forEach((b) => { b.onclick = () => showGuest(placeById(b.dataset.show)); });
  $$('[data-fb]', v).forEach((b) => { b.onclick = () => feedback(placeById(b.dataset.id), b.dataset.fb); });
}
// 選んだ方面に少ししかないとき、同じ食べものがある ほかの方面を軒数つきで出す
function elsewhere() {
  const base = AREAS.find((a) => a.k === G.area) || S.here; if (G.area === ANY || !base) return '';
  if (G.list.filter((p) => distM(base, placeById(p.id) || p) <= 2000).length >= 3) return '';
  const n = {}; suggest({ genre: G.genre, area: ANY }, 999).forEach((p) => { const a = AREAS.map((x) => ({ k: x.k, d: distM(x, p) })).sort((x, y) => x.d - y.d)[0]; if (a.d <= 2000 && a.k !== G.area && distM(base, p) > 2000) n[a.k] = (n[a.k] || 0) + 1; });
  const xs = Object.entries(n).sort((x, y) => y[1] - x[1]).slice(0, 4);
  return xs.length ? `<div class="else"><b>ほかの方面なら</b><div>${xs.map(([k, c]) => `<button class="chip" data-area="${k}">${k}に${c}軒<i class="ti ti-chevron-right"></i></button>`).join('')}</div></div>` : '';
}
async function pickGenre(g) {
  if (!G.area && !S.here && !(await locate())) { toast('今いる場所が分からないので、上から行き先を選んでください', null, null, 4500); return; }
  const q = { genre: g, area: G.area }, mine = () => G.genre === g && G.area === q.area;
  G.genre = g; G.list = suggest(q); G.busy = true; renderGuide(); $('#view-guide').scrollTop = 0;
  const got = await seek(q); if (!mine()) return;
  // 見ている順番は変えず、見つかったお店を下に足す
  G.busy = false; if (got) { const has = new Set(G.list.map((p) => p.id)); G.list.push(...suggest(q, 12).filter((p) => !has.has(p.id))); }
  renderGuide();
  fillFood(); fillTabelog();
}
function sugCard(p) {
  const ph = photoOf(p), u = untilOf(p);
  return `<article class="sug"><div class="pic"${pho(ph)}>${phoIn(ph, 720, emoji(p.genre))}</div><div class="in"><h4>${esc(p.name)}</h4>
    <div class="d-meta">${p.status === 'went' ? `<span class="badge went">家族が行った店${p.score != null ? ` ${p.score}点` : ''}</span>` : ''}${LISTED(p) ? '<span class="badge gd">お客様向けリスト</span>' : '<span class="badge plain">おすすめ</span>'}${kindBadge(p)}<span class="badge ${u ? 'open' : 'plain'}">${u ? `${u}まで営業予定` : openState(p)?.open ? '営業予定' : '営業時間は未確認'}</span>${p.reserve ? '<span class="badge plain">要予約</span>' : ''}${rates(p)}</div>
    <p class="pitch">${esc(p.pitch || p.genre || '')}</p><p class="small muted">${esc(nearSpot(p, G.area === ANY ? '' : G.area))}${telOf(p) ? ` · <a href="${telOf(p)}"><i class="ti ti-phone"></i>${esc(p.phone)}</a>` : ''}</p>
    <div class="acts wide"><button class="btn primary" data-show="${p.id}"><i class="ti ti-device-mobile"></i>お客様に見せる</button><a class="btn line" href="${esc(gmapsLinks(p).page)}" target="_blank" rel="noopener">地図</a></div>${S.edit ? `<div class="fb"><button data-fb="took" data-id="${p.id}"><i class="ti ti-check"></i>ここへ案内した${p.guided ? `（${p.guided}回）` : ''}</button><button data-fb="no" data-id="${p.id}">出さない</button></div>${into(p, ['want'])}` : ''}</div></article>`;
}
// 案内したことを覚える。案内したお店は お客様向けリストに入り、次から上に出る
function feedback(p, how) {
  if (!p || !S.edit) return;
  const back = { guest: p.guest ?? null, guided: p.guided || 0 }, no = how === 'no';
  if (no) G.list = G.list.filter((x) => x.id !== p.id);
  put(p.id, no ? { guest: 'no' } : { guest: 'yes', guided: back.guided + 1 });
  toast(no ? 'もう出しません' : '案内したお店として覚えました', '元に戻す', () => { if (no) G.list.push(p); put(p.id, back); }, 5000);
}
// お客様に見せる画面。ことばを変えると 説明もそのことばになる（店名は看板と見くらべられるよう 日本語のまま）
function showGuest(p) {
  const l = G.lang, tag = LANG_TAG[l], w = WORDS[l], ph = photoOf(p), u = untilOf(p), s = spotOf(p), f = l && FOOD[p.genre]?.[l];
  const url = /^https:\/\//.test(p.gmaps_url || '') ? p.gmaps_url : `https://www.google.com/maps/search/?api=1&query=${DEMO ? `${p.lat},${p.lng}` : encodeURIComponent(`${p.name} ${p.address || ''}`)}`;
  let qr = ''; try { const q = qrcode(0, 'M'); q.addData(url); q.make(); qr = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) { console.warn('qr', e); }
  const near = !s ? '' : l ? w.near(PLACES[s.k][LI[l]], s.m) : nearSpot(p, '');
  const facts = [near, u && (l ? w.until(u) : `${u}まで営業予定`), p.reserve && (l ? w.reserve : '要予約'), p.rating && `Google ★ ${Number(p.rating).toFixed(1)}`].filter(Boolean);
  openSheet(`<div class="sheet-title"><span></span>${closeBtn}</div>${langBar('shL', l)}<div class="show" lang="${tag}">${ph ? `<div class="sug" style="margin:0"><div class="pic"${pho(ph)}>${phoIn(ph, 720, emoji(p.genre))}</div></div>` : `<div style="font-size:72px;line-height:1.2">${emoji(p.genre)}</div>`}
    <h2 lang="ja">${esc(p.name)}</h2>${l ? (f ? `<p class="food">${f[0]}</p><p class="pitch">${f[1]}</p>` : '') : `<p class="pitch">${esc(p.pitch || p.genre || '')}</p>`}
    <ul class="facts">${facts.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${qr ? `<div class="qr">${qr}</div><p>${l ? w.qr : 'カメラで読むと地図がひらきます'}</p>` : ''}</div>`);
  $('#shL').onclick = (e) => { const x = $('#shL').scrollLeft; if (!pickLang(e)) return; showGuest(p); $('#shL').scrollLeft = x; if (S.view === 'guide') renderGuide(); };
}
