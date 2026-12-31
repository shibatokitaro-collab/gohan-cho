/* 実家の帖：お客様向け。行き先の近くのお店を紹介して、地図をQRで持ち帰ってもらう（お店の前で降ろすとは限らない）。車を動かす前に使う */
'use strict';

const ANY = '*';   // 方面：'' は今いる場所、ANY は どこでもよい
const G = { area: '', genre: null, list: [], busy: false, lang: '', abroad: false, asked: new Set(), n: 0 };   // n：何組目の2軒を見ているか
// お客様の行き先。「祇園・清水」は歩くと離れているので 2つに分ける（up：探すときの方面の名前）
const DEST = AREAS.flatMap((a) => (a.k === '祇園・清水' ? [{ k: '清水寺', lat: 34.9949, lng: 135.785, up: a.k }, { k: '祇園・八坂神社', lat: 35.0037, lng: 135.7785, up: a.k }] : [a]));
const WALK = 1200;   // 歩いて20分くらいまで（直線）
// 実際に紹介したお店から、選ばれやすいジャンルを少し上に（喜ばれたかは運転手にはわからないので聞かない）
const guestLike = (g) => Math.max(-3, Math.min(3, S.places.filter((p) => p.genre === g).reduce((a, p) => a + (LISTED(p) ? 1 : p.guest === 'no' ? -1 : 0) + 2 * (p.guided || 0), 0)));
const untilOf = (p) => { const o = openState(p); return o?.open ? o.until : ''; };

// 条件に合うお店を選ぶ。閉まっていそうなお店と、家族の点数が低いお店は出さない
function suggest({ genre = '', area = '' } = {}, n = 8) {
  const a = DEST.find((x) => x.k === area), base = area === ANY ? null : a || S.here;
  const fit = (p) => !genre || p.genre === genre || (genre === 'うどん・そば' && p.genre === 'にしんそば');
  let xs = S.places.filter((p) => p.lat != null && !isGone(p) && (LISTED(p) || (p.guest !== 'no' && !KEPT(p) && p.status !== 'skipped' && (DEMO || photoOf(p)))) && fit(p) && !(p.status === 'went' && p.score != null && p.score < 40))
    .map((p) => ({ p, o: openState(p), d: base ? distM(base, p) : null })).filter((x) => !x.o || x.o.open);
  // 行き先から歩けるお店だけを出す。2軒もないときだけ 範囲を広げる
  const wide = [WALK, 3000, 6000].find((r) => xs.filter((x) => x.d <= r).length >= 2) || 6000;
  if (base) xs = xs.filter((x) => x.d <= wide);
  const pt = (x) => (LISTED(x.p) ? 20 : 15) + 6 * Math.min(5, x.p.guided || 0) + (x.p.status === 'went' ? (x.p.score ?? 60) / 5 : 0) + 4 * guestLike(x.p.genre) - (x.p.fit === 'own' ? 12 : 0) + ((x.p.rating || 4) - 4) * 10 + (x.o ? 10 : 0) + (photoOf(x.p) ? 8 : 0) - (x.p.reserve ? 15 : 0)
    + (!genre && GENRES.find((g) => g.k === x.p.genre)?.kyo ? 20 : 0) - (x.d || 0) / 150;
  xs.sort((x, y) => pt(y) - pt(x));
  if (!genre) { const seen = new Set(), a1 = [], a2 = []; xs.forEach((x) => { (seen.has(x.p.genre) ? a2 : a1).push(x); seen.add(x.p.genre); }); xs = [...a1, ...a2]; }   // おまかせは いろいろなジャンルから
  // お客様向けリストのお店1軒 → おすすめ2軒 の順に混ぜる
  const own = xs.filter((x) => LISTED(x.p)), rec = xs.filter((x) => !LISTED(x.p)), out = [];
  while (own.length || rec.length) out.push(...own.splice(0, 1), ...rec.splice(0, 2));
  const by = base ? [...out.filter((x) => x.d <= WALK), ...out.filter((x) => x.d > WALK)] : out;   // 歩けるお店を先に
  return by.slice(0, n).map((x) => x.p);
}
// おすすめが少ないときに その場で京都のお店を探して足す。同じ探し方は ひらいているあいだ1回だけ
let seeking = Promise.resolve();   // 続けて押しても1つずつ探す（同じお店を2回足さないように）
function seek(q) { const r = seeking.then(() => seekNow(q)); seeking = r.catch(() => {}); return r; }
async function seekNow(q) {
  if (q.area === ANY) q = { ...q, area: '河原町' };   // どこでもよいのに手持ちが少ないときは 街なかで探す
  const at = q.area ? {} : S.here ? { lat: +S.here.lat.toFixed(3), lng: +S.here.lng.toFixed(3) } : null, key = [q.genre, q.area || `${at?.lat},${at?.lng}`].join('/');
  if (!S.edit || !at || G.asked.has(key) || suggest(q).filter((p) => !LISTED(p) && distM(DEST.find((x) => x.k === q.area) || S.here, p) <= WALK).length >= 3) return false;
  G.asked.add(key);
  try { const n = await DB.guide({ genre: q.genre || '', area: DEST.find((x) => x.k === q.area)?.up || q.area || '', ...at }); if (n) await reload(); return n > 0; } catch (e) { G.asked.delete(key); console.warn('guide', e); return false; }
}
// いちばん近い観光地と、歩いて何分くらいか（直線距離を1.3倍して計算）
function spotOf(p) {
  const s = SPOTS.map((x) => ({ k: x.k, d: distM(x, p) })).sort((a, b) => a.d - b.d)[0], m = Math.max(1, Math.round((s.d * 1.3) / 80));
  return m <= 25 ? { k: s.k, m } : null;
}
const nearSpot = (p, area) => { const s = spotOf(p); return s ? `${s.k}から歩いて約${s.m}分` : area || ''; };

// 歩く時間は 選んだ方面から。歩くには遠いときは距離で、方面がないときは いちばん近い名所から
function walkOf(p, l, short) {
  const a = DEST.find((x) => x.k === G.area), m = a && Math.max(1, Math.round((distM(a, p) * 1.3) / 80));
  if (a && m <= 25) return short && !l ? `歩いて約${m}分` : l ? WORDS[l].near(AREA_NAMES[a.k][LI[l]], m) : `${a.k}から歩いて約${m}分`;
  if (a) { const k = (distM(a, p) / 1000).toFixed(1); return l ? WORDS[l].far(AREA_NAMES[a.k][LI[l]], k) : `${a.k}から約${k}km`; }
  const s = spotOf(p); return !s ? '' : l ? WORDS[l].near(PLACES[s.k][LI[l]], s.m) : nearSpot(p, '');
}

/* ---------- 2軒を写真で見比べる ---------- */
const YEN = { 'ラーメン': '約1,000円', 'にしんそば': '約1,500円', 'うどん・そば': '約1,200円', '喫茶・パン': '約900円', '抹茶・甘味': '約1,300円', 'おばんざい': '約2,500円', '寿司': '約4,000円', '京料理': '約6,000円' };
const budgetOf = (p) => p.budget || (DEMO ? YEN[p.genre] || '約3,000円' : '');   // 本番はまだ予算のデータがないので出ない
const pairable = (p) => DEMO || !!photoOf(p);   // 写真がないと比べられないので、写真のあるお店どうしを組にする
function duo(ps, l) {   // このままお客様に見せる画面なので、家族の点数や案内の回数は出さない
  return `<div class="duo">${ps.map((p) => {
    const ph = photoOf(p), u = untilOf(p), f = l && FOOD[p.genre]?.[l];
    return `<article class="duo-t"><button class="ph" data-big="${p.id}" aria-label="${esc(p.name)}の写真を大きく見る"${pho(ph)}>${phoIn(ph, 720, emoji(p.genre))}</button><div class="tx"><h4 lang="ja">${esc(p.name)}</h4>
      <p class="fd"${l ? ` lang="${LANG_TAG[l]}"` : ''}>${esc(f ? f[0] : p.genre || '')}${budgetOf(p) ? `<b>${esc(budgetOf(p))}</b>` : ''}</p><p class="wk"${l ? ` lang="${LANG_TAG[l]}"` : ''}>${esc(walkOf(p, l, true))}</p>
      <p class="hr ${u ? 'ok' : ''}"${l ? ` lang="${LANG_TAG[l]}"` : ''}>${u ? esc(l ? WORDS[l].until(u) : `${u}まで営業`) : l ? '' : '営業時間は未確認'}</p><div class="duo-b"><button class="qrb" data-big="${p.id}"${l ? ` lang="${LANG_TAG[l]}"` : ''}><i class="ti ti-qrcode"></i>${l ? WORDS[l].map : '地図を渡す'}</button><button class="more" data-more="${p.id}">くわしく<i class="ti ti-chevron-right"></i></button></div></div></article>`;
  }).join('')}</div>`;
}
function pairs() {
  const xs = G.list.map((p) => placeById(p.id) || p), ok = xs.filter(pairable), no = xs.filter((p) => !pairable(p)), out = [];
  for (let i = 0; i < ok.length; i += 2) out.push(ok.slice(i, i + 2));
  return { out, no };
}
function duoArea() {
  const { out, no } = pairs(); G.n = Math.max(0, Math.min(G.n, out.length - 1)); const ps = out[G.n];
  if (!ps) return no.map(sugCard).join('');
  const d = DEST.find((x) => x.k === G.area), far = d && ps.every((p) => distM(d, p) > WALK);
  return `${far ? `<p class="hint far">${d.k}から歩けるお店がまだ少ないので、少し離れたお店です</p>` : ''}${ps.length === 2 ? duo(ps, G.lang) : sugCard(ps[0])}
    ${out.length > 1 ? `<div class="pager"><button id="gPrev" ${G.n ? '' : 'disabled'} aria-label="前の2軒"><i class="ti ti-chevron-left"></i>前</button><span>${G.n + 1}／${out.length}組</span><button id="gNext" ${G.n < out.length - 1 ? '' : 'disabled'}>次の2軒<i class="ti ti-chevron-right"></i></button></div>` : ''}
    ${no.length ? `<h4>写真がまだないお店</h4>${no.map(sugCard).join('')}` : ''}`;
}
// 運転手用のくわしい情報（電話・地図・紹介した・出さない）
function details(p) {
  if (!p) return;
  openSheet(`<div class="sheet-title"><h2>くわしく</h2>${closeBtn}</div><div class="guide">${sugCard(p, true)}</div>`);
  const box = $('#sheetBody');
  $$('[data-fb]', box).forEach((b) => { b.onclick = () => { closeSheet(); feedback(p, b.dataset.fb); }; });
}

/* ---------- 画面 ---------- */
function renderGuide() {
  const v = $('#view-guide'), l = G.lang, top = v.scrollTop, sub = (t) => (l ? `<small lang="${LANG_TAG[l]}">${esc(t)}</small>` : '');
  const areas = [['', '今いる場所', l && WORDS[l].here], [ANY, 'どこでもよい', l && WORDS[l].anywhere], ...DEST.map((a) => [a.k, a.k, l && AREA_NAMES[a.k][LI[l]]])];
  const chips = `<div class="areas" id="gA">${areas.map(([k, t, f]) => `<button class="chip ${G.area === k ? 'on' : ''}" data-v="${k}" aria-pressed="${G.area === k}">${k ? '' : '<i class="ti ti-current-location"></i>'}<span>${t}${sub(f)}</span></button>`).join('')}</div>`;
  const step = (n, t, f) => `<h3 class="stp"><b>${n}</b><span>${t}${sub(f)}</span></h3>`;
  const grid = (kyo) => `<div class="g-grid">${GENRES.filter((g) => !!g.kyo === kyo).map((g) => `<button data-g="${g.k}"><span>${g.e}</span><b>${g.k}${sub(foodName(g.k, l))}</b></button>`).join('')}</div>`;
  const body = G.genre == null
    ? `${step(2, '何を食べたい？', l && WORDS[l].ask)}<button class="big-any" data-g=""><i class="ti ti-sparkles"></i><b>おまかせ${sub(l && WORDS[l].any)}</b></button><h4>京都らしいもの</h4>${grid(true)}<h4>普通においしいもの</h4>${grid(false)}`
    : `<button class="picked" id="gB"><i class="ti ti-chevron-left"></i><span>${areas.find((a) => a[0] === G.area)[1]}<em>／</em>${G.genre || 'おまかせ'}${sub(l && `${areas.find((a) => a[0] === G.area)[2]} / ${G.genre ? foodName(G.genre, l) : WORDS[l].any}`)}</span><b>変える</b></button>
      ${duoArea() || (G.busy ? '' : '<div class="empty"><i class="ti ti-mood-puzzled"></i>近くに、いま開いていそうな候補がありません。<br>場所かジャンルを変えてみてください</div>')}${G.busy ? '<div class="empty"><i class="ti ti-loader-2 spin"></i>ほかのおすすめも探しています</div>' : elsewhere()}`;
  const ask = G.genre != null && pairs().out[G.n]?.length === 2;
  const keepX = ['gL'].map((k) => [k, $('#' + k)?.scrollLeft || 0]);
  v.innerHTML = `<div class="guide"><div class="g-head"><h2${ask && l ? ` lang="${LANG_TAG[l]}"` : ''}>${ask ? (l ? WORDS[l].which : 'どちらがお好みですか？') : 'お客様向けのお店'}</h2>${G.abroad ? '' : langBar('gL', l)}</div>${G.abroad ? langBar('gL', l) : ''}${G.genre == null ? `<p class="small muted g-note">車を動かす前に使ってください</p>${step(1, 'どちらへ行かれますか？', l && WORDS[l].where)}${chips}` : ''}${body}</div>`;
  keepX.forEach(([k, x]) => { $('#' + k).scrollLeft = x; }); v.scrollTop = top;
  $('#gL').onclick = (e) => { if (pickLang(e)) renderGuide(); };
  if ($('#gA')) $('#gA').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; G.area = b.dataset.v; renderGuide(); };
  $$('[data-g]', v).forEach((b) => { b.onclick = () => pickGenre(b.dataset.g); });
  $$('[data-area]', v).forEach((b) => { b.onclick = () => { G.area = b.dataset.area; pickGenre(G.genre); }; });
  if ($('#gB')) $('#gB').onclick = () => { G.genre = null; renderGuide(); v.scrollTop = 0; };
  [['#gPrev', -1], ['#gNext', 1]].forEach(([k, d]) => { if ($(k)) $(k).onclick = () => { G.n += d; renderGuide(); v.scrollTop = 0; }; });
  $$('[data-big]', v).forEach((b) => { b.onclick = () => showGuest(placeById(b.dataset.big)); });
  $$('[data-more]', v).forEach((b) => { b.onclick = () => details(placeById(b.dataset.more)); });
  $$('[data-show]', v).forEach((b) => { b.onclick = () => showGuest(placeById(b.dataset.show)); });
  $$('[data-fb]', v).forEach((b) => { b.onclick = () => feedback(placeById(b.dataset.id), b.dataset.fb); });
}
// 選んだ方面に少ししかないとき、同じ食べものがある ほかの方面を軒数つきで出す
function elsewhere() {
  const base = DEST.find((a) => a.k === G.area) || S.here; if (G.area === ANY || !base) return '';
  if (G.list.filter((p) => distM(base, placeById(p.id) || p) <= 2000).length >= 3) return '';
  const n = {}; suggest({ genre: G.genre, area: ANY }, 999).forEach((p) => { const a = DEST.map((x) => ({ k: x.k, d: distM(x, p) })).sort((x, y) => x.d - y.d)[0]; if (a.d <= 2000 && a.k !== G.area && distM(base, p) > 2000) n[a.k] = (n[a.k] || 0) + 1; });
  const xs = Object.entries(n).sort((x, y) => y[1] - x[1]).slice(0, 4);
  return xs.length ? `<div class="else"><b>ほかの方面なら</b><div>${xs.map(([k, c]) => `<button class="chip" data-area="${k}">${k}に${c}軒<i class="ti ti-chevron-right"></i></button>`).join('')}</div></div>` : '';
}
async function pickGenre(g) {
  if (!G.area && !S.here && !(await locate())) { toast('今いる場所が分からないので、上から行き先を選んでください', null, null, 4500); return; }
  const q = { genre: g, area: G.area }, mine = () => G.genre === g && G.area === q.area;
  G.genre = g; G.n = 0; G.list = suggest(q); G.busy = true; renderGuide(); $('#view-guide').scrollTop = 0;
  const got = await seek(q); if (!mine()) return;
  // 見ている順番は変えず、見つかったお店を下に足す
  G.busy = false; if (got) { const has = new Set(G.list.map((p) => p.id)); G.list.push(...suggest(q, 12).filter((p) => !has.has(p.id))); }
  renderGuide();
  fillFood(); fillTabelog();
}
function sugCard(p, sheet) {   // sheet：「くわしく」の中。写真と地図のQRは 前の画面にあるので出さない
  const ph = photoOf(p), u = untilOf(p);
  return `<article class="sug">${sheet ? '' : `<div class="pic"${pho(ph)}>${phoIn(ph, 720, emoji(p.genre))}</div>`}<div class="in"><h4>${esc(p.name)}</h4>
    <div class="d-meta">${p.status === 'went' ? `<span class="badge went">家族が行った店${p.score != null ? ` ${p.score}点` : ''}</span>` : ''}${LISTED(p) ? '<span class="badge gd">お客様向けリスト</span>' : '<span class="badge plain">おすすめ</span>'}${kindBadge(p)}<span class="badge ${u ? 'open' : 'plain'}">${u ? `${u}まで営業予定` : openState(p)?.open ? '営業予定' : '営業時間は未確認'}</span>${p.reserve ? '<span class="badge plain">要予約</span>' : ''}${rates(p)}</div>
    <p class="pitch">${esc(p.pitch || p.genre || '')}</p><p class="small muted">${esc(walkOf(p))}</p>
    <div class="acts two">${sheet ? '' : `<button class="btn primary" data-show="${p.id}"><i class="ti ti-qrcode"></i>地図を渡す</button>`}<a class="btn line" href="${esc(gmapsLinks(p).page)}" target="_blank" rel="noopener"><i class="ti ti-map-pin"></i>地図</a>${sheet && telOf(p) ? `<a class="btn line" href="${telOf(p)}"><i class="ti ti-phone"></i>電話</a>` : ''}</div>${S.edit ? `<div class="fb"><button data-fb="took" data-id="${p.id}"><i class="ti ti-check"></i>紹介した${p.guided ? `（${p.guided}回）` : ''}</button><button data-fb="no" data-id="${p.id}">出さない</button></div>` : ''}</div></article>`;
}
// 紹介したことを覚える。紹介したお店は お客様向けリストに入り、次から上に出る
function feedback(p, how) {
  if (!p || !S.edit) return;
  const back = { guest: p.guest ?? null, guided: p.guided || 0 }, no = how === 'no';
  if (no) G.list = G.list.filter((x) => x.id !== p.id);
  put(p.id, no ? { guest: 'no' } : { guest: 'yes', guided: back.guided + 1 });
  toast(no ? 'もう出しません' : '紹介したお店として覚えました', '元に戻す', () => { if (no) G.list.push(p); put(p.id, back); }, 5000);
}
// お客様に見せる画面。ことばを変えると 説明もそのことばになる（店名は看板と見くらべられるよう 日本語のまま）
function showGuest(p) {
  const l = G.lang, tag = LANG_TAG[l], w = WORDS[l], ph = photoOf(p), u = untilOf(p), f = l && FOOD[p.genre]?.[l];
  const url = /^https:\/\//.test(p.gmaps_url || '') ? p.gmaps_url : `https://www.google.com/maps/search/?api=1&query=${DEMO ? `${p.lat},${p.lng}` : encodeURIComponent(`${p.name} ${p.address || ''}`)}`;
  let qr = ''; try { const q = qrcode(0, 'M'); q.addData(url); q.make(); qr = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) { console.warn('qr', e); }
  const near = walkOf(p, l);
  const facts = [near, u && (l ? w.until(u) : `${u}まで営業予定`), p.reserve && (l ? w.reserve : '要予約'), p.rating && `Google ★ ${Number(p.rating).toFixed(1)}`].filter(Boolean);
  openSheet(`<div class="sheet-title show-t">${langBar('shL', l)}${closeBtn}</div><div class="show" lang="${tag}">${ph ? `<div class="sug" style="margin:0"><div class="pic"${pho(ph)}>${phoIn(ph, 720, emoji(p.genre))}</div></div>` : `<div style="font-size:72px;line-height:1.2">${emoji(p.genre)}</div>`}
    <h2 lang="ja">${esc(p.name)}</h2>${l ? (f ? `<p class="food">${f[0]}</p><p class="pitch">${f[1]}</p>` : '') : `<p class="pitch">${esc(p.pitch || p.genre || '')}</p>`}
    ${qr ? `<div class="qr">${qr}</div><p class="qr-t">${l ? w.qr : 'スマホのカメラで読むと、地図がひらきます'}</p>` : ''}<ul class="facts">${facts.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`);
  $('#shL').onclick = (e) => { const x = $('#shL').scrollLeft; if (!pickLang(e)) return; showGuest(p); $('#shL').scrollLeft = x; if (S.view === 'guide') renderGuide(); };
}
